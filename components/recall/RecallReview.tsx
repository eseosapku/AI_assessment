'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useId, useMemo, useReducer, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react'
import { RotateCw, X } from 'lucide-react'
import { useAuth } from '@/components/AuthProvider'
import { Kana } from '@/components/studylab/kana/Kana'
import ComingBack from '@/components/recall/ComingBack'
import ReviewCard from '@/components/recall/ReviewCard'
import { flyCard, hopDuration, prefersReducedMotion, settlePile, type HopHandle } from '@/components/recall/hop'
import {
  filedCounts, reviewCount, reviewMachine, startReview, unsavedOffToday, wentSummary, type ReviewPhase,
} from '@/components/recall/review-machine'
import { fetchDueCards, fetchRecallSummary, submitReview, type ReviewSaved } from '@/lib/recall/client'
import { cardsWord, comingBackPiles, daysUntil, localDay, nextBackLine, pileKeyFor } from '@/lib/recall/hub-view'
import { kanaLine, type KanaLine } from '@/lib/recall/kana-line'
import { ratingPreview, type RatingPreview } from '@/lib/recall/rating-preview'
import { scheduleReview } from '@/lib/recall/sm2'
import type { RecallCardView, RecallForecast, RecallRatingValue } from '@/lib/recall/types'
import { familyFor, type FamilyName } from '@/lib/studylab/subjectFamily'
import type { KanaProps } from '@/lib/studylab/kana/poses'
import '@/components/practice/practice.css'
import './recall.css'

const EMPTY_FORECAST: RecallForecast = { today: 0, days: [], later: 0, kept: 0 }
/** Kana says where the card went, then this long after it lands, something about the next card. */
const SWITCH_MS = 1400
/** Leaving waits this long at most for the last ratings to save (a failed one is tried twice). */
const SAVE_WAIT_MS = 5000
/** A rating the server didn't take is tried once more after this long. */
const RETRY_MS = 1500
/** After "That one didn't save", this long before Kana goes back to the card on screen. */
const UNSAVED_MS = 2800

/** Kana's plain words when a rating didn't save, even after the retry. The card is still due. */
const UNSAVED_LINE: KanaLine = { kind: 'unsaved', text: "That one didn't save. It'll come back." }
/** When the due cards can't be loaded (as on the hub). */
const ERROR_LINE: KanaLine = { kind: 'error', text: 'I couldn\u2019t get your cards just now. Let\u2019s try again.' }

/* ---------- Kana ---------- */
const TALK: Partial<KanaProps> = { pose: 'open', look: { x: -0.6, y: 0.45 } }
const READ: Partial<KanaProps> = { pose: 'open', look: { x: 0.55, y: 0.85 } }
/* Upright, so the pointing wing stops at the bubble's edge instead of crossing its first word. */
const POINT: Partial<KanaProps> = { pose: 'point', tilt: 0 }
const HAPPY: Partial<KanaProps> = { pose: 'happy', blush: true, wingT: 0.8, wingL: 0.8 }
const CONCERNED: Partial<KanaProps> = { pose: 'concerned' }
const LANDED_KINDS = ['landed', 'landed-b', 'tomorrow', 'tomorrow-b', 'today']
const HAPPY_KINDS = ['kept-now', 'done', 'done-kept']
const TALK_KINDS = ['honest', 'again', 'last', 'answer', 'answer-plain', 'forgot', 'forgot-end', 'hub', 'hub-plain', 'clear']

/** Her look for each kind of line: reading the card with you, talking to you, pointing at the pile, or pleased. */
function poseFor(kind: string): Partial<KanaProps> {
  if (kind === 'unsaved' || kind === 'error') return CONCERNED
  if (HAPPY_KINDS.includes(kind)) return HAPPY
  if (LANDED_KINDS.includes(kind)) return POINT
  if (TALK_KINDS.includes(kind)) return TALK
  return READ
}

const WHERE = /(\d+ cards?|later today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|(?:\d+|a) (?:days?|weeks?|months?)|\d+)/i

/** Where the card went, in bold ("Back on <b>Friday</b>."); and the count in a done line, as in the mockup. */
function withStrong(line: KanaLine): ReactNode {
  const re = HAPPY_KINDS.includes(line.kind) ? /\d+(?: cards?)?/ : LANDED_KINDS.includes(line.kind) ? WHERE : null
  const m = re?.exec(line.text)
  if (!m) return line.text
  return <>{line.text.slice(0, m.index)}<b>{m[0]}</b>{line.text.slice(m.index + m[0].length)}</>
}

/* ---------- small helpers ---------- */
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** A pile's name on the done screen: Tomorrow, Friday, Later, Kept for good. */
function placeName(key: string, now: Date): string {
  if (key === 'today') return 'Later today'
  if (key === 'later') return 'Later'
  if (key === 'kept') return 'Kept for good'
  const d = localDay(key)
  if (!d) return key
  return daysUntil(d, now) === 1 ? 'Tomorrow' : DAY_NAMES[d.getDay()]
}

/** "In 3 days, Fri" said in full: "comes back in 3 days, on Friday". */
function spokenWhen(p: RatingPreview, now: Date): string {
  const days = daysUntil(p.day, now)
  if (days <= 0) return 'comes back later today'
  if (days === 1) return 'comes back tomorrow'
  if (days < 7) return `comes back in ${days} days, on ${DAY_NAMES[p.day.getDay()]}`
  return `comes back ${p.when.replace(/^In ~/, 'in about ').replace(/^In /, 'in ')}`
}

/** The hop's little arc on each button: higher for a longer wait (the mockup's RC_HOP). */
const HOP_PATH: Record<RecallRatingValue, [string, number, number]> = {
  1: ['M6 18 Q9.5 10 13 18', 6, 11],
  2: ['M5 18 Q11.5 4 18 18', 5, 16],
  3: ['M4 18 Q14 -2 24 18', 4, 22],
  4: ['M3 18 Q16.5 -10 30 18', 3, 28],
}
function HopIcon({ rating }: { rating: RecallRatingValue }) {
  const [d, cx, rx] = HOP_PATH[rating]
  return (
    <svg className="rv-hop" viewBox="0 0 34 22" aria-hidden="true" focusable="false">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray="1.5 3.2" />
      <circle cx={cx} cy="18" r="2.2" fill="currentColor" />
      <rect x={rx} y="16" width="6" height="4" rx="1" fill="currentColor" />
    </svg>
  )
}

/** Due cards in order, each once (the same card can't be reviewed twice in one go). */
function uniqueCards(all: readonly RecallCardView[]): RecallCardView[] {
  const seen = new Set<string>()
  const out: RecallCardView[] = []
  for (const c of all) {
    if (!c?.id || seen.has(c.id)) continue
    seen.add(c.id)
    out.push(c)
  }
  return out
}

/* ---------- the page ---------- */

/**
 * Recall's review: one card at a time. Show answer, then one of four buttons, each saying when the card comes back;
 * the card hops into that day's pile in Coming back, and Kana says where it went. I forgot puts it back on Today.
 * `limit` (from ?limit=20, the hub's "Or just 20 now") makes a shorter session; the rest stay due.
 * Built from the approved mockup (.superpowers/recall-v4, #recall/review).
 */
export default function RecallReview({ limit = null }: { limit?: number | null }) {
  const { user } = useAuth()
  const [loaded, setLoaded] = useState<{ cards: RecallCardView[]; rest: RecallCardView[] } | null>(null)
  const [forecast, setForecast] = useState<RecallForecast | null>(null)
  const [forecastFailed, setForecastFailed] = useState(false)
  /** The due cards couldn't be loaded (a server error, not local mode): say so, with Try again. */
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [retrying, setRetrying] = useState(false)

  useEffect(() => {
    if (!user?.id) return
    let live = true
    fetchDueCards(user.id).then(
      (all) => {
        if (!live) return
        const cards = uniqueCards(all)
        const n = limit ? Math.min(limit, cards.length) : cards.length
        setLoaded({ cards: cards.slice(0, n), rest: cards.slice(n) })
        setFailed(false)
        setRetrying(false)
      },
      () => {
        if (!live) return
        setFailed(true)
        setRetrying(false)
      },
    )
    fetchRecallSummary(user.id).then(
      (s) => { if (live) { setForecast(s.forecast ?? EMPTY_FORECAST); setForecastFailed(false) } },
      () => { if (live) setForecastFailed(true) },
    )
    return () => { live = false }
  }, [user?.id, limit, attempt])

  if (failed && !loaded) {
    return (
      <CouldNotLoad
        forecast={forecast}
        forecastFailed={forecastFailed}
        retrying={retrying}
        onRetry={() => { setRetrying(true); setAttempt((n) => n + 1) }}
      />
    )
  }
  if (!user?.id || !loaded) return <ReviewLoading />
  if (!loaded.cards.length) return <NothingDue forecast={forecast} forecastFailed={forecastFailed} />
  return <ReviewSession userId={user.id} cards={loaded.cards} rest={loaded.rest} forecast={forecast} forecastFailed={forecastFailed} />
}

/** The page's frame: Kana, the count and Stop on top; the card; the one box for the buttons; Coming back. */
function Frame({ kana, count, stop, stage, act, strip, actRef }: {
  kana: ReactNode
  count: ReactNode
  stop: ReactNode
  stage: ReactNode
  act: ReactNode
  strip: ReactNode
  actRef?: Ref<HTMLDivElement>
}) {
  return (
    <div className="rc rv">
      <h1 className="sr-only">Recall review</h1>
      <div className="rv-top">
        {kana}
        <div className="rv-count">{count}</div>
        <div className="rv-stopc">{stop}</div>
      </div>
      <div className="rv-stage">{stage}</div>
      <div className="rv-act" ref={actRef}>{act}</div>
      {strip}
    </div>
  )
}

function KanaSays({ line, ready = true }: { line: KanaLine | null; ready?: boolean }) {
  return (
    <div className="rc-head">
      <span className="rc-perch" aria-hidden="true">
        <Kana size={88} {...(line ? poseFor(line.kind) : READ)} />
      </span>
      <p className="rc-bub" aria-live="polite" data-on={ready && line ? 'true' : 'false'}>
        {line && <span key={`${line.kind}:${line.text}`} className="rv-say">{withStrong(line)}</span>}
      </p>
    </div>
  )
}

function Count({ at, total, progress }: { at: number; total: number; progress: number }) {
  return (
    <>
      <b>{at} <span>of {total}</span></b>
      <span className="rv-bar" aria-hidden="true"><i style={{ transform: `scaleX(${Math.max(0, Math.min(1, progress)).toFixed(3)})` }} /></span>
    </>
  )
}

function ReviewLoading() {
  return (
    <Frame
      kana={<KanaSays line={null} ready={false} />}
      count={<><p className="sr-only" role="status">Loading your cards</p><span className="rc-sk" style={{ width: 64, height: 18 }} aria-hidden="true" /><span className="rv-bar" aria-hidden="true" /></>}
      stop={null}
      stage={<div className="rv-wrap"><div className="rv-card rv-card-sk" aria-hidden="true"><span className="rc-sk" style={{ width: '40%', height: 42 }} /><span className="rc-sk" style={{ width: '70%', height: 28, alignSelf: 'center' }} /><span /></div></div>}
      act={<span className="rc-sk" style={{ width: '100%', height: '100%', borderRadius: 999 }} aria-hidden="true" />}
      strip={<div className="rv-strip"><ComingBack forecast={EMPTY_FORECAST} loading /></div>}
    />
  )
}

function useLeave() {
  const router = useRouter()
  const [leaving, setLeaving] = useState(false)
  const leave = async (before?: () => Promise<unknown>) => {
    if (leaving) return
    setLeaving(true)
    if (before) await Promise.race([before(), new Promise((r) => setTimeout(r, SAVE_WAIT_MS))])
    router.push('/recall')
  }
  return { leaving, leave }
}

/** The due cards couldn't be loaded: the hub's error pattern, with Try again in the button's place. */
function CouldNotLoad({ forecast, forecastFailed, retrying, onRetry }: {
  forecast: RecallForecast | null
  forecastFailed: boolean
  retrying: boolean
  onRetry: () => void
}) {
  const { leave } = useLeave()
  return (
    <Frame
      kana={<KanaSays line={ERROR_LINE} />}
      count={null}
      stop={<button type="button" className="rv-stop" onClick={() => leave()}><X aria-hidden="true" />Close</button>}
      stage={
        <div className="rv-wrap">
          <section className="rv-done" aria-labelledby="rv-dh">
            <p className="rc-rk">Recall</p>
            <h2 id="rv-dh">Couldn&rsquo;t load your cards</h2>
            <p className="rv-dm">Your cards are safe. Check your connection, then try again.</p>
          </section>
        </div>
      }
      act={
        <button type="button" className="rc-cta" onClick={onRetry} disabled={retrying} aria-disabled={retrying || undefined}>
          {retrying ? 'Trying again\u2026' : 'Try again'}<RotateCw aria-hidden="true" />
        </button>
      }
      strip={<div className="rv-strip"><ComingBack forecast={forecast ?? EMPTY_FORECAST} loading={!forecast && !forecastFailed} blank={!forecast && forecastFailed} /></div>}
    />
  )
}

/** Opened with nothing due: say so, and go back. */
function NothingDue({ forecast, forecastFailed }: { forecast: RecallForecast | null; forecastFailed: boolean }) {
  const { leave } = useLeave()
  const line = kanaLine({ moment: 'hub', due: 0, keptTotal: 0, first: false, now: new Date() })
  return (
    <Frame
      kana={<KanaSays line={line} />}
      count={null}
      stop={<button type="button" className="rv-stop" onClick={() => leave()}><X aria-hidden="true" />Close</button>}
      stage={
        <div className="rv-wrap">
          <section className="rv-done rv-enter" aria-labelledby="rv-dh">
            <p className="rc-rk">Today</p>
            <h2 id="rv-dh">Nothing due</h2>
            <p className="rv-dm">{nextBackLine(forecast)}</p>
          </section>
        </div>
      }
      act={<button type="button" className="rc-cta" onClick={() => leave()}>Back to Recall</button>}
      strip={<div className="rv-strip"><ComingBack forecast={forecast ?? EMPTY_FORECAST} loading={!forecast && !forecastFailed} blank={!forecast && forecastFailed} /></div>}
    />
  )
}

/* ---------- the session ---------- */

function ReviewSession({ userId, cards: initial, rest, forecast, forecastFailed }: {
  userId: string
  cards: RecallCardView[]
  /** Due cards beyond ?limit: still due, still on Today. */
  rest: RecallCardView[]
  forecast: RecallForecast | null
  forecastFailed: boolean
}) {
  const { leaving, leave } = useLeave()
  const [cards, setCards] = useState<Record<string, RecallCardView>>(() => Object.fromEntries(initial.map((c) => [c.id, c])))
  const [s, dispatch] = useReducer(reviewMachine, initial, (list) => startReview(list.map((c) => c.id)))

  // One clock per card on screen: its four buttons, where it lands and Kana's lines all read the same `now`.
  const [clock, setClock] = useState(() => ({ turn: 0, now: new Date() }))
  if (clock.turn !== s.rated) setClock({ turn: s.rated, now: new Date() })
  const now = clock.now

  const base = forecast ?? EMPTY_FORECAST
  const added = useMemo(() => filedCounts(s), [s])
  const keptNow = (added.kept ?? 0)
  const keptBase = Math.max(0, Number(base.kept) || 0)
  const families = useMemo<FamilyName[]>(() => [...new Set(initial.map((c) => familyFor(c.subject).name))], [initial])

  const over = s.phase === 'done' ? !s.stopped : s.phase === 'hopping' && s.queue.length === 0
  const current = !over && s.queue.length ? cards[s.queue[0]] ?? null : null
  const previews = useMemo(() => (current ? ratingPreview(current, now) : []), [current, now])
  const { at, total } = reviewCount(s)

  /* ---------- Kana: one line, never the same kind twice in a row ---------- */
  const questionLine = (q: readonly string[], map: Record<string, RecallCardView>, again: readonly string[], lastKind: string | undefined, first: boolean, at: Date): KanaLine => {
    const card = map[q[0]]
    const ch = card?.chapter?.trim().toLowerCase()
    const later = [...q.slice(1).map((id) => map[id]), ...rest]
    return kanaLine({
      moment: 'question', card, first, lastKind, now: at,
      again: again.includes(q[0]),
      // "Last card, then you're done for today" only when nothing else is due today.
      remaining: q.length - 1 + rest.length,
      chapterLeft: ch ? later.filter((c) => c?.chapter?.trim().toLowerCase() === ch).length : undefined,
      due: q.length + rest.length,
      keptTotal: keptBase,
    })
  }
  const [line, setLine] = useState<KanaLine>(() => questionLine(s.queue, cards, [], undefined, true, now))
  const switchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  /** A line is waiting to replace the one up now (where the last card went, or "didn't save"). */
  const switchPending = useRef(false)
  /** The question's text, which Show answer points at, so a screen reader reads the new question after a rating. */
  const frontId = useId()

  /* ---------- refs the document listeners and timers read ---------- */
  const phaseRef = useRef<ReviewPhase>(s.phase)
  const latest = useRef({ s, cards, now, line, keptNow })
  useEffect(() => {
    phaseRef.current = s.phase
    latest.current = { s, cards, now, line, keptNow }
  })
  const hop = useRef<HopHandle | null>(null)
  const cardRef = useRef<HTMLElement | null>(null)
  const answerRef = useRef<HTMLDivElement | null>(null)
  const actRef = useRef<HTMLDivElement | null>(null)
  const stripRef = useRef<HTMLDivElement | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const refocus = useRef<'answer' | 'act' | null>(null)
  const [enterDelay, setEnterDelay] = useState(0)
  const [settle, setSettle] = useState<{ key: string; n: number } | null>(null)

  /* ---------- saving: in order (a forgotten card is saved twice), and waited for before leaving. A rating the
     server didn't take is tried once more; if that fails too it isn't counted as filed, and Kana says so. ---------- */
  const saving = useRef<Promise<unknown>>(Promise.resolve())
  const alive = useRef(true)
  const save = (card: RecallCardView, rating: RecallRatingValue, index: number) => {
    const once = () => submitReview(userId, card, rating).catch((): ReviewSaved => 'failed')
    saving.current = saving.current.then(async () => {
      let saved = await once()
      if (saved === 'failed') {
        await new Promise((ok) => setTimeout(ok, RETRY_MS))
        saved = await once()
      }
      if (saved === 'failed' && alive.current) didNotSave(index)
    })
  }

  /** After the retry failed: off the strip's "+1", back on Today, and Kana says it plainly. Then back to the card. */
  const didNotSave = (index: number) => {
    dispatch({ type: 'UNSAVED', index })
    clearTimeout(switchTimer.current)
    switchPending.current = true
    setLine(UNSAVED_LINE)
    switchTimer.current = setTimeout(() => {
      switchPending.current = false
      const L = latest.current
      if (L.s.phase === 'question' && L.s.queue.length) setLine(questionLine(L.s.queue, L.cards, L.s.again, UNSAVED_LINE.kind, false, L.now))
      else if (L.s.phase === 'done' && !L.s.stopped) setLine(doneLine(UNSAVED_LINE.kind))
    }, UNSAVED_MS)
  }

  const doneLine = (lastKind: string | undefined): KanaLine => {
    const L = latest.current
    const counts = filedCounts(L.s)
    // Tomorrow's whole pile, this session's cards included, as the strip counts it.
    const tomorrow = comingBackPiles(base, L.now, counts)[1]?.count ?? 0
    const k = counts.kept ?? 0
    return kanaLine({ moment: 'done', keptNow: k, keptTotal: keptBase + k, tomorrow, due: 0, first: false, lastKind, now: L.now })
  }

  /** After the hop: a moment to read where it went, then the next card's line (or Done). */
  const switchLater = (turn: number) => {
    clearTimeout(switchTimer.current)
    switchPending.current = true
    switchTimer.current = setTimeout(() => {
      switchPending.current = false
      const L = latest.current
      if (L.s.rated !== turn) return
      if (L.s.phase === 'question') setLine(questionLine(L.s.queue, L.cards, L.s.again, L.line.kind, false, L.now))
      else if (L.s.phase === 'done' && !L.s.stopped) setLine(doneLine(L.line.kind))
    }, SWITCH_MS)
  }

  const show = () => {
    if (phaseRef.current !== 'question' || !current) return
    phaseRef.current = 'answer'
    clearTimeout(switchTimer.current)
    const pending = switchPending.current
    switchPending.current = false
    refocus.current = actRef.current?.contains(document.activeElement) ? 'answer' : null
    dispatch({ type: 'SHOW' })
    // As the mockup: her line changes on the reveal of the first card only. Later cards keep their own line, and
    // if she was still saying where the last card went, she gets to this one's now.
    if (s.rated === 0) setLine(kanaLine({ moment: 'answer', due: total, keptTotal: keptBase + keptNow, first: false, lastKind: line.kind, now }))
    else if (pending) setLine(questionLine(s.queue, cards, s.again, line.kind, false, now))
  }

  const rate = (rating: RecallRatingValue) => {
    if (phaseRef.current !== 'answer' || !current) return
    const p = previews.find((x) => x.rating === rating)
    if (!p) return
    phaseRef.current = 'hopping'
    clearTimeout(switchTimer.current)
    const next = scheduleReview(current, rating, now)
    const key = rating === 1 ? 'today' : pileKeyFor(next.due_at, next.interval_days, now)
    const days = daysUntil(p.day, now)
    const reduced = prefersReducedMotion()
    const turn = s.rated + 1
    // Focus in the buttons, or in the card (the answer, after Show answer), moves to the box's new button: the card
    // is about to be replaced, and focus must not fall to the page.
    const focused = document.activeElement
    refocus.current = actRef.current?.contains(focused) || cardRef.current?.contains(focused) ? 'act' : null

    save(current, rating, s.rated)
    if (rating === 1) {
      // Its second go shows the buttons for a card just forgotten.
      setCards((m) => ({ ...m, [current.id]: { ...current, ...next, last_rating: 1, lastRating: 1, last_reviewed_at: now.toISOString(), timesSeen: Math.max(1, current.timesSeen) } }))
    }
    const kept = key === 'kept'
    setLine(kanaLine({
      moment: 'rated', card: current, rating, landed: kept ? 'kept' : p.when, landedDays: days, landedDay: p.day,
      keptTotal: keptBase + keptNow + (kept ? 1 : 0), due: total, first: false, lastKind: line.kind, now,
    }))
    setEnterDelay(reduced ? 0 : Math.round(hopDuration(days) * 0.58))

    const onLand = () => {
      hop.current = null
      dispatch({ type: 'LANDED' })
      setSettle({ key, n: turn })
      switchLater(turn)
    }
    const cardEl = cardRef.current
    const pile = stripRef.current?.querySelector<HTMLElement>(`li[data-day="${key}"] .rc-pile`) ?? null
    dispatch({ type: 'RATE', rating, key })
    if (!cardEl) { onLand(); return }
    hop.current = flyCard({ card: cardEl, pile, days, reduced, onLand })
  }

  /** Any press or key while a card is in the air lands it at once (and the next card with it). */
  const skip = () => {
    hop.current?.finish()
    stageRef.current?.getAnimations({ subtree: true }).forEach((a) => a.finish())
  }

  const actions = useRef({ show, rate, skip })
  useEffect(() => { actions.current = { show, rate, skip } })

  // Document listeners, for the whole session. A press during the hop only lands it: the click that follows is
  // swallowed, so a fast double press can't reveal or rate the next card. Stop still works mid-hop.
  useEffect(() => {
    let swallowUntil = 0
    const onDown = (e: PointerEvent) => {
      if (!hop.current) return
      const onStop = (e.target as Element | null)?.closest?.('.rv-stop')
      if (!onStop) swallowUntil = performance.now() + 800
      actions.current.skip()
    }
    const onClick = (e: MouseEvent) => {
      if (performance.now() > swallowUntil) return
      swallowUntil = 0
      e.preventDefault()
      e.stopPropagation()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t?.closest?.('input, textarea, select, [contenteditable="true"]') || document.querySelector('[aria-modal="true"]')) return
      if (hop.current) {
        if ([' ', 'Enter', '1', '2', '3', '4'].includes(e.key)) e.preventDefault()
        actions.current.skip()
        return
      }
      const phase = phaseRef.current
      if (phase === 'question' && (e.key === ' ' || e.key === 'Enter')) {
        // A focused button or link acts for itself (Show answer, Stop, Enlarge).
        if (t?.closest?.('button, a, [role="button"]')) return
        e.preventDefault()
        actions.current.show()
      } else if (phase === 'answer' && /^[1-4]$/.test(e.key) && !e.repeat) {
        e.preventDefault()
        actions.current.rate(Number(e.key) as RecallRatingValue)
      }
    }
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('click', onClick, true)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('click', onClick, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [])

  // Leaving the page mid-hop: the copy goes with it. Kana's timer too.
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      hop.current?.cancel()
      clearTimeout(switchTimer.current)
    }
  }, [])

  // Focus follows the keyboard: Show answer -> the answer; a rating -> the box's new button.
  useEffect(() => {
    const r = refocus.current
    if (!r) return
    refocus.current = null
    if (r === 'answer') answerRef.current?.focus({ preventScroll: true })
    else actRef.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true })
  }, [s.phase, s.rated])

  // The landing: the pile's top card drops in and its count ticks up.
  useEffect(() => {
    if (!settle) return
    const li = stripRef.current?.querySelector(`li[data-day="${settle.key}"]`) ?? null
    settlePile(li, prefersReducedMotion())
  }, [settle])

  const stop = () => {
    if (leaving) return
    hop.current?.cancel()
    hop.current = null
    clearTimeout(switchTimer.current)
    phaseRef.current = 'done'
    dispatch({ type: 'STOP' })
    leave(() => saving.current)
  }

  /* ---------- what's on screen ---------- */
  // A forgotten card in the air lands on Today: count it once it has, unless it is also the card now on screen
  // (I forgot on the only card left), which is already left out.
  const inAirToday = s.phase === 'hopping' && s.flying?.key === 'today' && s.flying.id !== s.queue[0] ? 1 : 0
  const onScreen = current ? 1 : 0
  // Today, during a review: the cards still in your hand (not the one on screen), the rest of today's, the ones whose
  // rating didn't save (still due), and later today.
  const stripForecast: RecallForecast = { ...base, today: Math.max(0, s.queue.length - onScreen - inAirToday + rest.length + unsavedOffToday(s)) }
  const left = current ? s.queue.length - 1 : 0
  const revealed = s.phase === 'answer'
  const stopped = s.phase === 'done' && s.stopped

  const went = over ? wentSummary(s) : null
  const stage = (
    <div className="rv-wrap" ref={stageRef}>
      {left > 1 && <span className="rv-under rv-u2" aria-hidden="true" />}
      {left > 0 && <span className="rv-under" aria-hidden="true" />}
      {over && went ? (
        <DoneSummary went={went} rest={rest.length} now={now} enterDelay={s.rated > 0 ? enterDelay : null} />
      ) : current ? (
        <ReviewCard
          key={`${current.id}:${s.rated}`}
          card={current}
          label={`Card ${at} of ${total}`}
          revealed={revealed}
          again={s.again.includes(current.id)}
          now={now}
          enterDelay={s.rated > 0 ? enterDelay : 0}
          cardRef={cardRef}
          answerRef={answerRef}
          frontId={frontId}
        />
      ) : null}
    </div>
  )

  const act = over ? (
    <button type="button" className="rc-cta" onClick={() => leave(() => saving.current)} disabled={leaving}>Back to Recall</button>
  ) : revealed ? (
    <div className="rv-rate" role="group" aria-label="How did you do? Your pick sets the day it comes back.">
      {previews.map((p) => {
        const [long, short] = [p.when, p.when.split(' \u00b7 ')[0]]
        return (
          <button key={p.rating} type="button" className="rv-rb" onClick={() => rate(p.rating)} aria-label={`${p.label}: ${spokenWhen(p, now)}`} aria-keyshortcuts={String(p.rating)}>
            <HopIcon rating={p.rating} />
            <span className="rv-rw">
              <b>{p.label}</b>
              <small><span className="rv-wl">{long}</span><span className="rv-ws">{short}</span></small>
            </span>
            <span className="rv-k" aria-hidden="true">{p.rating}</span>
          </button>
        )
      })}
    </div>
  ) : (
    <button type="button" className="rc-cta" onClick={show} disabled={stopped || leaving} aria-keyshortcuts="Space" aria-describedby={current ? frontId : undefined}>Show answer</button>
  )

  return (
    <Frame
      kana={<KanaSays line={line} />}
      count={<Count at={at} total={total} progress={total ? s.rated / total : 1} />}
      stop={
        <button type="button" className="rv-stop" onClick={over ? () => leave(() => saving.current) : stop} disabled={leaving} aria-busy={leaving || undefined}>
          <X aria-hidden="true" />{over ? 'Close' : 'Stop'}
        </button>
      }
      stage={<div className="rv-stage-in" inert={stopped || leaving || undefined}>{stage}</div>}
      act={act}
      actRef={actRef}
      strip={
        <div className="rv-strip" ref={stripRef}>
          <ComingBack
            forecast={stripForecast}
            families={families}
            added={added}
            highlight={s.phase === 'hopping' ? s.flying?.key : undefined}
            loading={!forecast && !forecastFailed}
            blank={!forecast && forecastFailed}
          />
        </div>
      }
    />
  )
}

/** The end: how many cards, and where they went, a chip per pile. */
function DoneSummary({ went, rest, now, enterDelay }: { went: ReturnType<typeof wentSummary>; rest: number; now: Date; enterDelay: number | null }) {
  const round = rest > 0
  return (
    <section
      className={`rv-done${enterDelay !== null ? ' rv-enter' : ''}`}
      style={enterDelay ? ({ '--rv-delay': `${enterDelay}ms` } as CSSProperties) : undefined}
      aria-labelledby="rv-dh"
    >
      <p className="rc-rk">{round ? 'Round done' : 'Done for today'}</p>
      <h2 id="rv-dh">{went.unsaved ? `${cardsWord(went.cards)} filed` : went.cards === 1 ? '1 card, filed' : `${went.cards} cards, all filed`}</h2>
      <p className="rv-dm">
        Each one comes back just before you&rsquo;d forget it.{round ? ` ${rest} more ${rest === 1 ? 'is' : 'are'} still due today.` : ''}
      </p>
      {went.piles.length > 0 && (
        <ul className="rv-went">
          {went.piles.map((p) => (
            <li key={p.key}>
              <span className="rv-mini" aria-hidden="true" />
              <span><b>{placeName(p.key, now)}</b><small>{cardsWord(p.count)}</small></span>
            </li>
          ))}
        </ul>
      )}
      {went.unsaved > 0 && (
        <p className="rv-dn rv-unsaved">
          {went.unsaved === 1
            ? 'One card didn\u2019t save. It\u2019s still due, so it\u2019ll come back.'
            : `${went.unsaved} cards didn\u2019t save. They\u2019re still due, so they\u2019ll come back.`}
        </p>
      )}
      {went.again > 0 && (
        <p className="rv-dn">
          {went.again === 1 ? 'The one you forgot came round again.' : `The ${went.again} you forgot came round again.`}
        </p>
      )}
    </section>
  )
}

