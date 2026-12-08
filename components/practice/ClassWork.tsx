'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Check, Clock, Lock, Users } from 'lucide-react'
import type { CatalogBook } from '@/lib/hooks/usePracticeCatalog'
import { familyFor } from '@/lib/studylab/subjectFamily'
import { classWork, dueWords, plural, type Work } from './model'
import type { PaperView } from './Paper'
import { PbTile, SubjectSquares } from './Tiles'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

type Who = { id: string; email: string | null; studentId: string | null } | null
type Classroom = { id: string; name: string }
type Load = { loading: boolean; error: boolean; classes: Classroom[]; work: Work[] }

/**
 * The student's classes and the work their teachers set, from
 * /api/classrooms and /api/assignments/student (the same rows the classroom
 * page reads). Loaded once; the marks of finished work only once the way is
 * opened. Picking work puts it on the paper; the first piece that can be
 * started is on it to begin with.
 */
export function useClassWork(user: Who, open: boolean) {
  const [state, setState] = useState<Load>({ loading: true, error: false, classes: [], work: [] })
  const [pickId, setPickId] = useState<string | null>(null)
  const [marks, setMarks] = useState<Map<string, string>>(() => new Map())
  const id = user?.id ?? ''
  const email = user?.email ?? user?.studentId ?? ''

  useEffect(() => {
    if (!id && !email) return
    const ctrl = new AbortController()
    const uuid = UUID_RE.test(id)
    if (!uuid && !email) {
      setState({ loading: false, error: false, classes: [], work: [] })
      return
    }
    const who = (emailKey: string) => {
      const p = new URLSearchParams()
      if (uuid) p.set('student_id', id)
      if (email) p.set(emailKey, email)
      return p.toString()
    }
    const get = (url: string) => fetch(url, { signal: ctrl.signal }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    Promise.all([get(`/api/classrooms?${who('student_email')}`), get(`/api/assignments/student?${who('email')}`)])
      .then(([c, a]) => {
        const classes = (Array.isArray(c?.data) ? c.data : [])
          .map((r: { classroom_id?: unknown; name?: unknown }) => ({ id: String(r.classroom_id ?? ''), name: String(r.name ?? '').trim() }))
          .filter((r: Classroom) => r.id && r.name)
        setState({ loading: false, error: false, classes, work: classWork(Array.isArray(a?.assignments) ? a.assignments : []) })
      })
      .catch((e) => {
        if (e?.name !== 'AbortError') setState({ loading: false, error: true, classes: [], work: [] })
      })
    return () => ctrl.abort()
  }, [id, email])

  // Finished work shows its mark: read once the way is opened, a handful at most.
  const finished = useMemo(() => state.work.filter((w) => w.bucket === 'finished' && w.resultId).slice(0, 6), [state.work])
  useEffect(() => {
    if (!open || !finished.length || !UUID_RE.test(id)) return
    const ctrl = new AbortController()
    for (const w of finished) {
      if (marks.has(w.resultId!)) continue
      fetch(`/api/results/${w.resultId}?user_id=${encodeURIComponent(id)}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          const pct = Number(j?.data?.percentage)
          if (!Number.isFinite(pct)) return
          setMarks((m) => new Map(m).set(w.resultId!, `${Math.round(pct)}%`))
        })
        .catch(() => {})
    }
    return () => ctrl.abort()
  }, [open, finished, id]) // eslint-disable-line react-hooks/exhaustive-deps

  const pick = state.work.find((w) => w.id === pickId && w.bucket !== 'finished') ?? state.work.find((w) => w.canStart) ?? null
  const toDo = state.work.filter((w) => w.canStart).length
  const choose = useCallback((w: Work) => setPickId(w.id), [])
  return { ...state, pick, toDo, marks, choose }
}

export type ClassWorkState = ReturnType<typeof useClassWork>

/** A piece of work's picture: the matching chapter's, when the class's books have one by that name. */
export function workArt(w: Work, books: CatalogBook[]): string | null {
  const names = new Set(w.topics.map((t) => t.toLowerCase()))
  for (const b of books) for (const c of b.chapters) if (names.has(c.name.toLowerCase())) return c.art
  return null
}

/** The paper for class work: the piece picked, set by the teacher, nothing to choose. Start opens it. */
export function classView(c: ClassWorkState, books: CatalogBook[]): PaperView {
  const w = c.pick
  if (!w) {
    const any = c.work.length > 0
    return {
      kind: 'Class work',
      title: c.loading ? 'Your class work' : any ? 'Pick a piece of work' : 'Nothing set yet',
      ghost: true,
      meta: 'Your teachers’ work shows here',
      lines: [],
      empty: any ? 'Pick a piece of class work' : 'Nothing to start',
      ok: false,
      note: null,
      begin: 'start',
      offLabel: c.toDo ? 'Start (pick a piece of class work first)' : 'Start (nothing to start right now)',
      sum: any ? 'Nothing picked' : 'Nothing set yet',
    }
  }
  const due = dueWords(w.deadline)
  const fam = familyFor(w.subject || w.title).name
  return {
    kind: w.classroom ? `Class work · ${w.classroom}` : 'Class work',
    title: w.title,
    ghost: false,
    meta: [w.subject, w.closed ? 'closed' : due ? `due ${due}` : 'no due date'].filter(Boolean).join(' · '),
    lines: [],
    empty: '',
    ok: w.canStart,
    body: (
      <div className={`pb-src pb-f-${fam}`}>
        <PbTile art={workArt(w, books)} family={fam} tone="none" size={30} flat />
        <span className="pb-tl-t">
          <b>{w.topics.length ? w.topics.join(', ') : w.subject || w.title}</b>
          <span>{[w.subject, w.count ? plural(w.count, 'question') : ''].filter(Boolean).join(' · ')}</span>
        </span>
      </div>
    ),
    note: (
      <p className="pb-op-note">
        {w.closed ? <Lock aria-hidden="true" className="pb-ic-off" /> : <Check aria-hidden="true" />}
        {w.closed
          ? <span><b>The deadline has passed.</b> This work can{'’'}t be started now.</span>
          : <span><b>{w.count ? `${plural(w.count, 'question')}, set by your teacher.` : 'Set by your teacher.'}</b> Nothing to choose: your teacher set it.</span>}
      </p>
    ),
    begin: w.status === 'started' ? 'continue' : 'start',
    status: w.closed ? 'Closed' : w.status === 'started' ? 'Started' : 'Set for you',
    sum: w.closed ? 'The deadline passed' : due ? <b>Due {due}</b> : 'No due date',
    offLabel: 'Start (the deadline has passed)',
  }
}

const handedIn =(s: string | null) => (s ? new Date(s).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '') : null)

function Card({ w, books, pressed, busy, onPick }: { w: Work; books: CatalogBook[]; pressed: boolean; busy: boolean; onPick: () => void }) {
  const fam = familyFor(w.subject || w.title).name
  const due = dueWords(w.deadline)
  const soon = w.closed || due === 'today' || due === 'tomorrow'
  return (
    <button type="button" className={`pb-ac pb-f-${fam}`} aria-pressed={pressed} disabled={busy} onClick={onPick}>
      <span className="pb-apic"><PbTile art={workArt(w, books)} family={fam} tone="none" size={52} flat /></span>
      <span className="pb-at">
        <b>{w.title}</b>
        <span>{[w.classroom, w.subject, w.count ? plural(w.count, 'question') : ''].filter(Boolean).join(' · ')}</span>
      </span>
      <span className={`pb-due${soon ? ' pb-soon-d' : ''}`}><Clock aria-hidden="true" />{w.closed ? 'Closed' : due ? `Due ${due}` : 'No due date'}</span>
      <span className="pb-prog">{w.closed ? `The deadline passed${due ? ` (${due})` : ''}` : w.status === 'started' ? 'Started' : 'Not started'}</span>
    </button>
  )
}

export default function ClassWork({ c, books, busy }: { c: ClassWorkState; books: CatalogBook[]; busy: boolean }) {
  if (c.loading) return <p className="pb-loading" role="status">Looking for your class work{'…'}</p>
  if (c.error) {
    return (
      <div className="pb-soon">
        <div><Users aria-hidden="true" /><h2>Your class work did not load</h2><p>Check your connection and open Practice again.</p></div>
      </div>
    )
  }
  if (!c.work.length) {
    const none = !c.classes.length
    return (
      <div className="pb-soon pb-emp">
        <div>
          <Users aria-hidden="true" />
          <h2>{none ? 'No class yet' : 'No class work yet'}</h2>
          <p>{none ? 'Join a class with the code your teacher gives you.' : 'When a teacher sets work, it shows here with its due date.'}</p>
          <Link href="/classrooms" className="pb-btn2">{none ? 'Join a class' : 'See your classes'}</Link>
        </div>
      </div>
    )
  }
  const open = c.work.filter((w) => w.bucket === 'open')
  const upcoming = c.work.filter((w) => w.bucket === 'upcoming')
  const done = c.work.filter((w) => w.bucket === 'finished')
  const perClass = (name: string) => c.work.filter((w) => w.classroom === name)
  const section = (title: string, list: Work[]) =>
    list.length > 0 && (
      <section aria-label={title}>
        <p className="pb-col-h">{title} <span className="pb-cnt">{list.length}</span></p>
        <div className="pb-alist">
          {list.map((w) => <Card key={w.id} w={w} books={books} pressed={c.pick?.id === w.id} busy={busy} onPick={() => c.choose(w)} />)}
        </div>
      </section>
    )
  return (
    <div className="pb-cls">
      <div className="pb-lcol">
        <p className="pb-col-h">Your classes</p>
        <ul className="pb-sl">
          {c.classes.map((k) => {
            const list = perClass(k.name)
            return (
              <li key={k.id} className={`pb-srow pb-f-${familyFor(list[0]?.subject || k.name).name}`}>
                <SubjectSquares />
                <span className="pb-srt"><b>{k.name}</b><span>{list.length ? `${plural(list.length, 'piece')} set` : 'Nothing set yet'}</span></span>
              </li>
            )
          })}
        </ul>
        <p className="pb-join"><Link href="/classrooms" className="pb-lnk">Join another class</Link></p>
      </div>
      <div className="pb-amid">
        {section('Started or overdue', open)}
        {section('Upcoming', upcoming)}
        {done.length > 0 && (
          <section aria-label="Done">
            <p className="pb-col-h pb-dh">Done <span className="pb-cnt">{done.length}</span></p>
            <div className="pb-alist">
              {done.map((w) => {
                const fam = familyFor(w.subject || w.title).name
                const when = handedIn(w.completedAt)
                return (
                  <div key={w.id} className={`pb-dr pb-f-${fam}`}>
                    <PbTile art={workArt(w, books)} family={fam} tone="none" size={30} flat />
                    <span className="pb-at"><b>{w.title}</b><span>{[w.classroom, when ? `handed in ${when}` : 'handed in'].filter(Boolean).join(' · ')}</span></span>
                    <span className="pb-dsc">{w.resultId ? c.marks.get(w.resultId) ?? '' : ''}</span>
                    {w.resultId ? <Link href={`/results/${w.resultId}`} className="pb-lnk pb-sm">See marks</Link> : <span />}
                  </div>
                )
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
