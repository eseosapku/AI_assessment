import { db as defaultDb, type Database } from '@/lib/db'
import { isMissingTable } from '@/lib/pg-errors'

/**
 * Where new students stop, from the rows they leave behind.
 *
 * The steps are not a strict staircase: a student can take a quiz before making
 * a plan, or pay without the free lesson. So each bar counts everyone who ever
 * reached that step, and the share beside it is of everyone who signed up, never
 * of the step above. The one number that answers "what do we fix?" is `last`:
 * how many students' furthest step was this one.
 */
export interface NewStudentStep { key: string; label: string; meaning: string; count: number; ofAll: number; last: number }
export interface NewStudentWeek { week: string; signedUp: number; quiz: number; lesson: number; paywall: number; paid: number }
export interface NewStudents { days: number; steps: NewStudentStep[]; weeks: NewStudentWeek[]; /** The payment screen has its own record only from the day this shipped. */ paywallSince: string | null }

const num = (v: unknown) => Number(v) || 0

const STEPS = [
  { key: 'signed_up', label: 'Signed up', meaning: 'Made a student account' },
  { key: 'quiz', label: 'Finished a quiz', meaning: 'Got a mark, so there are gaps to show' },
  { key: 'plan', label: 'Made a study plan', meaning: 'Gave an exam date or study days' },
  { key: 'lesson', label: 'Worked in a lesson', meaning: 'Sent at least one message in LearnSpace' },
  { key: 'paywall', label: 'Saw the payment screen', meaning: 'Ran into a limit, opened the price, or started to pay' },
  { key: 'paid', label: 'Paid', meaning: 'A payment went through' },
] as const

const perStudent = (firsts: boolean) => `
  SELECT u.id, u.created_at,
         EXISTS (SELECT 1 FROM results r WHERE r.user_id = u.id AND r.submission_reason IS DISTINCT FROM 'violation') AS quiz,
         u.study_plan IS NOT NULL AS plan,
         EXISTS (SELECT 1 FROM learnspaces l JOIN learnspace_messages m ON m.learnspace_id = l.id AND m.role = 'user' WHERE l.user_id = u.id) AS lesson,
         (EXISTS (SELECT 1 FROM subscription_checkouts c WHERE c.user_id = u.id)${firsts ? ` OR EXISTS (SELECT 1 FROM user_firsts f WHERE f.user_id = u.id AND f.step = 'paywall')` : ''}) AS checkout,
         EXISTS (SELECT 1 FROM subscription_payments p WHERE p.user_id = u.id AND p.applied_at IS NOT NULL) AS paid
    FROM users u
   WHERE u.role = 'student' AND u.created_at > NOW() - ($1::int * INTERVAL '1 day')`

export async function loadNewStudents(days = 56, database: Database = defaultDb): Promise<NewStudents> {
  const read = async (firsts: boolean) => database.query(
    `WITH base AS (${perStudent(firsts)}),
          s AS (SELECT id, created_at, quiz, plan, lesson, checkout OR paid AS paywall, paid FROM base)
     SELECT to_char(date_trunc('week', created_at), 'YYYY-MM-DD') AS week,
            COUNT(*)::int AS signed_up,
            COUNT(*) FILTER (WHERE quiz)::int AS quiz,
            COUNT(*) FILTER (WHERE plan)::int AS plan,
            COUNT(*) FILTER (WHERE lesson)::int AS lesson,
            COUNT(*) FILTER (WHERE paywall)::int AS paywall,
            COUNT(*) FILTER (WHERE paid)::int AS paid,
            COUNT(*) FILTER (WHERE NOT (quiz OR plan OR lesson OR paywall))::int AS last_signed_up,
            COUNT(*) FILTER (WHERE quiz AND NOT (plan OR lesson OR paywall))::int AS last_quiz,
            COUNT(*) FILTER (WHERE plan AND NOT (lesson OR paywall))::int AS last_plan,
            COUNT(*) FILTER (WHERE lesson AND NOT paywall)::int AS last_lesson,
            COUNT(*) FILTER (WHERE paywall AND NOT paid)::int AS last_paywall,
            COUNT(*) FILTER (WHERE paid)::int AS last_paid
       FROM s GROUP BY 1 ORDER BY 1 DESC`,
    [days],
  )
  let since: string | null = null
  let rows: Record<string, unknown>[]
  try {
    rows = (await read(true)).rows
    since = (await database.query(`SELECT to_char(MIN(at), 'YYYY-MM-DD') AS since FROM user_firsts WHERE step = 'paywall'`)).rows[0]?.since ?? null
  } catch (error) {
    if (!isMissingTable(error)) throw error
    rows = (await read(false)).rows
  }
  const sum = (key: string) => rows.reduce((n, r) => n + num(r[key]), 0)
  const all = sum('signed_up')
  return {
    days,
    steps: STEPS.map((s) => {
      const count = sum(s.key)
      return { ...s, count, ofAll: all ? Math.round((count / all) * 100) : 0, last: sum(`last_${s.key}`) }
    }),
    weeks: rows.map((r) => ({ week: String(r.week), signedUp: num(r.signed_up), quiz: num(r.quiz), lesson: num(r.lesson), paywall: num(r.paywall), paid: num(r.paid) })),
    paywallSince: since,
  }
}

