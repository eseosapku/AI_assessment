'use client'

import { Fragment, useEffect, useId, useMemo, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import type { RackTray } from '@/lib/studylab/rack'
import {
  GRADE_BOUNDARIES,
  fmtDay,
  fmtDayYear,
  gradeFamily,
  gradeOf,
  ofType,
  paperLevel,
  sheetOf,
  spanLabel,
  subjectColour,
  topicsOf,
  weekdayOf,
  weeksOf,
  type Order,
  type Paper,
  type PaperType,
} from './model'

export interface ReportStudent {
  name: string
  firstName: string
  className: string
  studentId: string
  gender?: unknown
}

const SCALE = GRADE_BOUNDARIES.map((b, i) => {
  const upper = i === 0 ? 100 : GRADE_BOUNDARIES[i - 1].min - 1
  return { grade: b.grade, range: b.min === 0 ? `below ${GRADE_BOUNDARIES[i - 1]?.min ?? 50}%` : `${b.min}–${upper}%` }
})

/** The StudySquare mark. Its own gradient id: a shared one goes blank when the first copy is hidden (the side menu on a phone). */
function Mark() {
  const id = `pg-mark-${useId().replace(/:/g, '')}`
  return (
    <svg viewBox="0 0 40 40" width="28" height="28" aria-hidden>
      <defs>
        <linearGradient id={id} x1="2" y1="2" x2="38" y2="38" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2ACBF2" />
          <stop offset="1" stopColor="#0C86CE" />
        </linearGradient>
      </defs>
      <rect x="1.5" y="1.5" width="37" height="37" rx="11" fill={`url(#${id})`} />
      <g fill="#fff">
        <rect x="10.5" y="10.5" width="8" height="8" rx="2.4" fillOpacity="0.96" />
        <rect x="21.5" y="10.5" width="8" height="8" rx="2.4" fillOpacity="0.5" />
        <rect x="10.5" y="21.5" width="8" height="8" rx="2.4" fillOpacity="0.5" />
        <rect x="21.5" y="21.5" width="8" height="8" rx="2.4" fillOpacity="0.96" />
      </g>
    </svg>
  )
}

/**
 * Pick the quizzes, see the card as it will print, save it. Sorted by date and
 * filtered by type (quizzes or class work); quizzes by week first, then the
 * subjects, the next steps and the grade scale on the last page.
 */
export default function ReportCard({
  papers,
  trays,
  today,
  student,
  onCount,
}: {
  papers: Paper[]
  trays: RackTray[] | null
  today: number
  student: ReportStudent
  onCount: (n: number) => void
}) {
  const [order, setOrder] = useState<Order>('new')
  const [type, setType] = useState<PaperType>('all')
  const shown = useMemo(() => ofType(papers, type), [papers, type])
  const weeks = useMemo(() => weeksOf(shown, order), [shown, order])
  const [sel, setSel] = useState<Set<string>>(() => new Set(papers.map((p) => p.id)))
  const [open, setOpen] = useState<Set<string>>(() => new Set(weeksOf(papers).slice(0, 2).map((w) => w.key)))
  // Wide: the picker sits beside the card, open. Narrow: it folds above it.
  const [pickerOpen, setPickerOpen] = useState(true)
  const gridRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const root = gridRef.current?.closest('.pg-root')
    setPickerOpen(!root || root.clientWidth > 880)
  }, [])

  // Everything of the chosen type starts on the card; the newest two weeks start open.
  const chooseType = (t: PaperType) => {
    setType(t)
    const list = ofType(papers, t)
    setSel(new Set(list.map((p) => p.id)))
    setOpen(new Set(weeksOf(list).slice(0, 2).map((w) => w.key)))
  }

  const selected = useMemo(() => shown.filter((p) => sel.has(p.id)), [shown, sel])
  useEffect(() => onCount(selected.length), [selected.length, onCount])
  const sheet = useMemo(
    () =>
      sheetOf(selected, {
        firstName: student.firstName,
        gender: student.gender,
        topicsFor: (s) => topicsOf(trays, s),
      }),
    [selected, student.firstName, student.gender, trays],
  )
  const sheetWeeks = useMemo(() => weeksOf(selected, order), [selected, order])

  const toggle = (ids: string[], on: boolean) =>
    setSel((prev) => {
      const next = new Set(prev)
      for (const id of ids) {
        if (on) next.add(id)
        else next.delete(id)
      }
      return next
    })
  const fold = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const meta = [student.className ? `Class ${student.className}` : '', student.studentId ? `ID ${student.studentId}` : ''].filter(Boolean)

  return (
    <div className="pg-rc-grid" ref={gridRef}>
      <aside className="pg-pick pg-card" aria-label="Choose quizzes">
        <details className="pg-pk-d" open={pickerOpen} onToggle={(e) => setPickerOpen((e.target as HTMLDetailsElement).open)}>
          <summary>
            Choose quizzes
            <em>
              {selected.length} of {shown.length}
            </em>
            <ChevronDown className="pg-i" aria-hidden />
          </summary>
          <div className="pg-pk-in">
            <div className="pg-pk-row">
              <span className="pg-pk-lab">Sort</span>
              <div className="pg-seg" role="group" aria-label="Sort by date">
                <button type="button" aria-pressed={order === 'new'} onClick={() => setOrder('new')}>
                  Newest
                </button>
                <button type="button" aria-pressed={order === 'old'} onClick={() => setOrder('old')}>
                  Oldest
                </button>
              </div>
            </div>
            <div className="pg-pk-row">
              <span className="pg-pk-lab">Type</span>
              <div className="pg-seg" role="group" aria-label="Type">
                {(
                  [
                    ['all', 'All'],
                    ['quiz', 'Quizzes'],
                    ['class', 'Class work'],
                  ] as [PaperType, string][]
                ).map(([k, label]) => (
                  <button key={k} type="button" aria-pressed={type === k} onClick={() => chooseType(k)}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="pg-pk-h">
              <b>On the card</b>
              <span>
                {selected.length} of {shown.length}
              </span>
              <button type="button" onClick={() => toggle(shown.map((p) => p.id), true)}>
                All
              </button>
              <button type="button" onClick={() => toggle(shown.map((p) => p.id), false)}>
                None
              </button>
            </div>
            {weeks.length === 0 ? (
              <p className="pg-pk-none">
                {papers.length ? (type === 'class' ? 'No class work yet.' : 'No quizzes of this type yet.') : 'No quizzes yet.'}
              </p>
            ) : (
              <div className="pg-weeks">
                {weeks.map((w) => {
                  const on = w.papers.filter((p) => sel.has(p.id)).length
                  const all = on === w.papers.length
                  const mixed = on > 0 && !all
                  const isOpen = open.has(w.key)
                  return (
                    <div key={w.key} className={`pg-wk${isOpen ? ' pg-open' : ''}`}>
                      <div className="pg-wk-h">
                        <button
                          type="button"
                          className={`pg-cb${all ? ' pg-on' : ''}${mixed ? ' pg-mid' : ''}`}
                          role="checkbox"
                          aria-checked={mixed ? 'mixed' : all}
                          aria-label={`Every quiz in ${w.label}`}
                          onClick={() => toggle(w.papers.map((p) => p.id), !all)}
                        />
                        <button type="button" className="pg-wk-t" aria-expanded={isOpen} onClick={() => fold(w.key)}>
                          <span>{w.label}</span>
                          <em>
                            {w.papers.length} {w.papers.length === 1 ? 'quiz' : 'quizzes'}
                          </em>
                          <ChevronDown className="pg-i" aria-hidden />
                        </button>
                      </div>
                      {isOpen && (
                        <ul>
                          {w.papers.map((p) => (
                            <li key={p.id}>
                              <button
                                type="button"
                                className={`pg-cb${sel.has(p.id) ? ' pg-on' : ''}`}
                                role="checkbox"
                                aria-checked={sel.has(p.id)}
                                aria-label={`${p.title}, ${weekdayOf(p.day)} ${fmtDay(p.day)}`}
                                onClick={() => toggle([p.id], !sel.has(p.id))}
                              />
                              <span className="pg-wq">
                                <b>{p.title}</b>
                                <em>
                                  <i className="pg-dot" style={{ background: subjectColour(p.subject) }} aria-hidden />
                                  {p.subject} · {weekdayOf(p.day)} {fmtDay(p.day)}
                                </em>
                              </span>
                              <span className={`pg-wg pg-lv-${paperLevel(p.pct)}`}>{p.pct}%</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </details>
      </aside>

      <article className="pg-sheet pg-card" aria-label="Report card preview">
        <header className="pg-sh-h">
          <div className="pg-sh-brand">
            <Mark />
            <span>StudySquare · Report card</span>
          </div>
          <span className="pg-sh-made">Made {fmtDayYear(today)}</span>
        </header>
        <h2 className="pg-sh-name">{student.name}</h2>
        {!sheet ? (
          <>
            {meta.length > 0 && <p className="pg-sh-meta">{meta.join(' · ')}</p>}
            <div className="pg-sh-empty">
              {papers.length
                ? 'Nothing on the card yet. Tick the quizzes you want, or press All.'
                : 'A report card is built from the quizzes you finish. Take one and it fills in here.'}
            </div>
          </>
        ) : (
          <>
            <p className="pg-sh-meta">
              {[...meta, spanLabel(sheet.first, sheet.last), `${sheet.count} ${sheet.count === 1 ? 'quiz' : 'quizzes'}`].join(' · ')}
            </p>
            <div className="pg-sh-sum">
              <span className={`pg-grade pg-g-${gradeFamily(sheet.grade)}`}>{sheet.grade ?? '–'}</span>
              <div>
                <b>{sheet.average === null ? '–' : `${sheet.average}%`}</b>
                <span>Average score</span>
              </div>
              {sheet.trend && (
                <p>
                  {sheet.trend.to >= sheet.trend.from ? 'Up' : 'Down'} from {sheet.trend.from}% in the first four weeks to {sheet.trend.to}% in the last four.
                </p>
              )}
            </div>

            <section className="pg-sh-sec">
              <h4>Quizzes, week by week</h4>
              <table className="pg-sh-t pg-sh-log">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Quiz</th>
                    <th>Subject</th>
                    <th>Score</th>
                    <th>Grade</th>
                  </tr>
                </thead>
                {sheetWeeks.map((w) => (
                  <tbody key={w.key}>
                    <tr className="pg-wkr">
                      <th colSpan={5}>Week of {w.label}</th>
                    </tr>
                    {w.papers.map((p) => (
                      <tr key={p.id}>
                        <td>{fmtDay(p.day)}</td>
                        <td className="pg-qt">{p.title}</td>
                        <td>
                          <i className="pg-dot" style={{ background: subjectColour(p.subject) }} aria-hidden />
                          {p.subject}
                        </td>
                        <td>
                          {p.pct}%{!p.counts && <small>Not counted</small>}
                        </td>
                        <td>
                          <span className={`pg-grade pg-g-${gradeFamily(p.grade)}`}>{p.grade}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                ))}
              </table>
            </section>

            <div className="pg-pgb" aria-hidden>
              Last page
            </div>
            <div className="pg-sh-last">
              {sheet.subjects.length > 0 && (
                <section className="pg-sh-sec">
                  <h4>By subject</h4>
                  <table className="pg-sh-t pg-sh-subj">
                    <thead>
                      <tr>
                        <th>Subject</th>
                        <th>Quizzes</th>
                        <th>Average</th>
                        <th>Grade</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...sheet.subjects].sort((a, b) => b.average - a.average || a.name.localeCompare(b.name)).map((s) => (
                        <tr key={s.name}>
                          <td className="pg-qt">
                            <i className="pg-dot" style={{ background: subjectColour(s.name) }} aria-hidden />
                            {s.name}
                          </td>
                          <td>{s.count}</td>
                          <td>{s.average}%</td>
                          <td>
                            <span className={`pg-grade pg-g-${gradeFamily(gradeOf(s.average))}`}>{gradeOf(s.average)}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              )}
              <section className="pg-sh-sec pg-sh-next">
                <div>
                  <h4>Next steps for {student.firstName}</h4>
                  <ul>
                    {sheet.nextSteps.map((n, i) => (
                      <li key={i}>
                        {n.parts.map((part, j) => (
                          <Fragment key={j}>{part.bold ? <b>{part.text}</b> : part.text}</Fragment>
                        ))}
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4>At home</h4>
                  <ul>
                    {sheet.atHome.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </div>
              </section>
              <section className="pg-sh-sec">
                <h4>Grade scale</h4>
                <div className="pg-scale">
                  {SCALE.map((s) => (
                    <span key={s.grade}>
                      <span className={`pg-grade pg-g-${gradeFamily(s.grade)}`}>{s.grade}</span>
                      {s.range}
                    </span>
                  ))}
                </div>
              </section>
              <footer className="pg-sh-sign">
                <span>Seen by a parent or guardian</span>
                <i />
                <span>Date</span>
                <i className="pg-d" />
              </footer>
            </div>
          </>
        )}
      </article>
    </div>
  )
}
