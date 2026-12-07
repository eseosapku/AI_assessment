import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/** topic_ids may arrive as a Postgres int[] or a JSON / array-literal string. */
function toIdArray(value: unknown): number[] {
  const keep = (v: unknown) => Number(v)
  if (Array.isArray(value)) return value.map(keep).filter((n) => Number.isInteger(n) && n > 0)
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value)
      if (Array.isArray(parsed)) return parsed.map(keep).filter((n) => Number.isInteger(n) && n > 0)
    } catch {
      return value.replace(/[{}]/g, '').split(',').map((v) => Number(v.trim())).filter((n) => Number.isInteger(n) && n > 0)
    }
  }
  return []
}

/**
 * Every paper the student has sat, lean: what the Progress page lists, charts
 * and puts on a report card. Unlike /api/results it carries no questions or
 * answers (a term of papers stays a few kilobytes), and unlike the dashboard
 * it is not cut to the latest six. Read-only.
 */
export async function GET(request: NextRequest) {
  try {
    const userId = String(request.nextUrl.searchParams.get('user_id') ?? '').trim()
    if (!userId || !UUID_RE.test(userId)) {
      return NextResponse.json({ error: 'A valid user_id is required' }, { status: 400 })
    }

    // Work set by a teacher is saved with assessment_id NULL and hangs off
    // assignment_results, so its subject and title come from the assignment
    // (the same recovery the dashboard does). LATERAL ... LIMIT 1 so a second
    // assignment_results row cannot list the same paper twice.
    const rows = (
      await db.query(
        `SELECT r.id, r.assessment_id, r.created_at, r.score, r.percentage, r.total_questions,
                r.submission_reason,
                CASE WHEN r.answers IS NULL THEN TRUE
                     ELSE btrim(r.answers::text) IN ('', '{}', '[]', 'null', '""') END AS unanswered,
                a.subject AS assessment_subject, a.difficulty, a.textbook_id, a.topic_ids,
                asg.subject AS assignment_subject, asg.title AS assignment_title,
                (asg.id IS NOT NULL) AS from_assignment
           FROM results r
           LEFT JOIN assessments a ON a.id = r.assessment_id
           LEFT JOIN LATERAL (
             SELECT asg.id, asg.subject, asg.title
               FROM assignment_results ar
               JOIN assignments asg ON asg.id = ar.assignment_id
              WHERE ar.result_id = r.id
              ORDER BY ar.completed_at DESC NULLS LAST
              LIMIT 1
           ) asg ON TRUE
          WHERE r.user_id = $1
          ORDER BY r.created_at DESC`,
        [userId],
      )
    ).rows as any[]

    // The chapters each quiz was set on, by name, so a paper reads as
    // "Waves and optics" rather than the book it came from.
    const topicIds = [...new Set(rows.flatMap((r) => toIdArray(r.topic_ids)))]
    const topicName = new Map<number, string>()
    if (topicIds.length > 0) {
      const t = await db.query(`SELECT topic_id, topic FROM topics WHERE topic_id = ANY($1::int[])`, [topicIds])
      for (const row of t.rows as any[]) topicName.set(Number(row.topic_id), String(row.topic ?? ''))
    }

    const papers = rows.map((r) => {
      const ids = toIdArray(r.topic_ids)
      const pct = Number(r.percentage ?? r.score ?? 0)
      return {
        id: String(r.id),
        assessmentId: r.assessment_id ? String(r.assessment_id) : null,
        createdAt: r.created_at ? new Date(r.created_at).toISOString() : null,
        percentage: Number.isFinite(pct) ? pct : 0,
        totalQuestions: Number.isFinite(Number(r.total_questions)) ? Number(r.total_questions) : null,
        subject: String(r.assessment_subject || r.assignment_subject || '').trim(),
        difficulty: r.difficulty ? String(r.difficulty) : null,
        textbookId: Number.isInteger(Number(r.textbook_id)) && Number(r.textbook_id) > 0 ? Number(r.textbook_id) : null,
        topicIds: ids,
        topics: ids.map((id) => topicName.get(id)).filter((n): n is string => !!n && !!n.trim()),
        fromAssignment: Boolean(r.from_assignment),
        assignmentTitle: r.assignment_title ? String(r.assignment_title) : null,
        autoSubmitted: String(r.submission_reason ?? '').toLowerCase() === 'violation',
        unanswered: Boolean(r.unanswered),
      }
    })

    return NextResponse.json({ data: { papers } })
  } catch (err) {
    console.error('Progress papers fetch error:', err)
    return NextResponse.json({ error: 'Failed to load your papers' }, { status: 500 })
  }
}
