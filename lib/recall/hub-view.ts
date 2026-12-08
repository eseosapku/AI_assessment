// Client-safe: what the Recall hub says and shows, worked out from the summary. Pure, so it is tested (hub-view.test.ts).
import { bookTitle } from '@/lib/studylab/book-title'
import { familyFor, type FamilyName } from '@/lib/studylab/subjectFamily'
import type { KanaContext } from './kana-line'
import type { RecallDeck, RecallForecast, RecallSummary } from './types'

export type HubState = 'new' | 'clear' | 'due' | 'busy'

/** At this many cards due, the hub offers a shorter session as well. */
export const BUSY_AT = 40
/** The shorter session's size ("Or just 20 now"). */
export const SHORT_SESSION = 20

/** new: no cards at all. clear: cards, none due. busy: BUSY_AT or more due. */
export function hubState(s: Pick<RecallSummary, 'due_today' | 'total_cards'>): HubState {
  const due = Math.max(0, Number(s.due_today) || 0)
  const total = Math.max(0, Number(s.total_cards) || 0)
  if (total === 0 && due === 0) return 'new'
  if (due === 0) return 'clear'
  return due >= BUSY_AT ? 'busy' : 'due'
}

/**
 * How long a review takes: about 15 seconds a card (the approved Recall mockup), never "0 minutes".
 * 7 cards are about 2 min, 20 about 5. Recall and Home both use this one rule.
 */
export const reviewMinutes = (cards: number) => Math.max(1, Math.round((Math.max(0, cards) * 15) / 60))

export const cardsWord = (n: number) => (n === 1 ? '1 card' : `${n} cards`)

/** One row in "Your decks": every deck from the same chapter together (a chapter quizzed twice is one deck here). */
export type HubDeck = {
  key: string
  /** The chapter, or "Physics quiz" for a quiz on several chapters. */
  name: string
  /** The subject's plain name ("Physics"), as Home and Progress name it, or ''. */
  subject: string
  family: FamilyName
  /** The chapter's Gap Map picture, or null (the tile falls back to the logo's squares). */
  art: string | null
  cards: number
  due: number
  chapter: string | null
  /** True when the cards came from a quiz (so "From your … quiz" is true). */
  fromQuiz: boolean
}

/** The subject as Home and Progress name it ("NERDC Senior Secondary 1 — Physics" is "Physics"), or ''. */
export const subjectOf = (raw: string | null | undefined) => (String(raw ?? '').trim() ? bookTitle(String(raw)).subject : '')

const MISSED = /\s*[—–-]\s*missed items\s*$/i

/** A deck's name: its chapter; else its title without "— missed items"; a bare subject reads "Physics quiz". */
export function deckName(d: Pick<RecallDeck, 'chapter' | 'title' | 'subject'>, subject: string): string {
  if (d.chapter) return d.chapter
  const title = String(d.title ?? '').replace(MISSED, '').trim()
  const raw = String(d.subject ?? '').trim()
  if (!title || title === raw || title === subject) return subject ? `${subject} quiz` : 'Quiz'
  return title
}

/** Decks for the list: grouped by chapter, most due first, then in the summary's order (newest first). */
export function hubDecks(decks: readonly RecallDeck[]): HubDeck[] {
  const by = new Map<string, HubDeck & { order: number }>()
  decks.forEach((d, order) => {
    const subject = subjectOf(d.subject)
    const chapter = d.chapter ? String(d.chapter).trim() : null
    const key = chapter ? `c:${subject.toLowerCase()}:${chapter.toLowerCase()}` : `d:${d.id}`
    const cards = Math.max(0, Number(d.card_count) || 0)
    const due = Math.max(0, Number(d.due_count) || 0)
    const fromQuiz = Boolean(d.sourceQuiz || chapter)
    const cur = by.get(key)
    if (cur) {
      cur.cards += cards
      cur.due += due
      cur.art = cur.art ?? d.art ?? null
      cur.fromQuiz = cur.fromQuiz || fromQuiz
      return
    }
    by.set(key, {
      key, order, subject, chapter, cards, due, fromQuiz,
      name: deckName(d, subject),
      family: familyFor(d.subject || d.title).name,
      art: d.art ?? null,
    })
  })
  return [...by.values()]
    .sort((a, b) => b.due - a.due || a.order - b.order)
    .map(({ order: _order, ...deck }) => deck)
}

/** "from 5 of your quizzes", "from your Waves and optics quiz". One quiz imported twice counts once (same source date). */
export function dueSource(decks: readonly RecallDeck[]): string {
  const due = decks.filter((d) => (Number(d.due_count) || 0) > 0)
  if (!due.length) return ''
  const quizzes = new Set(due.map((d) => d.sourceDate ?? d.id))
  if (quizzes.size > 1) return `from ${quizzes.size} of your quizzes`
  const d = due[0]
  const name = deckName(d, subjectOf(d.subject))
  if (d.chapter) return `from your ${d.chapter} quiz`
  return d.sourceQuiz || / quiz$/.test(name) ? `from your ${name}` : `from ${name}`
}

const DN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const DF = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** A forecast date ("2026-12-09") as that local calendar day, or null. */
export function localDay(iso: string | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '')
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null
}

/** A local calendar day as the forecast writes it ("2026-12-09"). */
export function isoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Whole local calendar days from `now` to `day` (0 = later today, 1 = tomorrow), however late in the day it is. */
export function daysUntil(day: Date, now: Date): number {
  return Math.round((Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000)
}

/**
 * The Coming back pile a card is counted on, by its due date and interval: the same buckets as bucketForecast
 * (lib/recall/forecast.ts) read through comingBackPiles, so a rated card hops into the pile the hub will count it on.
 * Due now or earlier, or later today: 'today'. An interval of 21 days or more: 'kept'. Tomorrow to six days out:
 * that local date ("2026-12-11"). Further: 'later'.
 */
export function pileKeyFor(due: Date | string, intervalDays: number | string, now: Date): string {
  const d = due instanceof Date ? due : new Date(due)
  if (!Number.isFinite(d.getTime()) || d.getTime() <= now.getTime()) return 'today'
  if (Number(intervalDays) >= 21) return 'kept'
  const off = daysUntil(d, now)
  if (off <= 0) return 'today'
  return off <= 6 ? isoDay(d) : 'later'
}

/** One pile of Coming back. `key` is its stable data-day value: 'today', the day's ISO date, 'later' or 'kept'. */
export type ComingBackPile = {
  key: string
  count: number
  /** The day's name on a wide strip ("Tomorrow", "Thu 10"). */
  label: string
  /** The small line under it ("Wed 9", "1–3 weeks"), or ''. */
  sub: string
  /** The day's name on a phone or a compact strip ("Wed", "Later"). */
  short: string
  /** What a screen reader says ("Thursday 10 December: 2 cards"). */
  spoken: string
}

/**
 * The nine piles of Coming back, left to right: Today, the next six days, Later (1 to 3 weeks), Kept for good.
 * Today is forecast.today (due now) plus days[0] (later today); the day piles are days[1..6], keyed by their own dates
 * (the student's local calendar), so the review can find a pile by date. Missing days are filled from `now`.
 * `added` (the review): cards filed this session, by pile key, counted on their piles too.
 */
export function comingBackPiles(forecast: RecallForecast, now: Date = new Date(), added?: Readonly<Record<string, number>>): ComingBackPile[] {
  const days = forecast.days ?? []
  const n = (v: unknown) => Math.max(0, Number(v) || 0)
  const plus = (key: string) => n(added?.[key])
  const today = localDay(days[0]?.date) ?? new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const laterToday = n(days[0]?.count)
  const todayCount = n(forecast.today) + laterToday + plus('today')
  const piles: ComingBackPile[] = [{
    key: 'today',
    count: todayCount,
    label: 'Today',
    sub: laterToday ? 'and later today' : 'due now',
    short: 'Today',
    spoken: `Today, due now${laterToday ? ' and later today' : ''}: ${cardsWord(todayCount)}`,
  }]
  for (let i = 1; i <= 6; i++) {
    const d = localDay(days[i]?.date) ?? new Date(today.getFullYear(), today.getMonth(), today.getDate() + i)
    const name = `${DN[d.getDay()]} ${d.getDate()}`
    const full = `${DF[d.getDay()]} ${d.getDate()} ${MONTH[d.getMonth()]}`
    const key = localDay(days[i]?.date) ? String(days[i].date) : isoDay(d)
    const count = n(days[i]?.count) + plus(key)
    piles.push({
      key,
      count,
      label: i === 1 ? 'Tomorrow' : name,
      sub: i === 1 ? name : '',
      short: DN[d.getDay()],
      spoken: `${i === 1 ? `Tomorrow, ${full}` : full}: ${cardsWord(count)}`,
    })
  }
  const later = n(forecast.later) + plus('later')
  const kept = n(forecast.kept) + plus('kept')
  piles.push({ key: 'later', count: later, label: 'Later', sub: '1–3 weeks', short: 'Later', spoken: `Later, in 1 to 3 weeks: ${cardsWord(later)}` })
  piles.push({ key: 'kept', count: kept, label: 'Kept for good', sub: 'a month or more', short: 'Kept', spoken: `Kept for good, back in a month or more: ${cardsWord(kept)}` })
  return piles
}

const comeBack = (n: number) => (n === 1 ? 'The next card comes' : `The next ${n} cards come`)

/** All clear: when the next ones come back ("Nothing is due. The next 3 cards come back tomorrow, Wednesday 9 Dec."). */
export function nextBackLine(f: RecallForecast | null | undefined): string {
  if (!f) return 'Nothing is due.'
  const days = f.days ?? []
  const laterToday = Math.max(0, Number(days[0]?.count) || 0)
  if (laterToday) return `Nothing is due yet. ${comeBack(laterToday)} back later today.`
  for (let i = 1; i <= 6; i++) {
    const n = Math.max(0, Number(days[i]?.count) || 0)
    if (!n) continue
    const d = localDay(days[i]?.date)
    const date = d ? `${DF[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}` : ''
    const when = i === 1 ? (date ? `tomorrow, ${date}` : 'tomorrow') : date ? `on ${date}` : `in ${i} days`
    return `Nothing is due. ${comeBack(n)} back ${when}.`
  }
  if ((Number(f.later) || 0) > 0) return 'Nothing is due. The next cards come back in 1 to 3 weeks.'
  if ((Number(f.kept) || 0) > 0) return 'Nothing is due. Your cards are kept for good now: they come back about once a month.'
  return 'Nothing is due.'
}

/**
 * Kana's context for the hub. 'clear' says "Come back tomorrow", so it is used only when cards really do come back
 * tomorrow; otherwise the hub's own "Nothing due today." The chapter with most cards due names the top deck.
 */
export function hubKanaContext(s: RecallSummary, decks: readonly HubDeck[], now: Date): KanaContext {
  const state = hubState(s)
  const due = Math.max(0, Number(s.due_today) || 0)
  const days = s.forecast?.days ?? []
  const tomorrow = Math.max(0, Number(days[1]?.count) || 0)
  const base = { due, keptTotal: Math.max(0, Number(s.forecast?.kept) || 0), first: false, now, tomorrow }
  if (state === 'new') return { ...base, moment: 'new' }
  if (state === 'busy') return { ...base, moment: 'busy' }
  if (state === 'clear') {
    const laterToday = Math.max(0, Number(days[0]?.count) || 0)
    return { ...base, moment: tomorrow > 0 && laterToday === 0 ? 'clear' : 'hub' }
  }
  const top = decks.find((d) => d.chapter && d.due > 0)
  return { ...base, moment: 'hub', topChapter: top?.chapter ?? undefined, topCount: top?.due }
}
