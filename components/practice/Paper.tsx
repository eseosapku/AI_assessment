'use client'

import { forwardRef, useRef, ViewTransition, type HTMLAttributes, type KeyboardEvent, type ReactNode } from 'react'
import { AlertCircle, ArrowRight, Check, ChevronDown, Lock, Plus, X } from 'lucide-react'
import { familyFor } from '@/lib/studylab/subjectFamily'
import { partsLine, type Answers, type Difficulty, type PaperLine, type PaperSettings, type Style, type Timer } from '@/lib/practice/paper'
import { questionCountChoices } from '@/lib/quiz-builder'
import {
  ANSWER_HINT, ANSWER_NAME, DIFF_HINT, DIFF_NAME, STYLE_HINT, STYLE_NAME, TIMERS, countHint, plural, settingsWords, timerHint, timerName,
  type QuizSummary,
} from './model'
import { PbTile } from './Tiles'

export type Phase = 'idle' | 'writing' | 'ready'
export type PaperView = {
  kind: string
  title: string
  ghost: boolean
  meta: string
  lines: PaperLine[]
  empty: string
  ok: boolean
  /** What is on the paper when it isn't chapters: a typed topic, notes, a PDF, a teacher's work. */
  body?: ReactNode
  /** In place of the option rows, when the settings aren't the student's to choose. */
  note?: ReactNode
  /** Class work: the box starts the teacher's quiz rather than writing one. */
  begin?: 'start' | 'continue'
  /** The status chip, when it isn't Empty or Draft (shown as settled, in green). */
  status?: string
  /** The foot's summary, when it isn't the chapter count. */
  sum?: ReactNode
  /** What the box is called while it can't be pressed. */
  offLabel?: string
  /** The lines can't be taken off here (a typed topic's match is unticked on the left). */
  fixedLines?: boolean
}

const COUNT_STYLE: Record<Style, string> = { practice: 'Test Style (Textbooks)', exam: 'Exam Style (Past Papers)' }

/**
 * Whether the paper is the phone's bar right now. `phone` comes from an effect, so it is still false on
 * the render a move from Home commits; the page only ever renders in the browser (the studio layout waits
 * for sign-in), so the query can be read here.
 */
const barNow = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 900px)').matches

/** `inert` as a boolean: the app router renders with Next's own React 19, but the installed React 18 types do not list it. */
const inert = (on: boolean) => (on ? ({ inert: true } as unknown as HTMLAttributes<HTMLElement>) : {})

/** A labelled row of visible choices, the current one filled. A radio group: arrow keys move the choice. */
function Seg<T extends string | number>({ k, label, hint, items, value, onChange, wrap = false }: {
  k: string; label: string; hint: string; items: [T, string][]; value: T; onChange: (v: T) => void; wrap?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const onKey = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const i = items.findIndex(([v]) => v === value)
    const next = items[(i + step + items.length) % items.length][0]
    onChange(next)
    requestAnimationFrame(() => ref.current?.querySelector<HTMLButtonElement>('[aria-checked=true]')?.focus())
  }
  return (
    <div className="pb-op" role="radiogroup" aria-labelledby={`pb-op-${k}`}>
      <p className="pb-op-h"><span id={`pb-op-${k}`}>{label}</span><small>{hint}</small></p>
      <div ref={ref} className={`pb-seg${wrap ? ' pb-wrap' : ''}`} onKeyDown={onKey}>
        {items.map(([v, t]) => (
          <button key={String(v)} type="button" role="radio" aria-checked={v === value} tabIndex={v === value ? 0 : -1} onClick={() => onChange(v)}>{t}</button>
        ))}
      </div>
    </div>
  )
}

function Lines({ lines, max, onUnpick, locked }: { lines: PaperLine[]; max: number; onUnpick: (id: number) => void; locked: boolean }) {
  const shown = lines.length > max ? lines.slice(0, max - 1) : lines
  const rest = lines.length > max ? lines.slice(max - 1) : []
  return (
    <ul className="pb-tls">
      {shown.map((l) => (
        <li key={l.chapterId} className="pb-tl" data-line={l.chapterId}>
          <PbTile art={l.art} family={familyFor(l.subject).name} tone="none" size={30} flat />
          <span className="pb-tl-t"><b>{l.chapterName}</b><span>{l.subject} {'·'} <em>{partsLine(l)}</em></span></span>
          {!locked && (
            <button type="button" className="pb-xs" aria-label={`Take ${l.chapterName} off the paper`} onClick={() => onUnpick(l.chapterId)}><X aria-hidden="true" /></button>
          )}
        </li>
      ))}
      {rest.length > 0 && (
        <li className="pb-tl pb-more-l">
          <span className="pb-mstack">
            {rest.slice(0, 3).map((l) => <PbTile key={l.chapterId} art={l.art} family={familyFor(l.subject).name} tone="none" size={20} flat />)}
          </span>
          <span className="pb-tl-t"><b>+ {rest.length} more</b><span>{rest.map((l) => l.chapterName).join(', ')}</span></span>
        </li>
      )}
    </ul>
  )
}

/**
 * The paper: what is on it, then the settings as labelled rows. After Create the
 * same space shows the honest progress, then Ready. The foot and its button never
 * move: Create, Writing… and Start quiz are one box. On a phone the paper is a
 * bar at the bottom that opens into the whole sheet.
 */
const Paper = forwardRef<HTMLDivElement, {
  view: PaperView
  settings: PaperSettings
  onStyle: (s: Style) => void
  onSet: (patch: Partial<PaperSettings>) => void
  phase: Phase
  progressPct: number
  progressMessage: string
  announce: string
  typicalSeconds: number
  summary: QuizSummary | null
  error: string | null
  maxLines: number
  phone: boolean
  open: boolean
  onToggle: () => void
  onUnpick: (chapterId: number) => void
  onGo: () => void
  onReopts: () => void
}>(function Paper(p, ref) {
  const { view, settings: s, phase } = p
  const exam = s.style === 'exam'
  const st = phase === 'writing' ? 'busy' : phase === 'ready' ? 'start' : view.begin && view.ok ? view.begin === 'continue' ? 'continue' : 'begin' : view.ok ? 'create' : 'off'
  const goLabel = {
    busy: 'Writing your questions', start: 'Start quiz', begin: 'Start', continue: 'Continue', create: 'Create',
    off: view.offLabel ?? 'Create (put something on the paper first)',
  }[st]

  let sum: ReactNode
  if (phase === 'ready' && p.summary) sum = <><b>{plural(p.summary.marks, 'mark')}</b>{p.summary.minutes ? ` · about ${p.summary.minutes} min` : ''}</>
  else if (phase === 'writing') sum = <><b>{s.count} questions</b> {'·'} about {p.typicalSeconds} seconds</>
  else if (view.sum !== undefined) sum = view.sum
  else if (view.lines.length) sum = <><b>{plural(view.lines.length, 'chapter')}</b> {'·'} {s.count} questions</>
  else if (view.ok) sum = <><b>{s.count} questions</b></>
  else sum = 'Nothing on it yet'
  // The closed phone bar shows only its foot: the rest is off screen, so it is out of the tab order too.
  const shut = inert(p.phone && !p.open)

  return (
    // Home's Create card is this paper too (components/studio/home/CreateCard.tsx, same name), so the
    // move from Home carries it here. `default="none"`: nothing on Practice itself animates it. Not on a
    // phone: there the paper is a bar pinned above the phone menu, mostly off screen, and carried across
    // it would cover the menu for the length of the move. Without a pair, Home's card moves with the page.
    <ViewTransition name="quiz-paper" share={p.phone || barNow() ? 'none' : 'quiz-paper'} default="none">
      <div ref={ref} className={`pb-paper${p.open ? ' pb-open' : ''}`} data-phase={phase}>
        <div className="pb-sheet pb-sheet-b" aria-hidden="true" />
        <article className="pb-sheet pb-sheet-f" aria-label="Your quiz paper">
          <div className="pb-sh-top" {...shut}>
            <span className="pb-sh-kind">{view.kind}</span>
            <span className={`pb-stat${phase === 'writing' ? ' pb-is-w' : phase === 'ready' || (phase === 'idle' && view.status && view.ok) ? ' pb-is-r' : ''}`}>
              {phase === 'writing' ? 'Writing' : phase === 'ready' ? <><Check aria-hidden="true" />Ready {'·'} {plural(p.summary?.marks ?? 0, 'mark')}</> : view.status ?? (view.ok ? 'Draft' : 'Empty')}
            </span>
          </div>
          <h2 className={`pb-sh-title${view.ghost ? ' pb-ghost' : ''}`} {...shut}>{view.title}</h2>
          <p className="pb-sh-meta" {...shut}>{view.meta}</p>
          <div className="pb-sh-body" {...shut}>
            {view.body !== undefined ? view.body : view.lines.length ? (
              <Lines lines={view.lines} max={p.maxLines} onUnpick={p.onUnpick} locked={phase === 'writing' || !!view.fixedLines} />
            ) : (
              <div className="pb-slot"><Plus aria-hidden="true" />{view.empty}</div>
            )}
          </div>
          <div className="pb-sh-opts" {...shut}>
            {phase === 'idle' && p.error && (
              <p className="pb-op-err" role="alert"><AlertCircle aria-hidden="true" /><span><b>That didn{'’'}t work.</b> {p.error}</span></p>
            )}
            {phase === 'idle' && view.note}
            {phase === 'idle' && view.note === undefined && (
              <>
                <Seg k="style" label="Style" hint={STYLE_HINT[s.style]} items={(['practice', 'exam'] as Style[]).map((v) => [v, STYLE_NAME[v]])} value={s.style} onChange={p.onStyle} />
                <Seg k="count" label="Questions" hint={countHint(s.style, s.count)} items={questionCountChoices(COUNT_STYLE[s.style]).map((n) => [n, String(n)])} value={s.count} onChange={(count) => p.onSet({ count })} />
                {exam ? (
                  <div className="pb-op">
                    <p className="pb-op-h"><span>Answers</span></p>
                    <p className="pb-op-off"><Lock aria-hidden="true" />Exam style sets these, as the real paper does.</p>
                  </div>
                ) : (
                  <Seg k="answers" label="Answers" hint={ANSWER_HINT[s.answers]} wrap items={(Object.keys(ANSWER_NAME) as Answers[]).map((v) => [v, ANSWER_NAME[v]])} value={s.answers} onChange={(answers) => p.onSet({ answers })} />
                )}
                <Seg k="diff" label="Difficulty" hint={DIFF_HINT[s.difficulty]} items={(Object.keys(DIFF_NAME) as Difficulty[]).map((v) => [v, DIFF_NAME[v]])} value={s.difficulty} onChange={(difficulty) => p.onSet({ difficulty })} />
                <Seg<Timer> k="timer" label="Timer" hint={timerHint(s.timer)} items={TIMERS.map((t) => [t, timerName(t)])} value={s.timer} onChange={(timer) => p.onSet({ timer })} />
              </>
            )}
            {phase === 'writing' && (
              <div className="pb-wp pb-in">
                <p className="pb-wp-h">Writing your questions</p>
                <div className="pb-wp-bar" aria-hidden="true"><span className="pb-wp-fill" style={{ transform: `scaleX(${Math.max(0.02, p.progressPct / 100)})` }} /></div>
                <p className="pb-wp-s">{settingsWords(s)}<br />{p.progressMessage}</p>
              </div>
            )}
            {phase === 'ready' && p.summary && (
              <div className="pb-wp pb-in" role="status">
                <p className="pb-wp-h"><Check aria-hidden="true" />Your paper is ready</p>
                <dl className="pb-wp-sum">
                  <div><dt>Questions</dt><dd>{p.summary.questions}{p.summary.parts ? ' with parts' : ''}</dd></div>
                  <div><dt>Marks</dt><dd>{p.summary.marks}</dd></div>
                  <div><dt>{s.timer === 'ai' ? 'Time, about' : 'Time'}</dt><dd>{p.summary.minutes ? `${p.summary.minutes} min` : '—'}</dd></div>
                </dl>
                <p className="pb-wp-s">{settingsWords(s)}</p>
                <button type="button" className="pb-lnk pb-sm" onClick={p.onReopts}>Change the settings</button>
              </div>
            )}
          </div>
          <p className="sr-only" aria-live="polite">{p.announce}</p>
          <div className="pb-sh-foot">
            {p.phone ? (
              <button type="button" className="pb-sh-sum" aria-expanded={p.open} aria-label={p.open ? 'Hide your paper' : 'Show your paper'} onClick={p.onToggle}>
                <span>{sum}</span><ChevronDown className="pb-chv" aria-hidden="true" />
              </button>
            ) : (
              <p className="pb-sh-sum"><span>{sum}</span></p>
            )}
            <button type="button" className="pb-go" data-st={st} data-off={st === 'off' && view.begin ? 'begin' : undefined} aria-disabled={st === 'busy' || st === 'off'} aria-label={goLabel} onClick={p.onGo}>
              <span className="pb-go-l pb-l-create" aria-hidden="true">Create</span>
              <span className="pb-go-l pb-l-busy" aria-hidden="true">Writing{'…'}</span>
              <span className="pb-go-l pb-l-start" aria-hidden="true">Start quiz<ArrowRight /></span>
              <span className="pb-go-l pb-l-begin" aria-hidden="true">Start<ArrowRight /></span>
              <span className="pb-go-l pb-l-continue" aria-hidden="true">Continue<ArrowRight /></span>
            </button>
          </div>
        </article>
      </div>
    </ViewTransition>
  )
})

export default Paper
