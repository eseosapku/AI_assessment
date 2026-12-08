'use client'

import { forwardRef, Fragment, useCallback, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Check, LayoutGrid, Shuffle } from 'lucide-react'
import type { CatalogBook, CatalogChapter } from '@/lib/hooks/usePracticeCatalog'
import { partsLine, type PaperLine } from '@/lib/practice/paper'
import { calm } from '@/components/studylab/gapmap/motion'
import { familyFor } from '@/lib/studylab/subjectFamily'
import { ChapterCard } from './Tiles'
import { bookChipLabel, bookLabel, gapsFirst, plural, type Hit, type Subject } from './model'

export type PartsInfo = { loading: boolean; parts: { id: number; name: string }[] }
const EASE = 'cubic-bezier(.2,.8,.2,1)'

/** The largest tile that still fits the book on screen, from the grid's own size (the mockup's tileFit). */
function tileFit(grid: HTMLElement, n: number): number | null {
  if (window.innerWidth <= 900 || n === 0) return null
  const W = grid.clientWidth
  const H = grid.clientHeight - 30
  for (const tg of [140, 130, 120, 112]) {
    const cols = Math.max(1, Math.floor((W - 8) / (tg + 42)))
    if (Math.ceil(n / cols) * (tg + 96) <= H) return tg
  }
  return null
}

export default function ChapterGrid({
  subject, book, onBook, query, hits, onClearQuery, onTypeTopic, sort, onSort, onMix,
  lines, openId, parts, onPick, onPart, onUnpick, onDone,
}: {
  subject: Subject
  book: CatalogBook
  onBook: (bookId: number) => void
  query: string
  hits: Hit[]
  onClearQuery: () => void
  onTypeTopic: () => void
  sort: boolean
  onSort: () => void
  onMix: () => void
  lines: PaperLine[]
  openId: number | null
  parts: Map<number, PartsInfo>
  onPick: (book: CatalogBook, chapter: CatalogChapter, el: HTMLElement) => void
  onPart: (chapterId: number, partId: number | null) => void
  onUnpick: (chapterId: number) => void
  onDone: () => void
}) {
  const searching = query.trim().length > 0
  const list: { book: CatalogBook; chapter: CatalogChapter }[] = searching
    ? hits
    : (sort ? gapsFirst(book.chapters) : book.chapters).map((chapter) => ({ book, chapter }))
  const onPaper = new Map(lines.map((l) => [l.chapterId, l]))
  const gaps = book.chapters.filter((c) => c.gap).length
  const tested = book.chapters.some((c) => c.label)
  const family = familyFor(subject.name).name

  const gridRef = useRef<HTMLDivElement>(null)
  const rowRef = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState<number | null>(null)
  const [cols, setCols] = useState(1)

  // Columns and tile size follow the grid's own box.
  const measure = useCallback(() => {
    const g = gridRef.current
    if (!g) return
    const tg = searching ? null : tileFit(g, list.length)
    setFit((f) => (f === tg ? f : tg))
    const n = getComputedStyle(g).gridTemplateColumns.split(' ').filter(Boolean).length || 1
    setCols((c) => (c === n ? c : n))
  }, [searching, list.length])
  useLayoutEffect(() => {
    measure()
    const g = gridRef.current
    if (!g || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(g)
    return () => ro.disconnect()
  }, [measure])
  useLayoutEffect(measure, [fit, measure])

  // Where the parts row goes: after the last tile on the tapped tile's line.
  const openLine = openId !== null ? onPaper.get(openId) ?? null : null
  const openIdx = !searching && openLine ? list.findIndex((x) => x.chapter.id === openId) : -1
  const rowAfter = openIdx < 0 ? -1 : Math.min(list.length - 1, Math.floor(openIdx / cols) * cols + cols - 1)

  // The tiles below an opening or closing row slide to their new place (transform only), so nothing jumps.
  const tops = useRef(new Map<string, number>())
  const listKey = `${book.id}|${sort}|${query}`
  const last = useRef({ openId, listKey })
  useLayoutEffect(() => {
    const g = gridRef.current
    if (!g) return
    const moved = last.current.openId !== openId && last.current.listKey === listKey
    last.current = { openId, listKey }
    const next = new Map<string, number>()
    const lo = g.scrollTop - 200
    const hi = g.scrollTop + g.clientHeight + 200
    const still = calm()
    g.querySelectorAll<HTMLElement>('.pb-tc').forEach((el) => {
      const k = el.dataset.chapter ?? ''
      const t = el.offsetTop
      next.set(k, t)
      const before = tops.current.get(k)
      if (moved && !still && before !== undefined && before !== t && t > lo && t < hi) {
        el.animate([{ transform: `translateY(${before - t}px)` }, { transform: 'none' }], { duration: 260, easing: EASE })
      }
    })
    tops.current = next
    const row = rowRef.current
    if (!row || !moved) return
    const tile = g.querySelector<HTMLElement>(`.pb-tc[data-chapter="${openId}"]`)
    if (tile) row.style.setProperty('--cx', `${tile.offsetLeft - row.offsetLeft + tile.offsetWidth / 2}px`)
    if (!still) row.animate([{ opacity: 0, transform: 'translateY(-14px)' }, { opacity: 1, transform: 'none' }], { duration: 220, delay: 80, easing: EASE, fill: 'backwards' })
    // Keep the opened row in view without a jump of the whole page.
    if (window.innerWidth > 900) {
      const gr = g.getBoundingClientRect()
      const rr = row.getBoundingClientRect()
      if (rr.bottom > gr.bottom) g.scrollBy({ top: Math.min(rr.bottom - gr.bottom + 16, rr.top - gr.top - 120), behavior: still ? 'auto' : 'smooth' })
    } else {
      row.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' })
    }
  }, [openId, listKey, cols])
  // The caret follows its tile when the columns change.
  useLayoutEffect(() => {
    const g = gridRef.current
    const row = rowRef.current
    const tile = g?.querySelector<HTMLElement>(`.pb-tc[data-chapter="${openId}"]`)
    if (row && tile) row.style.setProperty('--cx', `${tile.offsetLeft - row.offsetLeft + tile.offsetWidth / 2}px`)
  }, [cols, fit, openId])

  const gridStyle = fit ? ({ '--tg': `${fit}px`, '--cw': `${fit + 34}px` } as CSSProperties) : undefined
  const many = subject.books.length > 1
  const quiet = bookLabel(book)

  return (
    <>
      <div className="pb-th">
        {searching ? (
          <>
            <div className="pb-tht">
              <h2>Results for {'“'}{query.trim()}{'”'}</h2>
              <span className="pb-cnt">{hits.length ? `${plural(hits.length, 'match', 'matches')} in all your books` : 'nothing in your books'}</span>
            </div>
            <div className="pb-tha"><button type="button" className="pb-lnk" onClick={onClearQuery}>Clear</button></div>
          </>
        ) : (
          <>
            <div className="pb-tht">
              <h2>{subject.name}</h2>
              {many ? (
                <span className="pb-bks" role="group" aria-label="Book">
                  {subject.books.map((b) => (
                    <button key={b.id} type="button" className="pb-bk" aria-pressed={b.id === book.id} onClick={() => onBook(b.id)}>{bookChipLabel(b)}</button>
                  ))}
                </span>
              ) : quiet ? <span className="pb-bk1">{quiet}</span> : null}
              <span className="pb-cnt">
                {plural(book.chapters.length, 'chapter')}
                {gaps ? <> {'·'} <em>{plural(gaps, 'gap')}</em></> : tested ? '' : ` · not tested yet`}
              </span>
            </div>
            {gaps > 0 && (
              <div className="pb-tha">
                <button type="button" className="pb-sort" aria-pressed={sort} onClick={onSort}><LayoutGrid aria-hidden="true" />Gaps first</button>
                <button type="button" className="pb-mixb" onClick={onMix}><Shuffle aria-hidden="true" />Mix my gaps</button>
              </div>
            )}
          </>
        )}
      </div>
      <div className="pb-gwrap">
        <div ref={gridRef} className="pb-grid" role="group" aria-label="Chapters" style={gridStyle}>
          {searching && hits.length === 0 && (
            <div className="pb-none">
              <b>Nothing called that in your books.</b>
              <span>Try <button type="button" className="pb-lnk" onClick={onTypeTopic}>Type a topic</button>, which takes any topic.</span>
            </div>
          )}
          {list.map(({ book: b, chapter }, i) => {
            const line = onPaper.get(chapter.id)
            const fam = searching ? familyFor(b.subject).name : family
            return (
              <Fragment key={`${b.id}:${chapter.id}`}>
                <ChapterCard
                  chapter={chapter}
                  family={fam}
                  pressed={!!line}
                  open={openId === chapter.id && !searching}
                  partsText={line ? partsLine(line) : ''}
                  kicker={searching ? b.subject : undefined}
                  onPick={(el) => onPick(b, chapter, el)}
                />
                {i === rowAfter && openLine && (
                  <PartsRow ref={rowRef} line={openLine} family={family} info={parts.get(openLine.chapterId)} onPart={onPart} onUnpick={onUnpick} onDone={onDone} />
                )}
              </Fragment>
            )
          })}
        </div>
      </div>
    </>
  )
}

/** A chapter's parts, in a row under its line of tiles: the whole chapter, or the parts ticked. */
const PartsRow = forwardRef<HTMLDivElement, {
  line: PaperLine
  family: string
  info: PartsInfo | undefined
  onPart: (chapterId: number, partId: number | null) => void
  onUnpick: (chapterId: number) => void
  onDone: () => void
}>(function PartsRow({ line, family, info, onPart, onUnpick, onDone }, ref) {
  const list = info?.parts ?? []
  const n = list.length
  const picked = new Set(line.parts === 'whole' ? [] : line.parts.map((p) => p.id))
  const lead = n ? `${plural(n, 'part')} · pick some, or keep it whole` : info?.loading !== false ? 'Finding its parts…' : 'No smaller parts in this book'
  return (
    <div ref={ref} className={`pb-prow pb-f-${family}`} role="region" aria-label={`Parts of ${line.chapterName}`}>
      <span className="pb-caret" aria-hidden="true" />
      <div className="pb-pin">
        <div className="pb-pk" style={n ? undefined : { marginBottom: 0 }}>
          <p className="pb-pk-t"><b>{line.chapterName}</b><span>{lead}</span></p>
          <div className="pb-pk-a">
            <button type="button" className="pb-lnk pb-sm" onClick={() => onUnpick(line.chapterId)}>Take it off</button>
            <button type="button" className="pb-done" onClick={onDone}>Done</button>
          </div>
        </div>
        {n > 0 && (
          <div className="pb-pgrid" role="group" aria-label={`Parts of ${line.chapterName}`}>
            <button type="button" className="pb-pt pb-whole" aria-pressed={picked.size === 0} onClick={() => onPart(line.chapterId, null)}>
              <i aria-hidden="true"><Check /></i><span>Whole chapter</span>
            </button>
            {list.map((p) => (
              <button key={p.id} type="button" className="pb-pt" aria-pressed={picked.has(p.id)} onClick={() => onPart(line.chapterId, p.id)}>
                <i aria-hidden="true"><Check /></i><span>{p.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
})
