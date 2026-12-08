// Client-safe: no database imports, so local mode can use it too.
import type { RecallCard, RecallCardView, RecallRatingValue } from './types'

export type DeckSource = {
  art: string | null
  chapter: string | null
  sourceQuiz: string | null
  sourceDate: string | null
}

export const NO_SOURCE: DeckSource = { art: null, chapter: null, sourceQuiz: null, sourceDate: null }


/** The card plus the fields the new Recall screens read. */
export function toCardView(card: RecallCard, source: DeckSource = NO_SOURCE): RecallCardView {
  const rating = Number(card.last_rating)
  const lastRating = [1, 2, 3, 4].includes(rating) ? (rating as RecallRatingValue) : null
  const reps = Number(card.repetitions) || 0
  // A forgotten card resets repetitions to 0, but it has still been seen.
  const timesSeen = Math.max(reps, card.last_reviewed_at ? 1 : 0)
  return { ...card, ...source, lastRating, timesSeen }
}
