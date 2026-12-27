import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { isMissingTable } from '@/lib/pg-errors'
import { timeZoneOf } from '@/lib/time-zone'
import type { StudyDay } from '@/lib/study-days'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const DAYS_BACK = 400

async function rowsOr<T>(run: () => Promise<{ rows: T[] }>): Promise<T[]> {
  try {
    return (await run()).rows
  } catch (error) {
    if (isMissingTable(error)) return []
    throw error
  }
}

/**
 * GET /api/user/study-days?user_id=&tz= → the days this student studied, newest
 * first, in their own time zone: quizzes finished, lessons worked in, Recall
 * cards reviewed. The streak and the plan's past days are drawn from it.
 */
export async function GET(request: NextRequest) {
  const userId = String(request.nextUrl.searchParams.get('user_id') ?? '').trim()
  if (!UUID_RE.test(userId)) return NextResponse.json({ error: 'A valid user_id is required' }, { status: 400 })
  const tz = timeZoneOf(request.nextUrl.searchParams.get('tz'))
  const args = [userId, tz, DAYS_BACK]

  try {
    const [quizzes, lessons, cards, reviewed] = await Promise.all([
      rowsOr(() => db.query<{ day: string; pct: number | string | null; subject: string | null; topic_id: number | string | null }>(
        `SELECT to_char(r.created_at AT TIME ZONE $2, 'YYYY-MM-DD') AS day, r.percentage AS pct, a.subject,
                (to_jsonb(a.topic_ids) ->> 0) AS topic_id
           FROM results r
           LEFT JOIN assessments a ON a.id = r.assessment_id
          WHERE r.user_id = $1 AND r.created_at > NOW() - ($3::int * INTERVAL '1 day')
          ORDER BY r.created_at`,
        args,
      )),
      rowsOr(() => db.query<{ day: string; n: number }>(
        `SELECT to_char(m.created_at AT TIME ZONE $2, 'YYYY-MM-DD') AS day, COUNT(DISTINCT m.learnspace_id)::int AS n
           FROM learnspace_messages m
           JOIN learnspaces l ON l.id = m.learnspace_id
          WHERE l.user_id = $1 AND m.role = 'user' AND m.created_at > NOW() - ($3::int * INTERVAL '1 day')
          GROUP BY 1`,
        args,
      )),
      rowsOr(() => db.query<{ day: string; n: number }>(
        `SELECT to_char(last_reviewed_at AT TIME ZONE $2, 'YYYY-MM-DD') AS day, COUNT(*)::int AS n
           FROM recall_cards
          WHERE user_id = $1 AND last_reviewed_at > NOW() - ($3::int * INTERVAL '1 day')
          GROUP BY 1`,
        args,
      )),
      // Days cards were reviewed that have since come round again (app/api/recall/review/route.ts).
      rowsOr(() => db.query<{ day: string; n: number }>(
        `SELECT to_char(day, 'YYYY-MM-DD') AS day, cards AS n
           FROM recall_days
          WHERE user_id = $1 AND day > CURRENT_DATE - $2::int`,
        [userId, DAYS_BACK],
      )),
    ])

    const byDay = new Map<string, StudyDay>()
    const at = (day: string) => {
      const had = byDay.get(day)
      if (had) return had
      const fresh: StudyDay = { day, quizzes: [], lessons: 0, cards: 0 }
      byDay.set(day, fresh)
      return fresh
    }
    for (const q of quizzes) {
      const topicId = Number(q.topic_id)
      at(q.day).quizzes.push({ topicId: Number.isInteger(topicId) && topicId > 0 ? topicId : null, subject: String(q.subject ?? ''), pct: Math.round(Number(q.pct) || 0) })
    }
    for (const l of lessons) at(l.day).lessons = Number(l.n) || 0
    for (const c of cards) at(c.day).cards = Number(c.n) || 0
    for (const r of reviewed) {
      const d = at(r.day)
      d.cards = Math.max(d.cards, Number(r.n) || 1)
    }
    return NextResponse.json({ data: [...byDay.values()].sort((a, b) => (a.day < b.day ? 1 : -1)) })
  } catch (error) {
    console.error('Study days error:', error)
    return NextResponse.json({ error: 'Could not load your study days.' }, { status: 500 })
  }
}
