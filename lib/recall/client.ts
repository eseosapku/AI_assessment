'use client'

import { browserTimeZone } from '@/lib/time-zone'
import type { RecallCard, RecallCardView, RecallSummary } from '@/lib/recall/types'
import { buildMissedRecallCards } from '@/lib/recall/build-missed-cards'
import { localAddCards, localDueCards, localReviewCard, localSummary } from '@/lib/recall/local-store'
import { scheduleReview, type RecallRating } from '@/lib/recall/sm2'

/**
 * True only for the summary route's own "the Recall tables aren't there" answer
 * (503 with { fallback: true }), when the browser's own store is the right place
 * to look. Any other failure is an error, not an empty Recall.
 */
export function isLocalFallback(status: number, body: unknown): boolean {
  return status === 503 && typeof body === 'object' && body !== null && (body as { fallback?: unknown }).fallback === true
}

/**
 * The hub's summary. Local storage stands in only when the server says to (the
 * 503 fallback) or can't be reached at all (offline). Any other failure throws,
 * so a student with cards never sees "No cards yet" because of a server error.
 */
export async function fetchRecallSummary(userId: string): Promise<RecallSummary> {
  let res: Response
  try {
    res = await fetch(`/api/recall/summary?user_id=${encodeURIComponent(userId)}&tz_offset=${-new Date().getTimezoneOffset()}`, { cache: 'no-store' })
  } catch {
    return localSummary(userId)
  }
  if (res.ok) return await res.json()
  const body = await res.json().catch(() => null)
  if (isLocalFallback(res.status, body)) return localSummary(userId)
  throw new Error(`Recall summary failed (${res.status})`)
}

/**
 * The cards due now. Local storage stands in only for local mode (the 503 fallback) or no connection at all,
 * as for the summary. Any other failure throws, so the review can say it couldn't load the cards instead of
 * "Nothing due".
 */
export async function fetchDueCards(userId: string): Promise<RecallCardView[]> {
  let res: Response
  try {
    res = await fetch(`/api/recall/due?user_id=${encodeURIComponent(userId)}`, { cache: 'no-store' })
  } catch {
    return localDueCards(userId)
  }
  if (res.ok) {
    const json = await res.json()
    return json.data ?? json.cards ?? []
  }
  const body = await res.json().catch(() => null)
  if (isLocalFallback(res.status, body)) return localDueCards(userId)
  throw new Error(`Recall due cards failed (${res.status})`)
}

/** Where a rating went: the server; this device (local mode, or no connection); or nowhere (a server error). */
export type ReviewSaved = 'server' | 'local' | 'failed'

/**
 * Saves one rating. It is kept on this device only in local mode (the 503 fallback) or with no connection at all;
 * a server error is 'failed', never quietly kept here, where the server would never see it.
 */
export async function submitReview(userId: string, card: RecallCard, rating: RecallRating): Promise<ReviewSaved> {
  const keepHere = (): ReviewSaved => {
    const next = scheduleReview(
      {
        ease_factor: card.ease_factor,
        interval_days: card.interval_days,
        repetitions: card.repetitions,
        due_at: card.due_at,
      },
      rating,
    )
    localReviewCard(userId, card.id, next, rating)
    return 'local'
  }

  let res: Response
  try {
    res = await fetch('/api/recall/review', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, cardId: card.id, rating, tz: browserTimeZone() }),
    })
  } catch {
    return keepHere()
  }
  if (res.ok) return 'server'
  const body = await res.json().catch(() => null)
  return isLocalFallback(res.status, body) ? keepHere() : 'failed'
}

export async function importResultToRecall(userId: string, resultId: string) {
  try {
    const res = await fetch('/api/recall/import-result', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, resultId }),
    })
    const json = await res.json()
    if (res.ok) return json
    if (res.status === 503) throw new Error('fallback')
  } catch (e: any) {
    if (e?.message !== 'fallback') throw e
  }

  // Local fallback: fetch result and build cards client-side
  const res = await fetch(`/api/results/${resultId}?user_id=${encodeURIComponent(userId)}`)
  const json = await res.json()
  if (!res.ok) throw new Error(json.error || 'Failed to load result')

  const row = json.data
  const questions = Array.isArray(row?.questions_data) ? row.questions_data : []
  const answers = row?.answers ?? {}
  const subject = row?.assessments?.subject ?? 'Assessment'
  const cards = buildMissedRecallCards(questions, answers, subject)

  if (!cards.length) return { added: 0 }
  return localAddCards(userId, { title: `${subject} — missed items`, subject, cards })
}

// Pull missed items from any past assessment results that aren't carded yet, so
// Recall fills from the student's real work. Safe to call on every Recall open.
export async function backfillRecall(userId: string): Promise<{ decksAdded: number; cardsAdded: number }> {
  try {
    const res = await fetch('/api/recall/backfill', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    })
    if (res.ok) return res.json()
  } catch {
    // no-op: Recall still works with whatever is already saved
  }
  return { decksAdded: 0, cardsAdded: 0 }
}
