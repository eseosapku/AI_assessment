/** The facts the email rules need, read for a few hundred people at a time. */
import { db as defaultDb, type Database } from '@/lib/db'
import { isMissingTable } from '@/lib/pg-errors'
import { ALL_ON, type EmailPrefs, type Person } from './rules'

export const BATCH = 300

async function rowsOr<T>(run: () => Promise<{ rows: T[] }>): Promise<T[]> {
  try {
    return (await run()).rows
  } catch (error) {
    if (isMissingTable(error)) return []
    throw error
  }
}

function group<R extends { user_id: string }>(rows: R[]): Map<string, R[]> {
  const by = new Map<string, R[]>()
  for (const r of rows) {
    const key = String(r.user_id)
    const had = by.get(key)
    if (had) had.push(r)
    else by.set(key, [r])
  }
  return by
}

/** The next students after `after` (an id), in id order, with everything `emailFor` asks about. */
export async function loadPeople(after: string | null, database: Database = defaultDb, limit = BATCH): Promise<Person[]> {
  const { rows: users } = await database.query(
    `SELECT id, name, email, country, created_at, subscription_status, subscription_expires_at, study_plan
       FROM users
      WHERE role = 'student' AND email LIKE '%@%' AND ($1::uuid IS NULL OR id > $1::uuid)
      ORDER BY id LIMIT $2`,
    [after, limit],
  )
  if (!users.length) return []
  const ids = users.map((u) => String(u.id))
  const [prefs, sent, did, totals, cards, homework] = await Promise.all([
    rowsOr(() => database.query('SELECT user_id, reminders, weekly, news FROM email_settings WHERE user_id = ANY($1::uuid[])', [ids])),
    rowsOr(() => database.query(`SELECT user_id, kind, about, sent_at FROM email_log WHERE user_id = ANY($1::uuid[]) AND (sent_at > NOW() - INTERVAL '40 days' OR about = 'once')`, [ids])),
    rowsOr(() => database.query(
      `SELECT r.user_id, r.created_at AS at, r.percentage AS pct, a.subject
         FROM results r LEFT JOIN assessments a ON a.id = r.assessment_id
        WHERE r.user_id = ANY($1::uuid[]) AND r.created_at > NOW() - INTERVAL '35 days'
       UNION ALL
       SELECT l.user_id, MAX(m.created_at), NULL, NULL
         FROM learnspace_messages m JOIN learnspaces l ON l.id = m.learnspace_id
        WHERE l.user_id = ANY($1::uuid[]) AND m.role = 'user' AND m.created_at > NOW() - INTERVAL '35 days'
        GROUP BY l.user_id, date_trunc('hour', m.created_at)
       UNION ALL
       SELECT user_id, MAX(last_reviewed_at), NULL, NULL
         FROM recall_cards
        WHERE user_id = ANY($1::uuid[]) AND last_reviewed_at > NOW() - INTERVAL '35 days'
        GROUP BY user_id, date_trunc('hour', last_reviewed_at)`,
      [ids],
    )),
    rowsOr(() => database.query('SELECT user_id, COUNT(*)::int AS n FROM results WHERE user_id = ANY($1::uuid[]) GROUP BY user_id', [ids])),
    rowsOr(() => database.query('SELECT user_id, COUNT(*)::int AS n FROM recall_cards WHERE user_id = ANY($1::uuid[]) AND due_at <= NOW() GROUP BY user_id', [ids])),
    // The classes they are in, by id or by the email they were invited with, as Home reads them.
    rowsOr(() => database.query(
      `SELECT DISTINCT u.id AS user_id, a.id, a.title, a.deadline
         FROM users u
         JOIN classroom_members cm ON cm.status = 'accepted' AND (cm.student_id = u.id OR LOWER(cm.student_email) = LOWER(u.email))
         JOIN assignments a ON a.status = 'sent'
          AND (a.classroom_id = cm.classroom_id OR EXISTS (SELECT 1 FROM assignment_classrooms ac WHERE ac.assignment_id = a.id AND ac.classroom_id = cm.classroom_id))
        WHERE u.id = ANY($1::uuid[]) AND a.deadline > NOW() AND a.deadline < NOW() + INTERVAL '3 days'
          AND NOT EXISTS (
            SELECT 1 FROM assignment_results ar
             WHERE ar.assignment_id = a.id AND ar.status = 'completed'
               AND (ar.student_id = u.id OR LOWER(ar.student_email) = LOWER(u.email)))`,
      [ids],
    )),
  ])

  const prefsOf = new Map(prefs.map((p) => [String(p.user_id), { reminders: !!p.reminders, weekly: !!p.weekly, news: !!p.news } as EmailPrefs]))
  const sentOf = group(sent)
  const didOf = group(did)
  const homeworkOf = group(homework)
  const quizzesOf = new Map(totals.map((t) => [String(t.user_id), Number(t.n)]))
  const cardsOf = new Map(cards.map((t) => [String(t.user_id), Number(t.n)]))

  return users.map((u): Person => {
    const id = String(u.id)
    return {
      id,
      name: String(u.name ?? ''),
      email: String(u.email ?? '').trim(),
      country: u.country ?? null,
      createdAt: new Date(u.created_at),
      subscription: { status: String(u.subscription_status ?? ''), expiresAt: u.subscription_expires_at ? new Date(u.subscription_expires_at) : null },
      plan: u.study_plan ?? null,
      prefs: prefsOf.get(id) ?? ALL_ON,
      quizzes: quizzesOf.get(id) ?? 0,
      did: (didOf.get(id) ?? []).map((d) => ({ at: new Date(d.at), ...(d.pct === null || d.pct === undefined ? {} : { pct: Number(d.pct) || 0 }), ...(d.subject ? { subject: String(d.subject) } : {}) })),
      cardsDue: cardsOf.get(id) ?? 0,
      homework: (homeworkOf.get(id) ?? []).map((h) => ({ id: String(h.id), title: String(h.title ?? 'Homework'), dueAt: new Date(h.deadline) })),
      sent: (sentOf.get(id) ?? []).map((s) => ({ kind: String(s.kind), about: String(s.about), at: new Date(s.sent_at) })),
    }
  })
}

export async function loadPrefs(userId: string, database: Database = defaultDb): Promise<EmailPrefs> {
  const rows = await rowsOr(() => database.query('SELECT reminders, weekly, news FROM email_settings WHERE user_id = $1', [userId]))
  return rows[0] ? { reminders: !!rows[0].reminders, weekly: !!rows[0].weekly, news: !!rows[0].news } : ALL_ON
}

/** Changes only what is given. False when this database has no place for it yet. */
export async function savePrefs(userId: string, change: Partial<EmailPrefs>, database: Database = defaultDb): Promise<boolean> {
  try {
    await database.query(
      `INSERT INTO email_settings (user_id, reminders, weekly, news) VALUES ($1, COALESCE($2::boolean, TRUE), COALESCE($3::boolean, TRUE), COALESCE($4::boolean, TRUE))
       ON CONFLICT (user_id) DO UPDATE SET
         reminders = COALESCE($2::boolean, email_settings.reminders),
         weekly = COALESCE($3::boolean, email_settings.weekly),
         news = COALESCE($4::boolean, email_settings.news),
         updated_at = NOW()`,
      [userId, change.reminders ?? null, change.weekly ?? null, change.news ?? null],
    )
    return true
  } catch (error) {
    if (isMissingTable(error)) return false
    throw error
  }
}

export function readPrefs(raw: unknown): Partial<EmailPrefs> {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const out: Partial<EmailPrefs> = {}
  for (const k of ['reminders', 'weekly', 'news'] as const) if (typeof o[k] === 'boolean') out[k] = o[k]
  return out
}
