'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ChevronDown, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react'
import { Kana } from '@/components/studylab/kana/Kana'
import { chapterLabel, squareSize, visibleTrays, type RackTray } from '@/lib/studylab/rack'
import { readClosedTrays, writeClosedTrays } from '@/lib/studylab/rack-closed'
import { chapterHref, chapterTileLabel, otherClassLine, type KanaLine, type QuizGroup, type QuizTile, type QuizView } from './model'
import { ChapterTile } from './Tile'
import { calm } from './motion'

export type GapView = 'last' | 'all'

const gapsText = (n: number) => `${n} ${n === 1 ? 'gap' : 'gaps'}`

/** An oak rack of tiles that scrolls sideways with no scrollbar; a mouse gets small chevrons at the ends when it overflows. */
function Row({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [can, setCan] = useState({ l: false, r: false })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => setCan({ l: el.scrollLeft > 4, r: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 })
    measure()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
    ro?.observe(el)
    el.addEventListener('scroll', measure, { passive: true })
    return () => {
      ro?.disconnect()
      el.removeEventListener('scroll', measure)
    }
  }, [])
  const by = (dir: -1 | 1) =>
    ref.current?.scrollBy({ left: dir * Math.max(200, (ref.current?.clientWidth ?? 0) * 0.8), behavior: calm() ? 'auto' : 'smooth' })
  return (
    <div className="gm-roww">
      <div ref={ref} className="gm-row">
        <div className="gm-run">
          <i className="gm-board" aria-hidden="true"><i className="gm-rail" /></i>
          {children}
        </div>
      </div>
      {can.l && <button type="button" tabIndex={-1} aria-hidden="true" className="gm-sc l" onClick={() => by(-1)}><ChevronLeft /></button>}
      {can.r && <button type="button" tabIndex={-1} aria-hidden="true" className="gm-sc r" onClick={() => by(1)}><ChevronRight /></button>}
    </div>
  )
}

/** The aria name of one quiz's tile: what it is, and this quiz's gaps in it. */
function quizTileName(t: QuizTile): string {
  const gaps = t.sections.filter((s) => s.band === 'gap').map((s) => s.name)
  if (t.state === 'gap' && !t.whole && gaps.length) return `${t.chapter.name}, ${gapsText(gaps.length)}: ${gaps.join(', ')}`
  if (t.state === 'gap') return `${t.chapter.name}, a gap`
  return chapterLabel({ ...t.chapter, state: t.state })
}

function LastQuiz({ view, dropped, visible }: { view: QuizView; dropped: number[]; visible: boolean }) {
  const one = (g: QuizGroup) => (
    <>
      <div className="gm-subj">
        <div className="gm-subj-h">
          <span className="gm-subj-t">
            <h2 className="gm-subj-n">{g.subject}</h2>
            {g.level && <span className="gm-subj-l">{g.level}</span>}
          </span>
        </div>
        {/* one square per section this quiz asked about */}
        <div className="gm-sq" aria-hidden="true">
          {g.tiles.flatMap((t) => (t.whole && t.chapter.wholeChapter ? [t.chapter.wholeChapter.band] : t.sections.map((x) => x.band))).map((b, i) => <i key={i} className={b} />)}
        </div>
        <div className="gm-cnt">
          {g.gapCount > 0 && <b>{gapsText(g.gapCount)}</b>}
        </div>
      </div>
      <Row>
        {g.tiles.map((t) => (
          <ChapterTile
            key={t.chapter.topicId}
            chapter={t.chapter}
            subject={g.subject}
            state={t.state}
            label={t.label}
            href={t.href}
            ariaLabel={quizTileName(t)}
            dropped={dropped.includes(t.chapter.topicId)}
            visible={visible}
          />
        ))}
      </Row>
    </>
  )
  return (
    <div className="gm-trays">
      {view.groups.map((g, i) => {
        const name = `${g.subject}${g.level ? `, ${g.level}` : ''}${g.gapCount ? `, ${gapsText(g.gapCount)}` : ''}`
        // The tour's anchor, written out so the tour test can find it.
        return i === 0 ? (
          <section key={g.key} className="gm-tray gm-grp" aria-label={name} data-tour="gapmap-legend">{one(g)}</section>
        ) : (
          <section key={g.key} className="gm-tray gm-grp" aria-label={name}>{one(g)}</section>
        )
      })}
    </div>
  )
}

function AllSubjects({
  userId,
  trays,
  other,
  dropped,
  focusTrayKey,
  visible,
}: {
  userId: string
  trays: RackTray[]
  other: { count: number; average: number | null } | null
  dropped: number[]
  focusTrayKey: string | null
  visible: boolean
}) {
  const [showAll, setShowAll] = useState(false)
  const [closed, setClosed] = useState<string[]>(() => readClosedTrays(userId))
  const { shown, hidden } = visibleTrays(trays, showAll)
  const root = useRef<HTMLDivElement>(null)

  // A tray with a tile about to drop, or one a link points at, opens so the student sees it (not saved).
  useEffect(() => {
    const keys = new Set<string>()
    if (focusTrayKey) keys.add(focusTrayKey)
    for (const t of trays) if (t.chapters.some((c) => dropped.includes(c.topicId))) keys.add(t.key)
    if (keys.size === 0) return
    setClosed((c) => (c.some((k) => keys.has(k)) ? c.filter((k) => !keys.has(k)) : c))
  }, [focusTrayKey, dropped, trays])

  useEffect(() => {
    if (!focusTrayKey || !visible) return
    if (!shown.some((t) => t.key === focusTrayKey)) {
      setShowAll(true)
      return
    }
    const el = Array.from(root.current?.querySelectorAll<HTMLElement>('[data-tray-key]') ?? []).find((n) => n.dataset.trayKey === focusTrayKey)
    el?.scrollIntoView({ block: 'start' })
  }, [focusTrayKey, shown, visible])

  const setOpen = (key: string, open: boolean) => {
    const next = open ? closed.filter((k) => k !== key) : closed.includes(key) ? closed : [...closed, key]
    setClosed(next)
    writeClosedTrays(userId, next)
  }

  return (
    <div ref={root} className="gm-trays">
      {shown.map((tray, ti) => {
        const open = !closed.includes(tray.key)
        const full = `${tray.subject}${tray.level ? `, ${tray.level}` : ''}`
        const level = tray.level
        const inner = (
          <>
            <div className="gm-subj">
              <button
                type="button"
                className="gm-subj-h"
                aria-expanded={open}
                aria-label={`${open ? 'Close' : 'Open'} ${full}${tray.gapCount ? `, ${gapsText(tray.gapCount)}` : ''}`}
                onClick={() => setOpen(tray.key, !open)}
              >
                <span className="gm-subj-t">
                  <span className="gm-subj-n">{tray.subject}</span>
                  {level && <span className="gm-subj-l">{level}</span>}
                  {!open && tray.gapCount > 0 && <b className="gm-gn">{gapsText(tray.gapCount)}</b>}
                </span>
                <ChevronDown className="gm-chev" aria-hidden="true" />
              </button>
              {open && (
                <div className="gm-sq" style={{ '--sq': `${squareSize(tray.squares.length)}px` } as React.CSSProperties} aria-hidden="true">
                  {tray.squares.map((b, i) => <i key={i} className={b} />)}
                </div>
              )}
              {open && (
                <div className="gm-cnt">
                  <span>{tray.triedCount} of {tray.totalCount} tried</span>
                  {tray.gapCount > 0 && <b>{gapsText(tray.gapCount)}</b>}
                </div>
              )}
            </div>
            {open && (
              <Row>
                {tray.chapters.map((c) => (
                  <ChapterTile
                    key={c.topicId}
                    chapter={c}
                    subject={tray.subject}
                    state={c.state}
                    label={chapterTileLabel(c)}
                    href={chapterHref(c.topicId)}
                    ariaLabel={chapterLabel(c)}
                    dropped={dropped.includes(c.topicId)}
                    visible={visible}
                  />
                ))}
              </Row>
            )}
          </>
        )
        const cls = `gm-tray${open ? '' : ' shut'}`
        // The tour's anchor, written out so the tour test can find it.
        return ti === 0 ? (
          <section key={tray.key} className={cls} data-tray-key={tray.key} aria-label={full} data-tour="gapmap-legend">{inner}</section>
        ) : (
          <section key={tray.key} className={cls} data-tray-key={tray.key} aria-label={full}>{inner}</section>
        )
      })}

      {hidden > 0 && (
        <button type="button" className="gm-more" onClick={() => setShowAll(true)}>Show all subjects</button>
      )}
      {other && other.count > 0 && (
        <p className="gm-quiet">
          {other.count} {other.count === 1 ? 'quiz' : 'quizzes'} not on a chapter{other.average !== null ? `, average ${other.average}%` : ''}
        </p>
      )}
    </div>
  )
}

export function GapHome({
  userId,
  trays,
  other,
  otherClass = null,
  showOther = false,
  onShowOther,
  classLoading = false,
  emptyFor = null,
  view,
  onView,
  quiz,
  waiting = false,
  quizTab = 'Last quiz',
  kana,
  droppedTopicIds,
  focusTrayKey,
  visible = true,
}: {
  userId: string
  trays: RackTray[]
  other: { count: number; average: number | null } | null
  /** Results on other classes' books, summed up; null when there are none or the page shows everything. */
  otherClass?: { label: string; count: number }[] | null
  /** Showing those other trays, read-only. */
  showOther?: boolean
  onShowOther?: (v: boolean) => void
  /** The saved class's books have not answered yet: All subjects waits. */
  classLoading?: boolean
  /** The saved class's label when it has books but the student has no results on them; null otherwise. */
  emptyFor?: string | null
  view: GapView
  onView: (v: GapView) => void
  /** One quiz's gaps; null when the student's last quiz is on no chapter (then there is no Last quiz view). */
  quiz: QuizView | null
  /** A just-finished quiz's result is still being saved: its gaps are on their way. */
  waiting?: boolean
  /** "Last quiz", or "This quiz" when a link opened an older one. */
  quizTab?: string
  kana: KanaLine
  droppedTopicIds: number[]
  focusTrayKey: string | null
  /** False while a chapter is open: this page stays mounted so its scroll and folds survive. */
  visible?: boolean
}) {
  const hasQuiz = !!quiz || waiting
  const showing: GapView = hasQuiz ? view : 'all'
  return (
    <div className="gm-home" hidden={!visible}>
      <div className="gm-head">
        <h1>Gap Maps</h1>
        {hasQuiz && (
          <div className="gm-switch" role="tablist" aria-label="Which gaps">
            <button type="button" role="tab" aria-selected={showing === 'last'} aria-controls="gm-panel" onClick={() => onView('last')}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l4 4v14H7z" /><path d="M14 3v4h4" /><path d="m10 14 2 2 3.5-4" /></svg>
              {quizTab}
            </button>
            <button type="button" role="tab" aria-selected={showing === 'all'} aria-controls="gm-panel" onClick={() => onView('all')}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="2" /><rect x="13" y="4" width="7" height="7" rx="2" /><rect x="4" y="13" width="7" height="7" rx="2" /><rect x="13" y="13" width="7" height="7" rx="2" /></svg>
              All subjects
            </button>
          </div>
        )}
      </div>

      <div className="gm-wall">
        <section className="gm-hero" aria-label="Kana">
          <div className="gm-niche" aria-hidden="true"><i className="a" /><i className="b" /><i className="c" /></div>
          <div className="gm-kspot" aria-hidden="true"><Kana pose={kana.pose} size={150} outfit="tilesetter" /></div>
          <div className="gm-bub gm-kana">
            <p>{kana.before}<b>{kana.strong}</b>{kana.after}</p>
            {kana.action && <Link href={kana.action.href} className="gm-go" prefetch={false}>{kana.action.label}</Link>}
          </div>
          <div className="gm-bench" aria-hidden="true">
            {['#2C9BD6', '#27A697', '#E9B44C', '#8C6AD9', '#E07A6B'].map((c, i) => (
              <i key={c} className="gm-hg" style={{ left: `${((16 + i * 35) / 324) * 100}%`, '--c': c } as React.CSSProperties} />
            ))}
          </div>
          <div className="gm-plank" aria-hidden="true"><i className="gm-brk l" /><i className="gm-brk r" /></div>
        </section>

        <div id="gm-panel" role={hasQuiz ? 'tabpanel' : undefined}>
          {showing === 'last' && waiting ? (
            <div className="gm-wait" aria-busy="true"><Loader2 className="gm-spin" aria-hidden="true" /><span className="sr-only">Saving your quiz</span></div>
          ) : showing === 'last' && quiz ? (
            <LastQuiz view={quiz} dropped={droppedTopicIds} visible={visible} />
          ) : classLoading ? (
            <div className="gm-wait" aria-busy="true"><Loader2 className="gm-spin" aria-hidden="true" /><span className="sr-only">Finding your books</span></div>
          ) : (
            <>
              {emptyFor && trays.length === 0 && (
                <p className="gm-quiet gm-oc">
                  No quizzes in {emptyFor} yet. <Link href="/practice" className="gm-oc-b" prefetch={false}>Go to Practice</Link>
                </p>
              )}
              {showOther && (
                <p className="gm-quiet gm-oc" role="status">
                  Results from your other classes.{' '}
                  <button type="button" className="gm-oc-b" onClick={() => onShowOther?.(false)}>Back to my class</button>
                </p>
              )}
              <AllSubjects userId={userId} trays={trays} other={other} dropped={droppedTopicIds} focusTrayKey={focusTrayKey} visible={visible} />
              {!showOther && otherClass && otherClass.length > 0 && (
                <p className="gm-quiet gm-oc">
                  {otherClassLine(otherClass)} <span aria-hidden="true">&middot;</span>{' '}
                  <button type="button" className="gm-oc-b" onClick={() => onShowOther?.(true)}>View</button>
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
