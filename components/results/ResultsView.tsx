'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Kana } from '@/components/studylab/kana/Kana'
import GapTile from '@/components/tiles/GapTile'
import { Modal } from '@/components/ui/Modal'
import { LatexText as L } from '@/lib/latex-text'
import { splitQuestionRefs } from '@/lib/feedback-question-refs'
import QuestionCard, { CROSS, TICK } from './QuestionCard'
import { GRADE_BOUNDARIES, hasFeedbackCards, kanaLine, type FeedbackCards, type ResultsModel } from './model'
import { openPrintableReport } from './print-report'
import './results.css'

/** Red pen loop round the grade or a gap (deliberately not a perfect circle). */
const LOOP = 'M14 52 C10 24 40 6 70 8 C104 10 128 32 122 62 C116 94 82 112 52 106 C22 100 6 76 12 50 C14 40 22 30 34 24'
const TOTAL_RING = 'M20 12 C46 2 92 4 104 26 C112 44 86 60 52 60 C20 60 4 46 6 30 C8 18 22 10 40 7'
const TURN = 'M20 12a8 8 0 1 1-2.4-5.7 M20 4v4h-4'

export interface ResultsViewProps {
  model: ResultsModel
  /** A teacher reviewing a student's paper: no gap-map or retake buttons, and Kana speaks about "them". */
  audience?: 'student' | 'teacher'
  /** Inside the app's frame (side navigation and top bar): tighter edges, no own background. */
  framed?: boolean
  onBack: () => void
  backLabel?: string
  /** Sit the same paper again. Without it the button's place is kept but empty. */
  onRetake?: () => void
  retaking?: boolean
  /** Defaults to the printable copy built from the model. */
  onSavePdf?: () => void
  /** Shows "Report a problem" on each question. */
  report?: { userId?: string | null } | null
  /** Above the paper: a retake improvement line, an unsaved warning. */
  notices?: ReactNode
  /** Under the comment cards: e.g. a Checkpoint strand report. */
  extra?: ReactNode
  /**
   * Resolves once it is safe to leave (the attempt is saved). Every way out of
   * the page (Gap Maps, Back/Done, Sit this paper again) waits on it and says
   * "Saving your result…" meanwhile; without it, leaving straight after
   * submitting dropped the result before it was ever saved.
   */
  beforeLeave?: () => Promise<void>
}

function prefersReduced(): boolean {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
    document.documentElement.getAttribute('data-a11y-motion') === 'reduced'
  )
}

/** "[Q3]" and "question 4" in a comment, set in bold; the marks grid is the only way to jump. */
function CommentText({ text, count }: { text: string; count: number }) {
  const cleaned = text.replace(/\[(Q\d+)\]/g, '$1').replace(/\*([^*]+)\*/g, '$1')
  const parts = splitQuestionRefs(cleaned, Math.max(1, count))
  return (
    <>
      {parts.map((seg, i) =>
        seg.type === 'ref' ? (
          <em key={i}>{seg.value}</em>
        ) : (
          <L key={i}>{seg.value}</L>
        ),
      )}
    </>
  )
}

function GoArrow() {
  return (
    <svg className="rs-i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}

function StarSticker() {
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <defs>
        <linearGradient id="rsStarG" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#FFE38A" />
          <stop offset=".5" stopColor="#F6C443" />
          <stop offset="1" stopColor="#D99A1E" />
        </linearGradient>
      </defs>
      <circle cx="62" cy="64" r="52" fill="rgba(70,44,16,.16)" />
      <circle cx="60" cy="60" r="54" fill="#fff" />
      <circle cx="60" cy="60" r="47" fill="url(#rsStarG)" />
      <path d="M60 24 L69.4 47 L94 48.6 L75 64.4 L81 88.4 L60 75 L39 88.4 L45 64.4 L26 48.6 L50.6 47 Z" fill="#FFF7DA" stroke="#FFF7DA" strokeWidth="4" strokeLinejoin="round" />
      <path d="M60 31 L67 48 L85 49.5 L71 61 L75.5 79 L60 69 L44.5 79 L49 61 L35 49.5 L53 48 Z" fill="#F2B21F" />
      <path d="M30 40 A36 36 0 0 1 58 18" stroke="#fff" strokeOpacity=".55" strokeWidth="6" strokeLinecap="round" fill="none" />
    </svg>
  )
}

// ── The cover ────────────────────────────────────────────────────────────────

function Cover({ model }: { model: ResultsModel }) {
  const top = !!model.grade && model.grade.startsWith('A')
  return (
    <article className="rs-cover rs-paper" aria-label="Your marked paper">
      {top && (
        <div className="rs-stick">
          <StarSticker />
          <span>Excellent</span>
        </div>
      )}
      <h2 className="rs-cv-name">{model.title}</h2>
      <div className={`rs-gradeblk${top ? ' rs-has-star' : ''}`}>
        <div className={`rs-gl${(model.grade ?? '').length > 1 ? ' rs-long' : ''}`} aria-label={model.grade ? `Grade ${model.grade}` : 'Being marked'}>
          {model.grade ? <b>{model.grade}</b> : <span className="rs-marking"><span className="rs-spin" aria-hidden="true" /></span>}
          <svg viewBox="0 0 136 116" aria-hidden="true">
            <path d={LOOP} />
          </svg>
        </div>
        <div className="rs-gn">
          {model.pending ? (
            <>
              <div className="rs-gw" role="status">Marking your written answers…</div>
              <div className="rs-gs">
                <b>{model.earnedMarks}</b> of {model.totalMarks} marks so far
              </div>
            </>
          ) : (
            <>
              {model.gradeWord && <div className="rs-gw">{model.gradeWord}</div>}
              <div className="rs-gs">
                <b>{model.earnedMarks}</b> of {model.totalMarks} mark{model.totalMarks === 1 ? '' : 's'}
              </div>
              {model.percent !== null && <div className="rs-gp">{model.percent}%</div>}
            </>
          )}
        </div>
      </div>
    </article>
  )
}

// ── Your marks ───────────────────────────────────────────────────────────────

function MarksGrid({ model, at, onJump }: { model: ResultsModel; at: number | null; onJump: (index: number) => void }) {
  const gridRef = useRef<HTMLDivElement>(null)

  // Keep the question in view showing in the grid, which scrolls on a long paper.
  useEffect(() => {
    const g = gridRef.current
    if (!g || at === null) return
    const cell = g.querySelector<HTMLElement>(`[data-cell="${at}"]`)
    if (!cell) return
    if (g.scrollHeight > g.clientHeight + 1) {
      const t = cell.offsetTop - g.offsetTop
      if (t < g.scrollTop + 8 || t + cell.offsetHeight > g.scrollTop + g.clientHeight - 8) g.scrollTop = t - g.clientHeight / 2 + cell.offsetHeight / 2
    }
    if (g.scrollWidth > g.clientWidth + 1) {
      const l = cell.offsetLeft - g.offsetLeft
      if (l < g.scrollLeft + 8 || l + cell.offsetWidth > g.scrollLeft + g.clientWidth - 8) g.scrollLeft = l - g.clientWidth / 2 + cell.offsetWidth / 2
    }
  }, [at])

  return (
    <>
      <h2>Your marks</h2>
      <div className="rs-row">
        <div className="rs-eg" ref={gridRef}>
          {model.questions.map((r) => {
            const cls = r.status === 'right' ? 'rs-ok' : r.status === 'part' ? 'rs-part' : r.status === 'pending' ? 'rs-wait' : 'rs-no'
            const marks = `${r.earned} of ${r.marks} mark${r.marks === 1 ? '' : 's'}`
            return (
              <button
                key={r.index}
                type="button"
                data-cell={r.index}
                className={`rs-ec ${cls}${at === r.index ? ' rs-at' : ''}`}
                aria-current={at === r.index ? 'true' : undefined}
                aria-label={`Go to question ${r.label}: ${r.status === 'pending' ? 'being marked' : marks}`}
                title={`Question ${r.label}: ${r.status === 'pending' ? 'being marked' : marks}`}
                onClick={() => onJump(r.index)}
              >
                <span className="rs-n">{r.label}</span>
                <span className="rs-m">
                  {r.status === 'pending' ? (
                    <i>…</i>
                  ) : r.marks === 1 ? (
                    <svg viewBox="0 0 34 30" aria-hidden="true">
                      <path d={r.earned ? TICK : CROSS} />
                    </svg>
                  ) : (
                    <>
                      <i>{r.earned}</i>
                      {r.status === 'right' && (
                        <svg className="rs-tiny" viewBox="0 0 34 30" aria-hidden="true">
                          <path d={TICK} />
                        </svg>
                      )}
                    </>
                  )}
                </span>
              </button>
            )
          })}
        </div>
        <div className="rs-tot">
          <b>Total</b>
          <span className="rs-ring" aria-label={`${model.earnedMarks} of ${model.totalMarks} marks`}>
            <svg viewBox="0 0 110 64" preserveAspectRatio="none" aria-hidden="true">
              <path d={TOTAL_RING} />
            </svg>
            {model.earnedMarks}/{model.totalMarks}
          </span>
        </div>
      </div>
      <div className="rs-key">
        <span>
          <i style={{ background: 'var(--rs-ok)' }} />
          Right
        </span>
        <span>
          <i style={{ background: 'var(--rs-part)' }} />
          Part marks
        </span>
        <span>
          <i style={{ background: 'var(--rs-red)' }} />
          Wrong
        </span>
        <span className="rs-tap">Tap a number to see it</span>
      </div>
    </>
  )
}

// ── The examiner's comment: three cards that turn over ───────────────────────

const CARD_ICON: Record<'well' | 'wrong' | 'improve', ReactNode> = {
  well: <path d="M5 12.5l4.5 4.5L19 7" />,
  wrong: <path d="M6 6l12 12M18 6L6 18" />,
  improve: <path d="M12 19V5M6 11l6-6 6 6" />,
}

function FlipCards({ model }: { model: ResultsModel }) {
  // One card open at a time: it opens across the row, the other two wait beneath it.
  const [open, setOpen] = useState<string | null>(null)
  const cards: FeedbackCards = model.feedback
  const count = model.questions.length
  const loading = model.feedbackLoading || (model.pending && !model.feedbackText)
  const head = (
    <div className="rs-cards-h">
      <h2>Examiner’s comment</h2>
      {!loading && model.hasResponses && hasFeedbackCards(cards) && <span>Tap a card to turn it over</span>}
    </div>
  )

  if (!model.hasResponses) {
    return (
      <section className="rs-cards" aria-label="Examiner’s comment">
        {head}
        <div className="rs-nofeed rs-paper">
          <p>This paper was submitted without answers, so there are no strengths to assess yet.</p>
        </div>
      </section>
    )
  }
  if (!loading && !hasFeedbackCards(cards)) {
    const text = [...cards.intro].filter(Boolean)
    return (
      <section className="rs-cards" aria-label="Examiner’s comment">
        {head}
        <div className="rs-nofeed rs-paper">
          {(text.length ? text : ['No feedback available.']).map((t, i) => (
            <p key={i}>
              <CommentText text={t} count={count} />
            </p>
          ))}
        </div>
      </section>
    )
  }

  const list: [keyof Omit<FeedbackCards, 'intro'>, string, string][] = [
    ['well', 'What went well', ''],
    ['wrong', 'What went wrong', 'rs-bad'],
    ['improve', 'What to improve', 'rs-tip'],
  ]
  return (
    <section className={`rs-cards${open && !loading ? ' rs-has-open' : ''}`} aria-label="Examiner’s comment">
      {head}
      {list.map(([key, label, cls]) => {
        const turned = open === key && !loading
        const items = key === 'well' && cards.intro.length ? [...cards.intro, ...cards.well] : cards[key]
        return (
          <button
            key={key}
            type="button"
            className={`rs-flip ${cls}`}
            aria-pressed={turned}
            aria-disabled={loading || undefined}
            aria-label={loading ? `${label}: Kana is still writing this` : `${label}: tap to ${turned ? 'turn back' : 'turn over'}`}
            onClick={() => {
              if (loading) return
              setOpen((o) => (o === key ? null : key))
            }}
          >
            <span className="rs-in">
              <span className="rs-fc rs-fr" aria-hidden={turned}>
                <span className="rs-ic">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    {CARD_ICON[key]}
                  </svg>
                </span>
                <b>{label}</b>
                <span className="rs-hint">
                  <span>{loading ? 'Kana is writing this…' : 'Tap to turn'}</span>
                  <span className="rs-turn">
                    {loading ? (
                      <span className="rs-spin" aria-hidden="true" />
                    ) : (
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d={TURN} />
                      </svg>
                    )}
                  </span>
                </span>
              </span>
              <span className="rs-fc rs-bk" aria-hidden={!turned}>
                <span className="rs-bk-h">{label}</span>
                {items.length ? (
                  items.map((t, i) => (
                    <span key={i} className="rs-pt">
                      <CommentText text={t} count={count} />
                    </span>
                  ))
                ) : (
                  <span className="rs-pt">Nothing to add here.</span>
                )}
                <span className="rs-hint">
                  <span>Turn back</span>
                  <span className="rs-turn">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d={TURN} />
                    </svg>
                  </span>
                </span>
              </span>
            </span>
          </button>
        )
      })}
    </section>
  )
}

// ── Kana over the shelf of gaps ──────────────────────────────────────────────

const SHELF_LIMIT = 12

function Shelf({ model, phase, audience }: { model: ResultsModel; phase: 'wait' | 'play' | 'done'; audience: 'student' | 'teacher' }) {
  const [showAll, setShowAll] = useState(false)
  const tiles = model.tiles
  // A paper across many topics: gaps first, then the rest behind a button.
  const ordered = useMemo(() => {
    if (tiles.length <= SHELF_LIMIT) return tiles
    const gaps = tiles.filter((t) => t.isGap)
    const rest = tiles.filter((t) => !t.isGap)
    return [...gaps, ...rest]
  }, [tiles])
  const shown = showAll ? ordered : ordered.slice(0, Math.max(SHELF_LIMIT, ordered.filter((t) => t.isGap).length))
  const hiddenCount = ordered.length - shown.length
  const tileStep = Math.min(180, 1400 / Math.max(1, shown.length))
  const settled = phase === 'done'
  const showTags = settled && !model.pending

  return (
    <div className={`rs-tray${showTags ? ' rs-done' : ''}`}>
      <div className="rs-plate">
        <h2>{audience === 'teacher' ? 'Gaps from this paper' : 'Your gaps from this paper'}</h2>
        <div className="rs-count">
          <b>{model.earnedMarks}</b> of {model.totalMarks} pieces set
        </div>
      </div>
      <div className="rs-tiles">
        {shown.map((t, i) => {
          const missing = t.marks - t.earned
          // Not a gap means the topic cleared the 70% rule, which Gap Maps also calls Solid; a missing mark or two
          // on a 90% topic is not "Shaky".
          const tag = t.isGap ? (missing === 1 ? '1 piece missing' : `${missing} pieces missing`) : 'Solid'
          const tagCls = t.isGap ? 'rs-t-gap' : 'rs-t-solid'
          return (
            <div
              key={t.label}
              className={`rs-tile${t.isGap ? ' rs-isgap' : ''}`}
              role="img"
              aria-label={`${t.label}: ${t.earned} of ${t.marks} mark${t.marks === 1 ? '' : 's'}${t.isGap ? ', a gap to fix' : ''}`}
            >
              <span className="rs-tw">
                <GapTile
                  topic={t.label}
                  set={t.set}
                  settle={phase === 'play' ? { delay: 450 + i * tileStep, step: 90 } : undefined}
                />
                <svg className="rs-loop" viewBox="0 0 136 116" aria-hidden="true">
                  <path d={LOOP} />
                </svg>
                {!model.pending && <em className={`rs-tag ${tagCls}`}>{tag}</em>}
              </span>
              <b>{t.label}</b>
              <small>
                {t.earned} of {t.marks} mark{t.marks === 1 ? '' : 's'} · {t.questions.map((q) => `Q${q}`).join(', ')}
              </small>
            </div>
          )
        })}
      </div>
      {hiddenCount > 0 && (
        <button type="button" className="rs-more" onClick={() => setShowAll(true)}>
          Show {hiddenCount} more topic{hiddenCount === 1 ? '' : 's'}
        </button>
      )}
    </div>
  )
}

function KanaBubble({ model, audience }: { model: ResultsModel; audience: 'student' | 'teacher' }) {
  const line = kanaLine(model, audience)
  const top = !!model.grade && model.grade.startsWith('A')
  const wide = model.pending
    ? { pose: 'think' as const }
    : top || model.lostMarks === 0
      ? { pose: 'celebrate' as const }
      : { eyes: 'open' as const, look: { x: -1, y: 0.3 }, wingL: 0.72, tilt: -4 }
  const phone = model.pending ? { pose: 'think' as const } : top || model.lostMarks === 0 ? { pose: 'celebrate' as const } : { pose: 'point' as const }
  return (
    <div className="rs-kanarow">
      <div className="rs-say" aria-live="polite">
        <p>{line}</p>
      </div>
      <div className="rs-kana">
        <span className="rs-k-wide">
          <Kana size={128} {...wide} />
        </span>
        <span className="rs-k-phone">
          <Kana size={96} {...phone} />
        </span>
      </div>
    </div>
  )
}

/**
 * A short line above the paper: "Your studying worked", "This attempt wasn't
 * saved". Pass it in `notices`.
 */
export function ResultsNotice({ tone, title, children }: { tone: 'good' | 'warn'; title: string; children: ReactNode }) {
  return (
    <div role="status" className={`rs-notice rs-notice-${tone}`}>
      <p className="rs-notice-t">{title}</p>
      <p className="rs-notice-b">{children}</p>
    </div>
  )
}

// ── The page ─────────────────────────────────────────────────────────────────

export default function ResultsView({
  model,
  audience = 'student',
  framed = false,
  onBack,
  backLabel = 'Back',
  onRetake,
  retaking = false,
  onSavePdf,
  report,
  notices,
  extra,
  beforeLeave,
}: ResultsViewProps) {
  const [leaving, setLeaving] = useState(false)
  const leaveThen = async (go: () => void) => {
    if (beforeLeave) {
      setLeaving(true)
      try { await beforeLeave() } finally { setLeaving(false) }
    }
    go()
  }
  const rootRef = useRef<HTMLDivElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const deskRef = useRef<HTMLDivElement>(null)
  const examRef = useRef<HTMLElement>(null)
  const jumping = useRef<number | null>(null)
  const jumpTimer = useRef<number | null>(null)
  const [filter, setFilter] = useState<'all' | 'lost'>('all')
  const [at, setAt] = useState<number | null>(null)
  const [askRetake, setAskRetake] = useState(false)
  const [phase, setPhase] = useState<'wait' | 'play' | 'done'>(model.pending ? 'wait' : 'play')

  // The signature moment: once marking has settled, the earned pieces drop
  // into their gaps, then the tags and Kana's red loops go on. Once.
  useEffect(() => {
    if (phase === 'wait' && !model.pending) setPhase('play')
  }, [phase, model.pending])
  useEffect(() => {
    if (phase !== 'play') return
    if (prefersReduced()) {
      setPhase('done')
      return
    }
    const shown = Math.min(model.tiles.length, Math.max(SHELF_LIMIT, model.tiles.filter((t) => t.isGap).length))
    const step = Math.min(180, 1400 / Math.max(1, shown))
    const most = Math.min(12, Math.max(1, ...model.tiles.map((t) => t.earned)))
    const total = 450 + Math.max(0, shown - 1) * step + most * 90 + 420
    const t = window.setTimeout(() => setPhase('done'), total)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase])

  // The desk's height and scrollbar, for the sticky grid's limit and for
  // lining the floating buttons up with the column above them.
  useLayoutEffect(() => {
    const desk = deskRef.current
    const root = rootRef.current
    if (!desk || !root) return
    const measure = () => {
      root.style.setProperty('--rs-desk-h', `${desk.clientHeight}px`)
      root.style.setProperty('--rs-sbw', `${desk.offsetWidth - desk.clientWidth}px`)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(desk)
    return () => ro.disconnect()
  }, [])

  const narrow = () => (wrapRef.current?.clientWidth ?? 1200) < 1000
  const stripOffset = useCallback(() => {
    const desk = deskRef.current
    const exam = examRef.current
    if (!desk) return 16
    if (narrow() && exam) return parseFloat(getComputedStyle(desk).paddingTop) + exam.offsetHeight + 12
    return 16
  }, [])

  const markInView = useCallback(() => {
    const desk = deskRef.current
    if (!desk) return
    const dr = desk.getBoundingClientRect()
    const line = dr.top + stripOffset() + Math.min(160, dr.height * 0.25)
    let cur: number | null = null
    desk.querySelectorAll<HTMLElement>('[data-qi]').forEach((el) => {
      if (el.classList.contains('rs-hid')) return
      if (el.getBoundingClientRect().top <= line) cur = Number(el.dataset.qi)
    })
    setAt(cur)
  }, [stripOffset])

  useEffect(() => {
    const desk = deskRef.current
    if (!desk) return
    let raf = 0
    const onScroll = () => {
      if (raf) return
      raf = window.requestAnimationFrame(() => {
        raf = 0
        const exam = examRef.current
        if (exam) {
          const pad = parseFloat(getComputedStyle(desk).paddingTop)
          exam.classList.toggle('rs-stuck', narrow() && desk.scrollTop > 0 && exam.getBoundingClientRect().top - desk.getBoundingClientRect().top <= pad + 1)
        }
        if (jumping.current === null) markInView()
      })
    }
    desk.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      desk.removeEventListener('scroll', onScroll)
      if (raf) window.cancelAnimationFrame(raf)
    }
  }, [markInView])

  const scrollToQuestion = useCallback(
    (index: number) => {
      const desk = deskRef.current
      const el = desk?.querySelector<HTMLElement>(`[data-qi="${index}"]`)
      if (!desk || !el) return
      const top = desk.scrollTop + el.getBoundingClientRect().top - desk.getBoundingClientRect().top - stripOffset()
      desk.scrollTo({ top, behavior: prefersReduced() ? 'auto' : 'smooth' })
      el.classList.remove('rs-flash')
      void el.offsetWidth
      el.classList.add('rs-flash')
    },
    [stripOffset],
  )

  const jump = useCallback(
    (index: number) => {
      const row = model.questions[index]
      setAt(index)
      jumping.current = index
      if (jumpTimer.current) window.clearTimeout(jumpTimer.current)
      jumpTimer.current = window.setTimeout(() => {
        jumping.current = null
        markInView()
      }, prefersReduced() ? 60 : 900)
      // A question hidden by "Lost marks" comes back into view first.
      if (filter === 'lost' && row && row.status === 'right') {
        setFilter('all')
        window.requestAnimationFrame(() => window.requestAnimationFrame(() => scrollToQuestion(index)))
        return
      }
      scrollToQuestion(index)
    },
    [filter, markInView, model.questions, scrollToQuestion],
  )

  useEffect(() => () => {
    if (jumpTimer.current) window.clearTimeout(jumpTimer.current)
  }, [])

  const lostCount = model.questions.filter((r) => r.status === 'wrong' || r.status === 'part').length
  const kinds = (
    [
      ['Multiple choice', model.byKind.mcq],
      ['Written', model.byKind.written],
      ['Interactive', model.byKind.interactive],
    ] as const
  ).filter(([, t]) => t.total > 0)
  const gapCount = model.gaps.length
  const fixLabel = gapCount > 1 ? 'Fix them in Gap Maps' : gapCount === 1 ? 'Fix it in Gap Maps' : 'Open Gap Maps'
  const savePdf = onSavePdf ?? (() => openPrintableReport(model))
  const student = audience === 'student'

  return (
    <div ref={rootRef} className={`rs-root${framed ? ' rs-framed' : ''}`}>
      <header className="rs-top">
        <div className="rs-ttl">
          <span className="rs-kicker">{student ? 'Your results' : 'Student’s results'}</span>
          <h1>{model.title}</h1>
          <div className="rs-meta">
            {model.meta.map((m, i) => (
              <span key={i}>{m}</span>
            ))}
          </div>
        </div>
        <button type="button" className="rs-pill rs-pdf" onClick={savePdf} aria-label="Save as PDF">
          <svg className="rs-i" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 3h7l5 5v13H7z" />
            <path d="M14 3v5h5M10 13h6M10 17h4" />
          </svg>
          <span>Save as PDF</span>
        </button>
        <button type="button" className="rs-pill" disabled={leaving} onClick={() => void leaveThen(onBack)}>
          <svg className="rs-i" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
          <span>{leaving ? 'Saving…' : backLabel}</span>
        </button>
      </header>

      <section className="rs-wrap" ref={wrapRef} aria-label="Your results">
        <div className="rs-desk" ref={deskRef}>
          <div className="rs-hero">
            <div className="rs-lead">
              {notices && <div className="rs-notices">{notices}</div>}
              <Cover model={model} />
              <FlipCards model={model} />
              {extra && <div className="rs-extra">{extra}</div>}
            </div>

            <div className="rs-side">
              <KanaBubble model={model} audience={audience} />
              <Shelf model={model} phase={phase} audience={audience} />
            </div>

            <div className="rs-examwrap">
              <nav className="rs-exam rs-paper" ref={examRef} aria-label="Your marks: jump to a question">
                <MarksGrid model={model} at={at} onJump={jump} />
              </nav>
            </div>

            <div className="rs-qsarea">
              <div className="rs-qhead">
                <div>
                  <h2>Every question, and why</h2>
                  {kinds.length > 0 && (
                    <p className="rs-kinds">{kinds.map(([l, t]) => `${l} ${t.earned}/${t.total}`).join(' · ')}</p>
                  )}
                </div>
                {model.questions.length > 0 && (
                  <div className="rs-filt" role="group" aria-label="Show">
                    <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
                      All {model.questions.length}
                    </button>
                    <button type="button" aria-pressed={filter === 'lost'} onClick={() => setFilter('lost')}>
                      Lost marks {lostCount}
                    </button>
                  </div>
                )}
              </div>
              <div className="rs-qsheet">
                {model.questions.length === 0 ? (
                  <div className="rs-empty rs-paper">The questions from this attempt are no longer stored, so only the score is left.</div>
                ) : (
                  model.questions.map((r) => (
                    <QuestionCard
                      key={r.index}
                      row={r}
                      model={model}
                      tile={model.tiles.find((t) => t.label === r.topic)}
                      hidden={filter === 'lost' && r.status === 'right'}
                      report={report}
                    />
                  ))
                )}
              </div>
              <details className="rs-bounds">
                <summary>How grades are set</summary>
                <ul>
                  {GRADE_BOUNDARIES.map((b) => (
                    <li key={b.grade}>
                      <b>{b.grade}</b> {b.min > 0 ? `${b.min}% and up` : 'below 50%'}
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          </div>
        </div>

        {student && (
          <div className="rs-next">
            <div className="rs-next-in">
              <div className="rs-next-row">
                <a
                  className="rs-go"
                  href={model.gapMapHref}
                  aria-label={leaving ? 'Saving your result' : gapCount ? `Fix ${gapCount} gap${gapCount === 1 ? '' : 's'} in Gap Maps` : 'Open Gap Maps'}
                  aria-busy={leaving || undefined}
                  onClick={(e) => {
                    if (!beforeLeave) return
                    e.preventDefault()
                    if (leaving) return
                    const href = model.gapMapHref
                    void leaveThen(() => { window.location.href = href })
                  }}
                >
                  <span>{leaving ? 'Saving your result…' : fixLabel}</span>
                  {!leaving && <GoArrow />}
                </a>
                <button
                  type="button"
                  className={`rs-go rs-ghost${onRetake ? '' : ' rs-hold'}`}
                  aria-hidden={onRetake ? undefined : true}
                  tabIndex={onRetake ? undefined : -1}
                  disabled={retaking}
                  onClick={() => onRetake && setAskRetake(true)}
                  aria-label="Sit this paper again"
                >
                  <svg className="rs-i" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M4 12a8 8 0 1 0 2.4-5.7" />
                    <path d="M4 4v4h4" />
                  </svg>
                  <span>
                    {retaking ? (
                      'Starting…'
                    ) : (
                      <>
                        Sit<span className="rs-lg"> this paper</span> again
                      </>
                    )}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {onRetake && (
        <Modal open={askRetake} onClose={() => setAskRetake(false)} labelledBy="rs-retake-h" className="max-w-[540px]">
          <div className="rs-dialog">
            <h2 id="rs-retake-h">Sit this paper again</h2>
            <p>
              The same {model.questions.length} question{model.questions.length === 1 ? '' : 's'} come back for you to sit again.
              {model.percent !== null ? ` Your ${model.earnedMarks}/${model.totalMarks} is kept, so when you submit you can see what your fixing was worth.` : ''}
            </p>
            <div className="rs-acts">
              <button
                type="button"
                className="rs-go"
                disabled={retaking || leaving}
                onClick={() => {
                  setAskRetake(false)
                  void leaveThen(onRetake)
                }}
              >
                Start the paper
              </button>
              <button type="button" className="rs-go rs-ghost" onClick={() => setAskRetake(false)}>
                Not now
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
