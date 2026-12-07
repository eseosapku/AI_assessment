'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ChevronRight, Search } from 'lucide-react'
import { fmtDay, gradeFamily, groupByMonth, searchPapers, sortPapers, subjectColour, type Order, type Paper } from './model'

/** Every paper, searchable and sorted by date, in month groups. A paper opens its results. */
export default function Papers({ papers, today }: { papers: Paper[]; today: number }) {
  const [find, setFind] = useState('')
  const [order, setOrder] = useState<Order>('new')
  const shown = useMemo(() => sortPapers(searchPapers(papers, find), order), [papers, find, order])
  const groups = useMemo(() => groupByMonth(shown, today), [shown, today])

  return (
    <>
      <div className="pg-pp-tools">
        <label className="pg-search">
          <Search className="pg-i" aria-hidden />
          <input
            type="search"
            placeholder="Search by topic or subject"
            aria-label="Search your papers"
            value={find}
            onChange={(e) => setFind(e.target.value)}
          />
        </label>
        <div className="pg-seg" role="group" aria-label="Sort by date">
          <button type="button" aria-pressed={order === 'new'} onClick={() => setOrder('new')}>
            Newest
          </button>
          <button type="button" aria-pressed={order === 'old'} onClick={() => setOrder('old')}>
            Oldest
          </button>
        </div>
        <span className="pg-pp-n" aria-live="polite">
          {shown.length} {shown.length === 1 ? 'paper' : 'papers'}
        </span>
      </div>

      <div className="pg-plist pg-card">
        {!papers.length ? (
          <p className="pg-pp-empty">
            No papers yet. <Link href="/practice" className="pg-link">Take a quiz</Link> and it shows here.
          </p>
        ) : !shown.length ? (
          <p className="pg-pp-empty">No papers match “{find.trim()}”.</p>
        ) : (
          <>
            <div className="pg-ph" aria-hidden>
              <span>Date</span>
              <span>Quiz</span>
              <span>Subject</span>
              <span>Score</span>
              <span>Grade</span>
              <span />
            </div>
            {groups.map((g) => (
              <div key={g.key} role="list" aria-label={g.name}>
                <div className="pg-mh">
                  {g.name}
                  <em>
                    · {g.papers.length} {g.papers.length === 1 ? 'paper' : 'papers'}
                  </em>
                </div>
                {g.papers.map((p) => (
                  <Link key={p.id} role="listitem" className="pg-prow" href={`/results/${p.id}`} title={p.excludedReason ?? undefined}>
                    <span className="pg-d">{fmtDay(p.day)}</span>
                    <span className="pg-q">
                      <b>
                        {p.title}
                        {p.isClass && <span className="pg-tag">Class</span>}
                        {!p.counts && <span className="pg-tag pg-tag-warn">Not counted</span>}
                      </b>
                      <small>
                        <i className="pg-dot" style={{ background: subjectColour(p.subject) }} aria-hidden />
                        {p.subject} · {fmtDay(p.day)}
                      </small>
                    </span>
                    <span className="pg-sj">
                      <i className="pg-dot" style={{ background: subjectColour(p.subject) }} aria-hidden />
                      <span>{p.subject}</span>
                    </span>
                    <span className="pg-sc">{p.pct}%</span>
                    <span className={`pg-grade pg-g-${gradeFamily(p.grade)}`}>{p.grade}</span>
                    <ChevronRight className="pg-i pg-cv" aria-hidden />
                  </Link>
                ))}
              </div>
            ))}
          </>
        )}
      </div>
    </>
  )
}
