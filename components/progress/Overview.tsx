'use client'

import { useEffect, useMemo, useRef } from 'react'
import Link from 'next/link'
import { ArrowDown, ArrowRight, ArrowUp, FileCheck2, Layers, Target } from 'lucide-react'
import { Kana } from '@/components/studylab/kana/Kana'
import {
  LEVEL_WORD,
  PERIOD,
  barsOf,
  fmtDay,
  gapMapSubjectHref,
  needsOf,
  segmentsOf,
  shortSubject,
  statsOf,
  subjectsOf,
  type Change,
  type NextStep,
  type Paper,
  type Period,
  type Topic,
} from './model'

function ChangeLine({ c }: { c: Change }) {
  if (c.kind === 'note') {
    return (
      <div className="pg-st-c">
        <span>{c.text}</span>
      </div>
    )
  }
  if (c.value === 0) {
    return (
      <div className="pg-st-c">
        <b>No change</b>
        <span>vs {c.vs}</span>
      </div>
    )
  }
  const up = c.value > 0
  const Icon = up ? ArrowUp : ArrowDown
  return (
    <div className={`pg-st-c ${up ? 'pg-up' : 'pg-down'}`}>
      <b>
        <Icon className="pg-i" aria-hidden />
        {up ? '+' : '−'}
        {Math.abs(c.value)}
        {c.unit}
      </b>
      <span>vs {c.vs}</span>
    </div>
  )
}

export default function Overview({
  papers,
  subject,
  onSubject,
  period,
  onPeriod,
  topics,
  topicsFailed,
  next,
  today,
}: {
  papers: Paper[]
  subject: string | null
  onSubject: (s: string) => void
  period: Period
  onPeriod: (p: Period) => void
  topics: Topic[]
  topicsFailed: boolean
  next: NextStep
  today: number
}) {
  const chips = useMemo(() => subjectsOf(papers), [papers])
  const s = subject ?? ''
  const stats = useMemo(() => statsOf(papers, s, topics, period, today), [papers, s, topics, period, today])
  const bars = useMemo(() => barsOf(papers, s, period, today), [papers, s, period, today])
  const needs = useMemo(() => needsOf(topics), [topics])
  const mine = useMemo(() => papers.filter((p) => p.subject === s), [papers, s])

  // Keep the chosen subject in view when the chips scroll sideways.
  const chipRow = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const row = chipRow.current
    const on = row?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!row || !on || row.scrollWidth <= row.clientWidth) return
    row.scrollLeft = Math.max(0, on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2)
  }, [subject])

  let lastI = -1
  bars.forEach((b, i) => {
    if (b.value !== null) lastI = i
  })
  const dense = bars.length > 8
  const L = bars.length - 1
  // Dense charts on a phone label every other bar, counted back from the newest so it always has one.
  const alt = (i: number) => (dense && (L - i) % 2 === 1 ? ' pg-alt' : '')
  const cap = PERIOD[period].cap.toLowerCase()

  return (
    <>
      <div className="pg-bar1">
        <div className="pg-chips" role="group" aria-label="Subject" ref={chipRow}>
          {chips.map((c) => (
            <button key={c.name} type="button" className="pg-chip" aria-pressed={c.name === subject} onClick={() => onSubject(c.name)}>
              <i className="pg-dot" style={{ background: c.colour }} aria-hidden />
              {c.name}
            </button>
          ))}
        </div>
        <div className="pg-seg" role="group" aria-label="Time">
          {(['week', 'month', 'term'] as Period[]).map((p) => (
            <button key={p} type="button" aria-pressed={period === p} onClick={() => onPeriod(p)} title={PERIOD[p].cap}>
              {PERIOD[p].label}
            </button>
          ))}
        </div>
      </div>

      <div className="pg-stats" data-tour="progress-overall">
        <div className="pg-stat pg-card">
          <div className="pg-st-l">
            <span className="pg-st-i">
              <Target className="pg-i" aria-hidden />
            </span>
            Average score
          </div>
          <div className="pg-st-n">
            {stats.average === null ? '–' : stats.average}
            {stats.average !== null && <small>%</small>}
          </div>
          <ChangeLine c={stats.averageChange} />
        </div>
        <div className="pg-stat pg-card">
          <div className="pg-st-l">
            <span className="pg-st-i">
              <Layers className="pg-i" aria-hidden />
            </span>
            Topics strong
          </div>
          <div className="pg-st-n">
            {stats.strong === null ? '–' : stats.strong}
            {stats.strong !== null && <small className="pg-of">of {stats.topicCount}</small>}
          </div>
          <ChangeLine c={topicsFailed && stats.strong === null ? { kind: 'note', text: 'Topics didn’t load' } : stats.strongChange} />
        </div>
        <div className="pg-stat pg-card">
          <div className="pg-st-l">
            <span className="pg-st-i">
              <FileCheck2 className="pg-i" aria-hidden />
            </span>
            Quizzes taken
          </div>
          <div className="pg-st-n">{stats.taken}</div>
          <ChangeLine c={stats.takenChange} />
        </div>
      </div>

      <div className="pg-duo">
        <div className="pg-chart pg-card">
          <div className="pg-c-head">
            <h2>Your scores</h2>
            <span className="pg-cap">
              {period === 'week' ? 'Each day' : 'Weekly average'} · {cap}
            </span>
          </div>
          <div className="pg-plot">
            {[100, 75, 50, 25].map((v) => (
              <i key={v} className="pg-gl" style={{ bottom: `${v}%` }} aria-hidden />
            ))}
            <i className="pg-gl pg-base" style={{ bottom: 0 }} aria-hidden />
            <div className="pg-cols" style={{ ['--n' as string]: bars.length }} role="list" aria-label="Your scores">
              {bars.map((b, i) => (
                <div
                  key={b.a}
                  role="listitem"
                  className={`pg-col${b.value === null ? ' pg-empty' : ''}${i === lastI ? ' pg-last' : ''}${alt(i)}`}
                  style={{ ['--h' as string]: `${b.value ?? 0}%`, ['--i' as string]: i }}
                  title={`${b.tip}${b.value !== null ? `: ${b.n} ${b.n === 1 ? 'quiz' : 'quizzes'}, ${b.value}%` : ': no quiz'}`}
                  aria-label={`${b.tip}${b.value !== null ? `: ${b.value}%` : ': no quiz'}`}
                >
                  <i className="pg-b" />
                  {b.value !== null && <span className="pg-v">{b.value}%</span>}
                </div>
              ))}
            </div>
            {lastI < 0 && (
              <div className="pg-ch-empty">
                {!subject
                  ? 'Your scores show here after your first quiz.'
                  : mine.length
                    ? `No ${subject} quizzes in the ${cap}.`
                    : `Your ${subject} scores show here after your first quiz.`}
              </div>
            )}
          </div>
          <div className={`pg-xl${dense ? ' pg-dense' : ''}`} style={{ ['--n' as string]: bars.length }} aria-hidden>
            {bars.map((b, i) => (
              <span key={b.a} className={`${i === L ? 'pg-now' : ''}${alt(i)}`}>
                {dense && i === L ? fmtDay(b.a) : b.label}
              </span>
            ))}
          </div>
        </div>

        <div className="pg-needs pg-card" data-tour="progress-subjects">
          <div className="pg-c-head">
            <h2>Needs work</h2>
            <span className="pg-cap">{needs.startHere ? 'Start here' : needs.tried.length ? 'Weakest first' : ''}</span>
          </div>
          {needs.list.length > 0 ? (
            <ul className="pg-nw">
              {needs.list.map((t) => (
                <li key={t.id}>
                  <span className="pg-t">{t.name}</span>
                  <span className={`pg-s pg-lv-${t.level}`}>
                    <span className={`pg-sbar pg-l-${t.level}`} aria-hidden>
                      {[0, 1, 2, 3, 4].map((i) => (
                        <i key={i} className={i < segmentsOf(t.score) ? 'pg-on' : ''} />
                      ))}
                    </span>
                    {LEVEL_WORD[t.level]}
                  </span>
                  <Link className="pg-pr" href={t.href} aria-label={`Practise ${t.name}`}>
                    Practise <ArrowRight className="pg-i" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="pg-allok">
              {!subject
                ? 'Your topics show here after your first quiz.'
                : topicsFailed
                  ? 'Your topics didn’t load. Gap Maps has them all.'
                  : !topics.length
                    ? `Your ${shortSubject(subject)} quizzes aren’t linked to topics yet.`
                    : `Every ${shortSubject(subject)} topic you’ve tried is strong.`}
            </p>
          )}
          {needs.list.length > 0 && needs.restStrong && subject && (
            <p className="pg-allok">Your other {shortSubject(subject)} topics you’ve tried are strong.</p>
          )}
          <Link className="pg-seeall" href={gapMapSubjectHref(subject)}>
            See all in Gap Maps <ArrowRight className="pg-i" aria-hidden />
          </Link>
        </div>
      </div>

      <div className="pg-next pg-card">
        <span className="pg-kana">
          <Kana size={46} pose={next.firstQuiz ? 'happy' : 'point'} />
        </span>
        <p>
          {next.parts.map((part, i) => (part.bold ? <b key={i}>{part.text}</b> : <span key={i}>{part.text}</span>))}
        </p>
      </div>
    </>
  )
}
