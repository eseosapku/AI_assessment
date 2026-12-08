// Server only: reads the database and the Gap Map picture map (artPathFor).
import { db } from '@/lib/db'
import { artPathFor } from '@/lib/studylab/gap-art'
import type { DeckSource } from './card-view'

const UUID_TEXT = '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'

/** topic_ids may arrive as a Postgres int[] or as text. */
function toIds(value: unknown): number[] {
  const list = Array.isArray(value) ? value : String(value ?? '').replace(/[{}[\]]/g, '').split(',')
  return list.map((v) => Number(String(v).trim())).filter((n) => Number.isInteger(n) && n > 0)
}

/**
 * Where each deck's cards came from. A deck built from a quiz has that quiz's
 * result id as its source_ref; the quiz's chapters (assessments.topic_ids) give
 * the chapter name and its Gap Map picture. Decks from lessons (source
 * 'studylab') or typed in by hand have no chapter link, so they get nulls.
 * Read-only and best effort: any failure means no sources, not a broken page.
 */
export async function deckSources(userId: string, deckIds: readonly string[]): Promise<Record<string, DeckSource>> {
  const ids = [...new Set(deckIds.filter(Boolean))]
  if (!ids.length) return {}
  try {
    // The CASE keeps the cast away from any source_ref that is not a uuid.
    const rows = (
      await db.query(
        `SELECT d.id AS deck_id, r.created_at AS quiz_at, a.topic_ids, a.subject
           FROM recall_decks d
           LEFT JOIN results r
             ON d.source = 'assessment'
            AND r.id = (CASE WHEN d.source_ref ~* '${UUID_TEXT}' THEN d.source_ref::uuid END)
            AND r.user_id = d.user_id
           LEFT JOIN assessments a ON a.id = r.assessment_id
          WHERE d.user_id = $1 AND d.id = ANY($2::uuid[])`,
        [userId, ids],
      )
    ).rows as { deck_id: string; quiz_at: string | Date | null; topic_ids: unknown; subject?: string | null }[]

    const topicIds = [...new Set(rows.flatMap((r) => toIds(r.topic_ids)))]
    const names = new Map<number, string>()
    if (topicIds.length) {
      const t = await db.query(`SELECT topic_id, topic FROM topics WHERE topic_id = ANY($1::int[])`, [topicIds])
      for (const row of t.rows as { topic_id: number; topic: string }[]) names.set(Number(row.topic_id), String(row.topic ?? '').trim())
    }

    const out: Record<string, DeckSource> = {}
    for (const r of rows) {
      const tids = toIds(r.topic_ids)
      // A quiz on one chapter is named after it; a mixed quiz has no single chapter.
      const chapter = tids.length === 1 ? names.get(tids[0]) || null : null
      const withArt = tids.find((id) => artPathFor(id))
      const quizAt = r.quiz_at instanceof Date ? r.quiz_at.toISOString() : r.quiz_at ? String(r.quiz_at) : null
      const subject = String(r.subject ?? '').trim()
      const sourceQuiz = quizAt ? (chapter ? `${chapter} quiz` : subject ? `${subject} quiz` : null) : null
      out[String(r.deck_id)] = {
        art: withArt !== undefined ? artPathFor(withArt) : null,
        chapter,
        sourceQuiz,
        sourceDate: quizAt,
      }
    }
    return out
  } catch (error) {
    console.error('Recall deck sources error:', error)
    return {}
  }
}
