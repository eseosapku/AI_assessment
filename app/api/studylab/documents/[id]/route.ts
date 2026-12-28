import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { isMissingTable } from '@/lib/pg-errors'
import { pagesIn, textOf } from '@/lib/studylab/documents/outline'
import { SUMMARY_COLUMNS, summaryOf } from '@/lib/studylab/documents/server'
import { parseTitle } from '@/lib/studylab/documents/titles'
import type { DocPage } from '@/lib/studylab/documents/types'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
type Params = { params: Promise<{ id: string }> }

const NOT_FOUND = () => NextResponse.json({ error: 'Those notes are not here.' }, { status: 404 })

/** What a quiz on one part is written from. */
const QUIZ_CHARS = 60_000

/**
 * GET ?user_id= → the file's outline, and the lessons started on each part.
 * With &section=p3 → that part's words, for a quiz on it.
 */
export async function GET(request: NextRequest, { params }: Params) {
  const { id } = await params
  const userId = request.nextUrl.searchParams.get('user_id')?.trim() ?? ''
  if (!UUID_RE.test(id) || !UUID_RE.test(userId)) return NOT_FOUND()
  const section = request.nextUrl.searchParams.get('section')
  try {
    const { rows } = await db.query(
      `SELECT ${SUMMARY_COLUMNS}${section ? ', pages' : ''} FROM study_documents WHERE id = $1 AND user_id = $2`,
      [id, userId],
    )
    if (!rows[0]) return NOT_FOUND()
    const doc = summaryOf(rows[0])
    if (section) {
      const part = doc.sections.find((s) => s.id === section)
      if (!part) return NOT_FOUND()
      const pages = pagesIn(Array.isArray(rows[0].pages) ? (rows[0].pages as DocPage[]) : [], part)
      return NextResponse.json({ data: { title: part.title, subject: doc.subject, text: textOf(pages, doc.word, QUIZ_CHARS) } })
    }
    const lessons = await db.query(
      `SELECT id, document_section AS section, status, lesson_run->>'phase' AS phase, lesson_run->'currentStep' AS step_index,
              CASE WHEN jsonb_typeof(lesson_run->'steps') = 'array' THEN jsonb_array_length(lesson_run->'steps') ELSE 0 END AS steps
         FROM learnspaces WHERE document_id = $1 AND user_id = $2 AND status <> 'removed' ORDER BY updated_at DESC`,
      [id, userId],
    )
    return NextResponse.json({ data: { ...doc, lessons: lessons.rows } })
  } catch (error) {
    if (isMissingTable(error)) return NOT_FOUND()
    console.error('Document fetch error:', error)
    return NextResponse.json({ error: 'Could not open your notes.' }, { status: 500 })
  }
}

// PATCH → rename it
export async function PATCH(request: NextRequest, { params }: Params) {
  const { id } = await params
  const body = await request.json().catch(() => null)
  const userId = String(body?.user_id ?? '').trim()
  const title = parseTitle(String(body?.title ?? ''))
  if (!UUID_RE.test(id) || !UUID_RE.test(userId)) return NOT_FOUND()
  if (!title) return NextResponse.json({ error: 'Give it a name.' }, { status: 400 })
  try {
    const { rows } = await db.query(
      `UPDATE study_documents SET title = $3 WHERE id = $1 AND user_id = $2 RETURNING ${SUMMARY_COLUMNS}`,
      [id, userId, title],
    )
    return rows[0] ? NextResponse.json({ data: summaryOf(rows[0]) }) : NOT_FOUND()
  } catch (error) {
    console.error('Document rename error:', error)
    return NextResponse.json({ error: 'Could not rename it. Try again.' }, { status: 500 })
  }
}

// DELETE → the file's words go for good. Lessons made from it stay, and carry on from their plan.
export async function DELETE(request: NextRequest, { params }: Params) {
  const { id } = await params
  const userId = request.nextUrl.searchParams.get('user_id')?.trim() ?? ''
  if (!UUID_RE.test(id) || !UUID_RE.test(userId)) return NOT_FOUND()
  try {
    const { rows } = await db.query('DELETE FROM study_documents WHERE id = $1 AND user_id = $2 RETURNING id', [id, userId])
    return rows[0] ? NextResponse.json({ ok: true }) : NOT_FOUND()
  } catch (error) {
    console.error('Document delete error:', error)
    return NextResponse.json({ error: 'Could not remove it. Try again.' }, { status: 500 })
  }
}
