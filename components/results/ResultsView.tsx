'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, Check, FileText, RotateCcw, X, ArrowUp, ChevronLeft } from 'lucide-react'
import { SquareMark } from '@/components/Brand'
import { Kana } from '@/components/studylab/kana/Kana'
import { PbTile } from '@/components/practice/Tiles'
import { Modal } from '@/components/ui/Modal'
import { LatexText as L } from '@/lib/latex-text'
import { splitQuestionRefs } from '@/lib/feedback-question-refs'
import { familyFor, type FamilyName } from '@/lib/studylab/subjectFamily'
import { openLearnSpace } from '@/lib/studylab/openSpace'
import { createLesson, LessonNeedsPlanError } from '@/lib/studylab/startLesson'
import { useSubscription } from '@/components/SubscriptionProvider'
import QuestionCard from './QuestionCard'
import { GRADE_BOUNDARIES, hasFeedbackCards, kanaLine, kanaVerdict, type FeedbackCards, type GapTileModel, type ResultsModel, type TileBand } from './model'
import { openPrintableReport } from './print-report'
import '@/components/practice/practice.css'
import './results.css'

export interface ResultsViewProps {
  model: ResultsModel
  /** A teacher reviewing a student's paper: no lesson or retake buttons, and Kana speaks about "them". */
  audience?: 'student' | 'teacher'
  /** Inside the app's frame (side navigation): no logo of its own. */
  framed?: boolean
  onBack: () => void
  backLabel?: string
  /** Sit the same paper again. Without it the button is left out. */
  onRetake?: () => void
  retaking?: boolean
  /** Defaults to the printable copy built from the model. */
  onSavePdf?: () => void
  /** Shows "Report a problem" on each question. */
  report?: { userId?: string | null } | null
  /** Above the result: a retake improvement line, an unsaved warning. */
  notices?: ReactNode
  /** Under the result: e.g. a Checkpoint strand report. */
  extra?: ReactNode
  /**
   * Resolves once it is safe to leave (the attempt is saved). Every way out of
   * the page waits on it and says "Saving your result…" meanwhile.
   */
  beforeLeave?: () => Promise<void>
}

/** Tiles take the paper's subject colour, as Practice and Home colour a book's chapters. */
function familyOfArt(_art: string | null | undefined, subject: string): FamilyName {
  return familyFor(subject).name
}

function toneOf(band: TileBand): 'gap' | 'shaky' | 'solid' | 'none' {
  return band === 'pending' ? 'none' : band
}

const BAND_WORD: Record<TileBand, string> = { gap: 'Gap', shaky: 'Shaky', solid: 'Solid', pending: 'Marking' }

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`
}

function prefersReduced(): boolean {
  if (typeof window === 'undefined') return false
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || document.documentElement.getAttribute('data-a11y-motion') === 'reduced'
}

/** The chapter pictures for the topics on this paper, fetched once by chapter id. */
function useChapterArt(tiles: GapTileModel[]): Record<string, string> {
  const ids = useMemo(() => [...new Set(tiles.map((t) => t.topicId).filter((n): n is number => n !== null))].sort((a, b) => a - b).join(','), [tiles])
  const [art, setArt] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!ids) return
    let live = true
    fetch(`/api/chapter-art?ids=${ids}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (live && j?.art) setArt(j.art as Record<string, string>)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [ids])
  return art
}

/** "[Q3]" and "question 4" in a comment, set in bold. */
function CommentText({ text, count }: { text: string; count: number }) {
  const cleaned = text.replace(/\[(Q\d+)\]/g, '$1').replace(/\*([^*]+)\*/g, '$1')
  const parts = splitQuestionRefs(cleaned, Math.max(1, count))
  return (
    <>
      {parts.map((seg, i) => (seg.type === 'ref' ? <b key={i}>{seg.value}</b> : <L key={i}>{seg.value}</L>))}
    </>
  )
}

function gradeTone(grade: string | null): 'a' | 'b' | 'c' | 'd' | 'wait' {
  if (!grade) return 'wait'
  const g = grade[0]
  return g === 'A' ? 'a' : g === 'B' ? 'b' : g === 'C' ? 'c' : 'd'
}

// ── The result: grade, marks, every question's mark, the three counts ───────

function ResultCard({ model, onJump }: { model: ResultsModel; onJump: (index: number) => void }) {
  const tone = gradeTone(model.grade)
  const [shown, setShown] = useState(() => (model.pending ? 0 : prefersReduced() ? Infinity : 0))
  // The marks go on one after another, left to right, once: the paper being marked.
  useEffect(() => {
    if (model.pending || shown === Infinity) return
    if (prefersReduced()) {
      setShown(Infinity)
      return
    }
    const n = model.questions.length
    const step = Math.max(18, Math.min(70, 700 / Math.max(1, n)))
    let i = 0
    const t = window.setInterval(() => {
      i += 1
      setShown(i)
      if (i >= n) {
        window.clearInterval(t)
        setShown(Infinity)
      }
    }, step)
    return () => window.clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model.pending])

  return (
    <section className="rs-card rs-result" aria-labelledby="rs-rt">
      <div className={`rs-gp rs-g-${tone}`}>
        {model.grade ? (
          <>
            <span className="rs-gk">Grade</span>
            <b className={`rs-gl${model.grade.length > 1 ? ' rs-long' : ''}`}>{model.grade}</b>
            {model.percent !== null && <span className="rs-gpc">{model.percent}%</span>}
          </>
        ) : (
          <span className="rs-gwait" role="status">
            <span className="rs-spin" aria-hidden="true" />
            Marking
          </span>
        )}
      </div>
      <div className="rs-rtx">
        {model.gradeWord && !model.pending && <p className={`rs-rk rs-g-${tone}`}>{model.gradeWord}</p>}
        <h2 id="rs-rt" className="rs-rt">
          {model.earnedMarks} of {plural(model.totalMarks, 'mark')}
          {model.pending && <span className="rs-sofar"> so far</span>}
        </h2>
        <p className="rs-rmeta">
          {plural(model.questions.length, 'question')} · {plural(model.tiles.length, 'topic')}
        </p>

        {model.questions.length > 0 && (
          <div className="rs-marked">
            <p className="rs-ml" id="rs-ml">
              Question by question
            </p>
            <nav className="rs-nums" aria-labelledby="rs-ml">
              {model.questions.map((r, i) => {
                const on = i < shown
                const cls = !on ? '' : r.status === 'right' ? ' rs-ok' : r.status === 'part' ? ' rs-part' : r.status === 'pending' ? ' rs-wait' : ' rs-no'
                const marks = r.status === 'pending' ? 'being marked' : `${r.earned} of ${plural(r.marks, 'mark')}`
                return (
                  <button key={r.index} type="button" className={`rs-n${cls}`} onClick={() => onJump(r.index)} aria-label={`Question ${r.label}: ${marks}`} title={`Question ${r.label}: ${marks}`}>
                    {r.label}
                  </button>
                )
              })}
            </nav>
          </div>
        )}

        {!model.pending && model.tiles.length > 0 && (
          <ul className="rs-counts" aria-label="Topics on this paper">
            <li>
              <i className="rs-sq rs-solid" aria-hidden="true" />
              <b>{model.counts.solid}</b> solid
            </li>
            <li>
              <i className="rs-sq rs-shaky" aria-hidden="true" />
              <b>{model.counts.shaky}</b> shaky
            </li>
            <li>
              <i className="rs-sq rs-gap" aria-hidden="true" />
              <b>{model.counts.gap}</b> {model.counts.gap === 1 ? 'gap' : 'gaps'}
            </li>
          </ul>
        )}
      </div>
    </section>
  )
}

// ── What to do next: the topic that lost the most marks, and a lesson on it ──

function NextCard({
  model,
  art,
  audience,
  starting,
  error,
  free,
  onStart,
  onRetake,
  retaking,
}: {
  model: ResultsModel
  art: Record<string, string>
  audience: 'student' | 'teacher'
  starting: string | null
  error: string | null
  /** The student's free lesson is still to come: this would be it. */
  free: boolean
  onStart: (tile: GapTileModel) => void
  onRetake?: () => void
  retaking: boolean
}) {
  const student = audience === 'student'
  const artOf = (t: GapTileModel) => (t.topicId !== null ? art[String(t.topicId)] ?? null : null)
  const more = model.toMend.length - 1

  if (model.pending) {
    return (
      <aside className="rs-card rs-next" aria-label="What to do next">
        <p className="rs-nk">Next</p>
        <p className="rs-nwait">
          <span className="rs-spin" aria-hidden="true" />
          {student ? 'Your next step shows up once your written answers are marked.' : 'Shows up once the written answers are marked.'}
        </p>
      </aside>
    )
  }

  const first = model.toMend[0]

  if (!first) {
    return (
      <aside className="rs-card rs-next" aria-labelledby="rs-nt">
        <p className="rs-nk">Next</p>
        <h2 id="rs-nt" className="rs-nt">Nothing to mend</h2>
        <p className="rs-nb">{student ? 'Every topic on this paper came out solid. Try a harder paper on the same chapters.' : 'Every topic on this paper came out solid.'}</p>
        {student && (
          <div className="rs-nacts">
            <a className="rs-cta" href="/practice">
              Make a harder paper
              <ArrowRight aria-hidden="true" />
            </a>
          </div>
        )}
      </aside>
    )
  }

  const firstArt = artOf(first)
  const qs = first.questions
  const where = qs.length === 1 ? `on question ${qs[0]}` : `on questions ${qs.slice(0, -1).join(', ')} and ${qs[qs.length - 1]}`
  return (
    <aside className="rs-card rs-next" aria-labelledby="rs-nt">
      <p className="rs-nk">{student ? 'Mend this first' : 'Where to start'}</p>
      <div className="rs-nhead">
        <span className={`rs-nart pb-f-${familyOfArt(firstArt, model.subject)}`} aria-hidden="true">
          <PbTile art={firstArt} family={familyOfArt(firstArt, model.subject)} tone={toneOf(first.band)} size={92} />
        </span>
        <div>
          <h2 id="rs-nt" className="rs-nt">{first.label}</h2>
          <p className="rs-nb">
            {student ? 'You' : 'They'} lost {first.lost} of {plural(first.marks, 'mark')} here, {where}.
          </p>
        </div>
      </div>
      {!student && more > 0 && (
        <p className="rs-nb rs-nalso">
          Also to work on:{' '}
          {model.toMend
            .slice(1, 5)
            .map((t) => t.label)
            .join(', ')}
          {more > 4 ? ` and ${more - 4} more` : ''}.
        </p>
      )}
      {student && (
        <div className="rs-nacts">
          <button type="button" className="rs-cta" onClick={() => onStart(first)} disabled={starting !== null} aria-busy={starting === first.label || undefined}>
            {starting === first.label ? 'Opening the lesson…' : 'Start the lesson'}
            {starting !== first.label && <ArrowRight aria-hidden="true" />}
          </button>
          <p className="rs-nnote">
            {free ? 'Your first full lesson with Kana is free. It opens in a new tab.' : 'Kana teaches it in LearnSpace, in a new tab.'}
            {more > 0 && ` ${more} more ${more === 1 ? 'topic' : 'topics'} to mend below.`}
          </p>
          {error && (
            <p className="rs-nerr" role="alert">
              {error}
            </p>
          )}
        </div>
      )}

      {student && onRetake && (
        <div className="rs-nfoot">
          <button type="button" className="rs-quiet" onClick={onRetake} disabled={retaking}>
            <RotateCcw aria-hidden="true" />
            {retaking ? 'Starting…' : 'Sit this paper again'}
          </button>
          <a className="rs-quiet" href={model.gapMapHref}>
            Your Gap Map
          </a>
        </div>
      )}
    </aside>
  )
}

// ── Where the marks went: one tile per topic ────────────────────────────────

const TOPIC_LIMIT = 8

function Topics({ model, ordered, art, audience, onOpen }: { model: ResultsModel; ordered: GapTileModel[]; art: Record<string, string>; audience: 'student' | 'teacher'; onOpen: (label: string) => void }) {
  const [all, setAll] = useState(false)
  const shown = all ? ordered : ordered.slice(0, TOPIC_LIMIT)
  return (
    <section className="rs-sec" aria-labelledby="rs-th">
      <div className="rs-sh">
        <h2 id="rs-th">{audience === 'teacher' ? 'Where their marks went' : 'Where your marks went'}</h2>
        <span>Most marks lost first</span>
      </div>
      <ul className="rs-topics">
        {shown.map((t) => {
          const a = t.topicId !== null ? art[String(t.topicId)] ?? null : null
          const fam = familyOfArt(a, model.subject)
          return (
            <li key={t.label}>
              <button type="button" className={`rs-topic rs-b-${t.band}`} onClick={() => onOpen(t.label)} aria-label={`${t.label}: ${BAND_WORD[t.band]}, ${t.earned} of ${plural(t.marks, 'mark')}. Show its questions`}>
                <span className={`rs-tpart pb-f-${fam}`} aria-hidden="true">
                  <PbTile art={a} family={fam} tone={toneOf(t.band)} size={76} />
                </span>
                <span className="rs-tpn">{t.label}</span>
                <span className="rs-tpm">
                  <em className={`rs-lab rs-l-${t.band}`}>{BAND_WORD[t.band]}</em>
                  {t.band !== 'pending' && (
                    <span>
                      {t.earned} of {t.marks}
                    </span>
                  )}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {ordered.length > shown.length && (
        <button type="button" className="rs-more" onClick={() => setAll(true)}>
          Show {plural(ordered.length - shown.length, 'more topic')}
        </button>
      )}
    </section>
  )
}

// ── Kana's notes: the examiner's comment, in three short lists ──────────────

function Notes({ model }: { model: ResultsModel }) {
  const cards: FeedbackCards = model.feedback
  const count = model.questions.length
  const loading = model.feedbackLoading || (model.pending && !model.feedbackText)
  if (!model.hasResponses) return null

  const head = (
    <div className="rs-sh">
      <h2 id="rs-kh">Kana’s notes</h2>
    </div>
  )

  if (loading) {
    return (
      <section className="rs-sec" aria-labelledby="rs-kh">
        {head}
        <div className="rs-card rs-notes rs-nload" role="status">
          <span className="rs-spin" aria-hidden="true" />
          Kana is writing notes on this paper…
        </div>
      </section>
    )
  }

  if (!hasFeedbackCards(cards)) {
    const text = cards.intro.filter(Boolean)
    if (!text.length || (text.length === 1 && /^no feedback available\.?$/i.test(text[0]))) return null
    return (
      <section className="rs-sec" aria-labelledby="rs-kh">
        {head}
        <div className="rs-card rs-notes rs-nplain">
          {text.map((t, i) => (
            <p key={i}>
              <CommentText text={t} count={count} />
            </p>
          ))}
        </div>
      </section>
    )
  }

  const cols: [string, string, ReactNode, string[]][] = [
    ['well', 'What went well', <Check key="i" aria-hidden="true" />, [...cards.intro, ...cards.well]],
    ['wrong', 'Where marks went', <X key="i" aria-hidden="true" />, cards.wrong],
    ['next', 'What to do next', <ArrowUp key="i" aria-hidden="true" />, cards.improve],
  ]
  return (
    <section className="rs-sec" aria-labelledby="rs-kh">
      {head}
      <div className="rs-card rs-notes">
        {cols
          .filter(([, , , items]) => items.length > 0)
          .map(([key, label, icon, items]) => (
            <div key={key} className={`rs-ncol rs-n-${key}`}>
              <h3>
                <span className="rs-ni">{icon}</span>
                {label}
              </h3>
              <ul>
                {items.map((t, i) => (
                  <li key={i}>
                    <CommentText text={t} count={count} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
      </div>
    </section>
  )
}

/**
 * A short line above the result: "Your studying worked", "This attempt wasn't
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
  const router = useRouter()
  const { snapshot, ready: planReady, openPaywall, refresh: refreshPlan } = useSubscription()
  const student = audience === 'student'
  const stageRef = useRef<HTMLDivElement>(null)
  const [leaving, setLeaving] = useState(false)
  const [filter, setFilter] = useState<'all' | 'lost'>('all')
  const [askRetake, setAskRetake] = useState(false)
  const [starting, setStarting] = useState<string | null>(null)
  const [startError, setStartError] = useState<string | null>(null)
  const art = useChapterArt(model.tiles)
  const userId = report?.userId ?? null

  const leaveThen = async (go: () => void) => {
    if (beforeLeave) {
      setLeaving(true)
      try {
        await beforeLeave()
      } finally {
        setLeaving(false)
      }
    }
    go()
  }

  // Topics in one order everywhere: most marks lost first, then the weaker, then paper order.
  const ordered = useMemo(() => {
    const first = new Map(model.tiles.map((t, i) => [t.label, i]))
    return [...model.tiles].sort((a, b) => b.lost - a.lost || a.accuracy - b.accuracy || (first.get(a.label) ?? 0) - (first.get(b.label) ?? 0))
  }, [model.tiles])
  const groups = useMemo(() => ordered.map((t) => ({ tile: t, rows: model.questions.filter((r) => r.topic === t.label) })), [ordered, model.questions])

  const scrollToEl = useCallback((el: HTMLElement | null, flash = true) => {
    const stage = stageRef.current
    if (!stage || !el) return
    const top = stage.scrollTop + el.getBoundingClientRect().top - stage.getBoundingClientRect().top - 20
    stage.scrollTo({ top, behavior: prefersReduced() ? 'auto' : 'smooth' })
    if (flash) {
      el.classList.remove('rs-flash')
      void el.offsetWidth
      el.classList.add('rs-flash')
    }
  }, [])

  const jump = useCallback(
    (index: number) => {
      const row = model.questions[index]
      const go = () => scrollToEl(stageRef.current?.querySelector<HTMLElement>(`[data-qi="${index}"]`) ?? null)
      if (filter === 'lost' && row && row.status === 'right') {
        setFilter('all')
        window.requestAnimationFrame(() => window.requestAnimationFrame(go))
        return
      }
      go()
    },
    [filter, model.questions, scrollToEl],
  )

  const openTopic = useCallback(
    (label: string) => {
      const i = ordered.findIndex((t) => t.label === label)
      const go = () => scrollToEl(document.getElementById(`rs-topic-${i}`), false)
      const tile = ordered[i]
      if (filter === 'lost' && tile && tile.lost === 0) {
        setFilter('all')
        window.requestAnimationFrame(() => window.requestAnimationFrame(go))
        return
      }
      go()
    },
    [filter, ordered, scrollToEl],
  )

  // The same lesson Gap Maps starts for a gap: a LearnSpace on that topic, in a new tab.
  const startLesson = async (tile: GapTileModel) => {
    if (starting) return
    if (!userId) {
      setStartError('Sign in to start a lesson.')
      return
    }
    setStarting(tile.label)
    setStartError(null)
    try {
      const payload: Record<string, unknown> = { user_id: userId, title: `Mastering ${tile.label}`, subject: model.subject || null, origin: 'gap' }
      if (tile.topicId) payload.topic_id = tile.topicId
      if (tile.subtopicId) payload.subtopic_id = tile.subtopicId
      openLearnSpace(await createLesson(payload), router)
      void refreshPlan()
    } catch (e) {
      if (e instanceof LessonNeedsPlanError) {
        void refreshPlan()
        openPaywall('study', { topic: tile.label })
        return
      }
      setStartError('The lesson didn’t open. Try again in a moment.')
    } finally {
      setStarting(null)
    }
  }

  const lostCount = model.questions.filter((r) => r.status === 'wrong' || r.status === 'part').length
  const savePdf = onSavePdf ?? (() => openPrintableReport(model))
  const verdict = kanaVerdict(model, audience)
  const kanaPose = model.pending ? 'think' : model.lostMarks === 0 || (model.grade ?? '').startsWith('A') ? 'celebrate' : 'happy'

  return (
    <div className={`rs rs-root${framed ? ' rs-framed' : ''}`}>
      <header className="rs-top">
        {!framed && (
          <span className="rs-logo" aria-hidden="true">
            <SquareMark className="h-9 w-9" />
          </span>
        )}
        <div className="rs-ttl">
          <span className="rs-kick">{student ? 'Your results' : 'Student’s results'}</span>
          <h1>{model.title}</h1>
          <div className="rs-meta">
            {model.meta.map((m, i) => (
              <span key={i}>{m}</span>
            ))}
          </div>
        </div>
        <button type="button" className="rs-pill rs-pdf" onClick={savePdf} aria-label="Save as PDF">
          <FileText aria-hidden="true" />
          <span>Save as PDF</span>
        </button>
        <button type="button" className="rs-pill" disabled={leaving} onClick={() => void leaveThen(onBack)}>
          {backLabel !== 'Done' && <ChevronLeft aria-hidden="true" />}
          <span>{leaving ? 'Saving…' : backLabel}</span>
        </button>
      </header>

      <div className="rs-stage" ref={stageRef}>
        <div className="rs-col">
          {notices && <div className="rs-notices">{notices}</div>}

          <div className="rs-head">
            <span className="rs-perch" aria-hidden="true">
              <Kana pose={kanaPose} size={52} />
            </span>
            <p className="rs-bub" aria-live="polite" aria-label={kanaLine(model, audience)}>
              {verdict.map((p, i) => (typeof p === 'string' ? <span key={i}>{p}</span> : <b key={i}>{p.b}</b>))}
            </p>
          </div>

          <div className="rs-grid">
            <ResultCard model={model} onJump={jump} />
            <NextCard
              model={model}
              art={art}
              audience={audience}
              starting={starting}
              error={startError}
              free={planReady && !snapshot.isSubscribed && snapshot.freeLesson === 'available' && !snapshot.readyLevel}
              onStart={(t) => void startLesson(t)}
              onRetake={onRetake ? () => setAskRetake(true) : undefined}
              retaking={retaking}
            />
          </div>

          {extra && <div className="rs-extra">{extra}</div>}

          {model.tiles.length > 0 && <Topics model={model} ordered={ordered} art={art} audience={audience} onOpen={openTopic} />}

          <Notes model={model} />

          <section className="rs-sec" aria-labelledby="rs-qh">
            <div className="rs-sh rs-qsh">
              <h2 id="rs-qh">Every question</h2>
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
            {model.questions.length === 0 ? (
              <div className="rs-card rs-empty">The questions from this attempt are no longer stored, so only the score is left.</div>
            ) : (
              groups.map(({ tile, rows }, gi) => {
                const hideGroup = filter === 'lost' && rows.every((r) => r.status === 'right')
                const a = tile.topicId !== null ? art[String(tile.topicId)] ?? null : null
                const fam = familyOfArt(a, model.subject)
                return (
                  <div key={tile.label} className={`rs-group${hideGroup ? ' rs-hid' : ''}`} id={`rs-topic-${gi}`}>
                    <div className="rs-gh">
                      <span className={`rs-ghart pb-f-${fam}`} aria-hidden="true">
                        <PbTile art={a} family={fam} tone={toneOf(tile.band)} size={40} />
                      </span>
                      <h3>{tile.label}</h3>
                      <em className={`rs-lab rs-l-${tile.band}`}>{BAND_WORD[tile.band]}</em>
                      {tile.band !== 'pending' && (
                        <span className="rs-ghm">
                          {tile.earned} of {plural(tile.marks, 'mark')}
                        </span>
                      )}
                      {student && (tile.band === 'gap' || tile.band === 'shaky') && (
                        <button type="button" className="rs-ghgo" onClick={() => void startLesson(tile)} disabled={starting !== null}>
                          {starting === tile.label ? 'Opening…' : 'Start a lesson'}
                          {starting !== tile.label && <ArrowRight aria-hidden="true" />}
                        </button>
                      )}
                    </div>
                    {rows.map((r) => (
                      <QuestionCard key={r.index} row={r} model={model} hidden={filter === 'lost' && r.status === 'right'} report={report} />
                    ))}
                  </div>
                )
              })
            )}
            <details className="rs-bounds">
              <summary>How grades and topics are set</summary>
              <ul>
                {GRADE_BOUNDARIES.map((b) => (
                  <li key={b.grade}>
                    <b>{b.grade}</b> {b.min > 0 ? `${b.min}% and up` : 'below 50%'}
                  </li>
                ))}
              </ul>
              <p>A topic is solid from 80% of its marks, shaky from 50%, and a gap below that: the same lines your Gap Map uses.</p>
            </details>
          </section>
        </div>
      </div>

      {onRetake && (
        <Modal open={askRetake} onClose={() => setAskRetake(false)} labelledBy="rs-retake-h" className="max-w-[540px]">
          <div className="rs-dialog">
            <h2 id="rs-retake-h">Sit this paper again</h2>
            <p>
              The same {plural(model.questions.length, 'question')} come back for you to sit again.
              {model.percent !== null ? ` Your ${model.earnedMarks}/${model.totalMarks} is kept, so when you submit you can see what your fixing was worth.` : ''}
            </p>
            <div className="rs-acts">
              <button
                type="button"
                className="rs-cta"
                disabled={retaking || leaving}
                onClick={() => {
                  setAskRetake(false)
                  void leaveThen(onRetake)
                }}
              >
                Start the paper
              </button>
              <button type="button" className="rs-cta rs-ghost" onClick={() => setAskRetake(false)}>
                Not now
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
