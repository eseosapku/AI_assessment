'use client'

import { useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { ArrowRightToLine, BookOpen, ChevronRight, Clock, LayoutGrid, Loader2, Search, X } from 'lucide-react'
import { matchesSearch, placeOf, stepWords, unshout, type HubLesson } from '@/lib/studylab/hubLessons'
import type { PersonaSnapshot, WeakArea } from '@/lib/studylab/persona'
import type { DocumentSummary } from '@/lib/studylab/documents/types'
import { subjectStyle } from '@/lib/studylab/subjectFamily'
import { gapKey, gapTally, gapWord, glyphFor, groupHistory, historyOrder, openLessons, shortDate, type HubPanel } from './hubModel'
import { GlazedTile, MiniTrail, PaperIcon } from './HubTile'
import s from './hub.module.css'

const PAGE = 10

/** Shown to someone with no lessons yet: the kind of question that works best. */
export const SUGGESTIONS: Array<{ topic: string; subject: string }> = [
  { topic: 'Why leaves are green', subject: 'Biology' },
  { topic: 'Completing the square', subject: 'Mathematics' },
  { topic: 'How a transistor switches', subject: 'Physics' },
  { topic: 'Why prices settle where they do', subject: 'Economics' },
]

const SWITCHES: Array<{ key: HubPanel; label: string; Icon: typeof Clock }> = [
  { key: 'gaps', label: 'From your gaps', Icon: LayoutGrid },
  { key: 'continue', label: 'Continue', Icon: ArrowRightToLine },
  { key: 'history', label: 'History', Icon: Clock },
  { key: 'notes', label: 'Your notes', Icon: BookOpen },
]

/** The switches. Each opens its one list under the box; pressing the open one closes it. */
export function HubSwitches({
  panel,
  counts,
  onToggle,
}: {
  panel: HubPanel | null
  counts: Partial<Record<HubPanel, number>>
  onToggle: (panel: HubPanel) => void
}) {
  return (
    <div className={s.modes} role="group" aria-label="Your lessons" data-tour="learnspace-list">
      {SWITCHES.map(({ key, label, Icon }) => {
        const n = counts[key] ?? 0
        return (
          <button
            key={key}
            type="button"
            className={s.mode}
            data-hub-switch={key}
            aria-pressed={panel === key}
            aria-controls="hub-list"
            onClick={() => onToggle(key)}
          >
            <Icon aria-hidden />
            <span>{label}</span>
            {n > 0 && <b className={s.count} aria-label={`${n} ${n === 1 ? 'item' : 'items'}`}>{n}</b>}
          </button>
        )
      })}
    </div>
  )
}

export type HubNotes = DocumentSummary & { done: number }

export interface HubLists {
  lessons: HubLesson[]
  lessonsLoading: boolean
  lessonsFailed: boolean
  retryLessons: () => void
  persona: PersonaSnapshot | null
  personaLoading: boolean
  personaFailed: boolean
  retryPersona: () => void
  /** The student's own files, each with how many of its parts are finished. */
  notes: HubNotes[]
  notesLoading: boolean
  notesFailed: boolean
  retryNotes: () => void
  /** No lessons at all yet: the empty lists offer topics to try. */
  newStudent: boolean
  /** Until the in-lesson tour has been seen, a new student is told Kana shows them around. */
  demoSeen: boolean
}

/** The one list that is open, under the switches. */
export function HubList({
  panel,
  data,
  onClose,
  onPickGap,
  onOpen,
  onAsk,
  now,
}: {
  panel: HubPanel
  data: HubLists
  onClose: () => void
  onPickGap: (area: WeakArea) => void
  onOpen: (id: string) => void
  /** Put words in the box: a suggestion, or a search that found nothing. */
  onAsk: (topic: string, subject?: string) => void
  now: Date
}) {
  const head = (title: string, sub: string) => (
    <div className={s.lhd}>
      <div className={s.lhdText}>
        <h2 id="hub-list-title">{title}</h2>
        {sub && <span>{sub}</span>}
      </div>
      <button type="button" className={s.xbtn} onClick={onClose} aria-label="Close the list">
        <X aria-hidden />
      </button>
    </div>
  )

  return (
    <section id="hub-list" className={s.list} aria-labelledby="hub-list-title">
      {panel === 'gaps' && <GapsList data={data} head={head} onPickGap={onPickGap} />}
      {panel === 'continue' && <ContinueList data={data} head={head} onOpen={onOpen} onAsk={onAsk} />}
      {panel === 'history' && <HistoryList data={data} head={head} onOpen={onOpen} onAsk={onAsk} now={now} />}
      {panel === 'notes' && <NotesList data={data} head={head} />}
    </section>
  )
}

type Head = (title: string, sub: string) => ReactNode

function Waiting({ what }: { what: string }) {
  return (
    <p className={s.wait} role="status">
      <Loader2 className="animate-spin" aria-hidden />
      Loading {what}…
    </p>
  )
}

function Failed({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div className={`${s.fail} ${s.inList}`} role="alert">
      <span><b>Couldn’t load your {what}.</b> {what === 'lessons' ? 'They’re safe. ' : ''}Check your connection.</span>
      <button type="button" className={s.lnk} onClick={onRetry}>Try again</button>
    </div>
  )
}

function GapsList({ data, head, onPickGap }: { data: HubLists; head: Head; onPickGap: (area: WeakArea) => void }) {
  const { persona } = data
  const areas = persona?.weakAreas ?? []
  return (
    <>
      {head('From your gaps', areas.length > 0 ? gapTally(persona) || 'from your latest quizzes' : '')}
      {data.personaLoading ? (
        <Waiting what="your gaps" />
      ) : data.personaFailed && !persona ? (
        <Failed what="gaps" onRetry={data.retryPersona} />
      ) : areas.length > 0 ? (
        areas.map((area) => {
          const w = gapWord(area.status)
          return (
            <button
              key={gapKey(area)}
              type="button"
              className={`${s.row} ss-lesson`}
              style={subjectStyle(area.subjectName)}
              onClick={() => onPickGap(area)}
            >
              <span className={s.icon}>
                <GlazedTile glyph={glyphFor(area.subjectName)} state={area.status === 'gap' ? 'gap' : 'shaky'} />
              </span>
              <span className={s.rt}>
                <span className={s.rn}>{area.label}</span>
                <span className={s.rs}>{unshout(area.subjectName)}</span>
              </span>
              <span className={s.rr}>
                <span className={s.pill} data-tone={w.tone}>{w.word}</span>
              </span>
            </button>
          )
        })
      ) : (
        <p className={s.empty}>
          <GlazedTile glyph="leaf" size={34} state="gap" muted />
          <span>
            {persona?.hasHistory
              ? 'Nothing is pinned to a topic yet. Take a quiz on one topic, and anything you miss shows up here, ready to learn.'
              : 'No gaps yet. Take a quiz, and any topic you miss shows up here, ready to learn.'}
          </span>
        </p>
      )}
      <div className={s.lft}>
        <Link className={s.glink} href="/studylab/gap-map">
          Open your Gap Maps
          <ChevronRight aria-hidden />
        </Link>
      </div>
    </>
  )
}

function ContinueList({ data, head, onOpen, onAsk }: { data: HubLists; head: Head; onOpen: (id: string) => void; onAsk: (topic: string, subject?: string) => void }) {
  const [shown, setShown] = useState(PAGE)
  const open = useMemo(() => openLessons(data.lessons), [data.lessons])
  return (
    <>
      {head('Continue', open.length > 0 ? 'lessons you’ve started' : '')}
      {data.lessonsLoading ? (
        <Waiting what="your lessons" />
      ) : data.lessonsFailed && data.lessons.length === 0 ? (
        <Failed what="lessons" onRetry={data.retryLessons} />
      ) : open.length > 0 ? (
        <>
          {open.slice(0, shown).map((l) => <LessonRow key={l.id} lesson={l} trail onOpen={onOpen} />)}
          <More shown={shown} total={open.length} onMore={() => setShown((n) => n + PAGE * 2)} />
        </>
      ) : (
        <>
          <p className={s.empty}>
            <GlazedTile glyph="page" size={34} muted />
            <span>
              Nothing in progress. Type a topic above to start one.
              {data.newStudent && !data.demoSeen && <> Kana shows you around in your first lesson.</>}
            </span>
          </p>
          {data.newStudent && <Tries onAsk={onAsk} />}
        </>
      )}
    </>
  )
}

function HistoryList({ data, head, onOpen, onAsk, now }: { data: HubLists; head: Head; onOpen: (id: string) => void; onAsk: (topic: string, subject?: string) => void; now: Date }) {
  const [shown, setShown] = useState(PAGE)
  const [query, setQuery] = useState('')
  const all = useMemo(() => historyOrder(data.lessons), [data.lessons])
  const found = useMemo(() => all.filter((l) => matchesSearch(l, query)), [all, query])
  const groups = useMemo(() => groupHistory(found.slice(0, shown), now), [found, shown, now])
  return (
    <>
      {head('History', all.length > 0 ? 'newest first' : '')}
      {all.length > 12 && (
        <label className={s.search}>
          <Search aria-hidden />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setShown(PAGE)
            }}
            aria-label="Find a lesson"
            placeholder="Find a lesson"
          />
        </label>
      )}
      {data.lessonsLoading ? (
        <Waiting what="your lessons" />
      ) : data.lessonsFailed && data.lessons.length === 0 ? (
        <Failed what="lessons" onRetry={data.retryLessons} />
      ) : all.length === 0 ? (
        <>
          <p className={s.empty}>
            <GlazedTile glyph="clock" size={34} muted />
            <span>Your past lessons will show up here, newest first.</span>
          </p>
          {data.newStudent && <Tries onAsk={onAsk} />}
        </>
      ) : found.length === 0 ? (
        <p className={s.empty}>
          <span>
            No lesson matches &ldquo;{query.trim()}&rdquo;.{' '}
            <button type="button" className={s.lnk} onClick={() => onAsk(query.trim())}>Learn about it</button>
          </span>
        </p>
      ) : (
        <>
          {groups.map((g) => (
            <div key={g.label}>
              <p className={s.grp}>{g.label}</p>
              {g.lessons.map((l) => <LessonRow key={l.id} lesson={l} date={g.label === 'Today' ? '' : shortDate(l.updated_at || l.created_at, now)} onOpen={onOpen} />)}
            </div>
          ))}
          <More shown={shown} total={found.length} onMore={() => setShown((n) => n + PAGE * 2)} />
        </>
      )}
    </>
  )
}

function NotesList({ data, head }: { data: HubLists; head: Head }) {
  return (
    <>
      {head('Your notes', data.notes.length > 0 ? 'newest first' : '')}
      {data.notesLoading ? (
        <Waiting what="your notes" />
      ) : data.notesFailed && data.notes.length === 0 ? (
        <Failed what="notes" onRetry={data.retryNotes} />
      ) : data.notes.length > 0 ? (
        data.notes.map((n) => (
          <Link key={n.id} href={`/studylab/notes/${n.id}`} className={`${s.row} ss-lesson`} style={subjectStyle(n.subject ?? n.title)}>
            <span className={s.icon}><GlazedTile glyph={glyphFor(n.subject)} /></span>
            <span className={s.rt}>
              <span className={s.rn}>{n.title}</span>
              <span className={s.rs}>{n.subject || 'Notes'}</span>
            </span>
            <span className={s.rr}>
              {n.done > 0 && n.done >= n.sections.length
                ? <span className={s.done}>Finished</span>
                : <span>{n.done > 0 ? `${n.done} of ${n.sections.length} parts` : `${n.sections.length} ${n.sections.length === 1 ? 'part' : 'parts'}`}</span>}
            </span>
          </Link>
        ))
      ) : (
        <p className={s.empty}>
          <PaperIcon size={34} />
          <span>No notes yet. Add your slides or a chapter of your book above, and each file stays here with its parts.</span>
        </p>
      )}
    </>
  )
}

function More({ shown, total, onMore }: { shown: number; total: number; onMore: () => void }) {
  if (total <= shown) return null
  return (
    <div className={s.lft}>
      <span className={s.rs}>Showing {shown} of {total}</span>
      <button type="button" className={s.calm} onClick={onMore}>Show more</button>
    </div>
  )
}

function Tries({ onAsk }: { onAsk: (topic: string, subject?: string) => void }) {
  return (
    <div className={s.tries} role="group" aria-label="Topics to try">
      {SUGGESTIONS.map((t) => (
        <button key={t.topic} type="button" className={s.try} onClick={() => onAsk(t.topic, t.subject)}>
          {t.topic}
        </button>
      ))}
    </div>
  )
}

/** One lesson: its tile (or the page they photographed), its name, and where it stands. */
export function LessonRow({ lesson, trail = false, date = '', onOpen }: { lesson: HubLesson; trail?: boolean; date?: string; onOpen: (id: string) => void }) {
  const place = placeOf(lesson)
  const homework = lesson.origin === 'homework'
  const own = lesson.origin === 'document'
  return (
    <button type="button" className={`${s.row} ss-lesson`} style={subjectStyle(lesson.subject ?? lesson.title)} onClick={() => onOpen(lesson.id)}>
      <span className={s.icon}>
        {homework && lesson.thumb
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={lesson.thumb} alt="" className={s.thumb} />
          : homework ? <PaperIcon /> : <GlazedTile glyph={glyphFor(lesson.subject)} />}
      </span>
      <span className={s.rt}>
        <span className={s.rn}>{lesson.title}</span>
        <span className={`${s.rs} ${s.rsLine}`}>
          {(lesson.subject || !homework) && <span className={s.subj}>{lesson.subject ? unshout(lesson.subject) : 'Lesson'}</span>}
          {homework && <span className={s.hw}>Homework</span>}
          {own && <span className={s.own}>Your notes</span>}
          {date && <span className={s.rd}>· {date}</span>}
        </span>
      </span>
      <span className={s.rr}>
        {trail && <MiniTrail lesson={lesson} className={s.mini} />}
        {place.kind === 'completed' ? (
          <span className={s.done}>Finished</span>
        ) : place.kind === 'new' ? (
          <span>Not started</span>
        ) : (
          <span>{stepWords(lesson, place)}</span>
        )}
      </span>
    </button>
  )
}
