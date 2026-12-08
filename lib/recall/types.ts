export type RecallCardInput = {
  front: string
  back: string
  hint?: string | null
  front_image_url?: string | null
  front_diagram_svg?: string | null
}

export type RecallCard = RecallCardInput & {
  id: string
  deck_id: string
  user_id: string
  subject?: string | null
  ease_factor: number
  interval_days: number
  repetitions: number
  due_at: string
  last_reviewed_at?: string | null
  /** 1 I forgot, 2 Almost, 3 Got it, 4 Too easy. Null until reviewed, or when the column is missing. */
  last_rating?: number | null
  created_at: string
}

export type RecallRatingValue = 1 | 2 | 3 | 4

/** What the Recall screens get for each card. Source fields are null when the card has no chapter link. */
export type RecallCardView = RecallCard & {
  art: string | null
  chapter: string | null
  sourceQuiz: string | null
  sourceDate: string | null
  lastRating: RecallRatingValue | null
  /** repetitions, or 1 when the card has been reviewed but its streak was reset. */
  timesSeen: number
}

/**
 * Contract (dates are the student's local calendar days):
 * - today: cards due now or earlier. Equals the summary's due_today.
 * - days[0]: today's local date, holding cards due LATER today (not yet due).
 * - days[1..6]: the next 6 local dates.
 * - The "Today" pile in the UI = today + days[0].count.
 */
export type RecallForecast = {
  today: number
  days: { date: string; count: number }[]
  /** Due in 7 to 20 days. */
  later: number
  /** Interval of 21 days or more. */
  kept: number
}

export type RecallDeck = {
  id: string
  user_id: string
  title: string
  subject?: string | null
  card_count?: number
  due_count?: number
  created_at: string
  art?: string | null
  chapter?: string | null
  sourceQuiz?: string | null
  sourceDate?: string | null
}

export type RecallSummary = {
  due_today: number
  total_cards: number
  decks: RecallDeck[]
  forecast: RecallForecast
  storage: 'database' | 'local'
}
