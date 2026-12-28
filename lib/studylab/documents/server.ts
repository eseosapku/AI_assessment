import { db } from '@/lib/db'
import { isMissingColumn, isMissingTable } from '@/lib/pg-errors'
import { pagesIn } from './outline'
import type { LessonSource } from './teach'
import type { DocPage, DocSection, DocumentSummary, PageWord } from './types'

const words = (v: unknown): PageWord => (v === 'slide' || v === 'part' ? v : 'page')

export function summaryOf(row: Record<string, unknown>): DocumentSummary {
  return {
    id: String(row.id),
    title: String(row.title ?? 'My notes'),
    kind: String(row.kind ?? 'text') as DocumentSummary['kind'],
    word: words(row.page_word),
    subject: row.subject ? String(row.subject) : null,
    pageCount: Number(row.page_count) || 0,
    pagesRead: Number(row.pages_read) || 0,
    sections: Array.isArray(row.sections) ? (row.sections as DocSection[]) : [],
    createdAt: new Date(String(row.created_at)).toISOString(),
  }
}

/** Everything but the pages: a book's text is never read just to list it. */
export const SUMMARY_COLUMNS = 'id, title, kind, page_word, subject, page_count, pages_read, sections, created_at'

/**
 * The pages a lesson teaches, or null: for any other lesson, for one whose file
 * the student has since removed (it carries on from its plan), and before the
 * table exists.
 */
export async function loadLessonSource(space: Record<string, unknown>): Promise<LessonSource | null> {
  const id = space.document_id
  if (!id) return null
  try {
    const { rows } = await db.query(
      'SELECT title, page_word, sections, pages FROM study_documents WHERE id = $1 AND user_id = $2 LIMIT 1',
      [String(id), String(space.user_id)],
    )
    const row = rows[0] as Record<string, unknown> | undefined
    if (!row) return null
    const section = (Array.isArray(row.sections) ? (row.sections as DocSection[]) : []).find((s) => s.id === String(space.document_section ?? ''))
    if (!section) return null
    const pages = pagesIn(Array.isArray(row.pages) ? (row.pages as DocPage[]) : [], section)
    return pages.length ? { title: String(row.title ?? 'My notes'), word: words(row.page_word), section, pages } : null
  } catch (error) {
    if (isMissingTable(error) || isMissingColumn(error)) return null
    throw error
  }
}
