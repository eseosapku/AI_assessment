import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { intArrayParam, jsonbParam } from '@/lib/pg-json'
import { assertSubscriptionAccess, incrementFreeAssessmentUsage, subscriptionPaywallBody } from '@/lib/subscription-server'
import { readyQuizFor } from '@/lib/ready'
import { loadReadyQuiz } from '@/lib/ready/content'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const STYLE = 'Test Style (Textbooks)'

/**
 * POST /api/practice/first { user_id, topic_id }: the chapter's ready-made quiz, saved as the
 * student's own. It counts as one of the free ones, once: asked for again, the same quiz comes back.
 * Answers what the quiz generator answers, so the quiz page can't tell them apart.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null)
    const userId = String(body?.user_id ?? '').trim()
    const entry = readyQuizFor(Number(body?.topic_id))
    if (!UUID_RE.test(userId)) return NextResponse.json({ error: 'A valid user_id is required' }, { status: 400 })
    const quiz = entry ? await loadReadyQuiz(entry.id) : null
    if (!quiz) return NextResponse.json({ error: 'There is no ready quiz for that chapter.' }, { status: 404 })

    const answer = (id: string) =>
      NextResponse.json({
        questions: quiz.questions,
        estimated_time: quiz.estimated_time,
        assessment_id: id,
        subject: quiz.subject,
        topics: [quiz.title],
        style: STYLE,
        curriculum: 'rwanda',
        questionType: 'mcq',
        textbook_id: quiz.textbook_id,
        topic_ids: quiz.topic_ids,
        subtopic_ids: [],
        subtopic_id: null,
      })

    const had = await db.query<{ id: string }>(
      `SELECT id FROM assessments WHERE user_id = $1 AND questions_data->0->>'ready' = $2 ORDER BY created_at LIMIT 1`,
      [userId, quiz.id],
    )
    if (had.rows[0]) return answer(String(had.rows[0].id))

    const gate = await assertSubscriptionAccess(userId, 'assessment')
    if (!gate.allowed) return NextResponse.json(subscriptionPaywallBody(gate), { status: 402 })

    const subtopics = [...new Set(quiz.questions.map((q) => Number(q.subtopic_id)).filter((n) => Number.isInteger(n) && n > 0))]
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO assessments (user_id, subject, difficulty, duration, questions_data, status, textbook_id, topic_ids, subtopic_ids)
       VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8::int[],$9::int[])
       RETURNING id`,
      [
        userId, quiz.subject, STYLE, quiz.estimated_time,
        // The mark on the first question is how the same quiz is found again.
        jsonbParam(quiz.questions.map((q, i) => (i ? q : { ...q, ready: quiz.id }))),
        'completed', quiz.textbook_id, intArrayParam(quiz.topic_ids), intArrayParam(subtopics),
      ],
    )
    await incrementFreeAssessmentUsage(userId)
    return answer(String(rows[0].id))
  } catch (error) {
    console.error('Ready quiz failed:', error)
    return NextResponse.json({ error: 'The quiz didn’t open. Try again in a moment.' }, { status: 500 })
  }
}
