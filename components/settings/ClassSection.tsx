'use client'

import { useEffect, useRef, useState } from 'react'
import { GraduationCap, Plus } from 'lucide-react'
import { useAuth } from '@/components/AuthProvider'
import ClassPicker, { ClassNote, loadClasses } from '@/components/practice/ClassPicker'
import { bookCount, sameClass, sameName, type CountryClass } from '@/components/practice/classChoice'
import { plural, subjectsOf, type Line, type Subject } from '@/components/practice/model'
import type { CatalogBook } from '@/lib/hooks/usePracticeCatalog'
import type { useActiveClass } from '@/lib/hooks/useActiveClass'
import { COUNTRIES, COUNTRY_GROUP_LABELS, COUNTRY_LIST, normalizeCountry, type CountryCode } from '@/lib/countries'
import { classLabel, type ClassChoice } from '@/lib/student-class'
import { getUniversityCourseNames, getUniversityYearLabel, getUniversityYearsForCourse } from '@/lib/university-curriculum'
import { classInCountry, isChosen, profileUndo, toggleSubject } from './model'
import { Row, Section, SubjectSquares, useFlash, type Flash } from './parts'

type ActiveClass = ReturnType<typeof useActiveClass>
type Undo = ReturnType<typeof profileUndo>
/** The note under the picker after a change: what changed, and Undo. */
type Note = { id: number; line: Line; undo: Undo; borrow: ClassChoice | null; busy: boolean }

const SUB = 'Your grade and curriculum. They shape Practice, Gap Maps and Recall. One class at a time; in Practice you can borrow another for one quiz.'

/**
 * Class: the student's one class (grade and curriculum), chosen with Practice's picker
 * in its settings mode (only "Make it my class": no borrowing here), saved through
 * `makeMine` with Undo, as Practice does. The country decides the curricula; the
 * class's subjects come first in Practice.
 */
export default function ClassSection({ cls }: { cls: ActiveClass }) {
  const { user } = useAuth()
  const flash = useFlash()
  if (!user) return null
  if (user.educationLevel === 'university') return <UniversityClass flash={flash} />
  return <SchoolClass cls={cls} flash={flash} />
}

function SchoolClass({ cls, flash }: { cls: ActiveClass; flash: Flash }) {
  const { user, updateProfile } = useAuth()
  const country = normalizeCountry(user?.country)
  const saved = cls.saved
  const rootRef = useRef<HTMLDivElement>(null)

  // The country's classes: the book count on the card (the picker asks for the same list; it is shared).
  const [list, setList] = useState<CountryClass[] | null>(null)
  useEffect(() => {
    let live = true
    setList(null)
    loadClasses(country).then((l) => { if (live) setList(l) }).catch(() => {})
    return () => { live = false }
  }, [country])
  const here = list?.find((k) => sameName(k.name, saved.className)) ?? null
  const books = here ? bookCount(here, saved.curriculum) : null
  const where = country === 'INT' ? null : COUNTRIES[country]?.name ?? null

  // ── the note with Undo ──
  const [note, setNote] = useState<Note | null>(null)
  const focusUndo = useRef(false)
  useEffect(() => {
    if (focusUndo.current && note) {
      focusUndo.current = false
      rootRef.current?.querySelector<HTMLElement>('.pb-cznote-u')?.focus({ preventScroll: true })
    }
  }, [note])
  /**
   * After Undo the note (and its button) goes: the focus moves to the grade put back. The picker shows
   * it a render or two later, once the profile is in, so this waits for it (a second at most).
   */
  const focusGradeOf = (className: string | null) => {
    let tries = 0
    const step = () => {
      const root = rootRef.current
      const g = root?.querySelector<HTMLElement>('.cz-g[aria-checked=true]')
      const at = g?.getAttribute('aria-label')?.split(',')[0] ?? ''
      if ((g && (!className || sameName(at, className))) || tries++ > 60) {
        ;(g ?? root?.querySelector<HTMLElement>('.cz-cu[aria-checked=true]'))?.focus({ preventScroll: true })
        return
      }
      requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }

  const before = () => ({ class: user?.class, curriculum: user?.curriculum ?? null, country: user?.country })

  /** "Make it my class": saved through makeMine, with Undo. A rejection is the picker's to show. */
  const onMakeMine = async (c: ClassChoice) => {
    const undo = profileUndo(before())
    const borrow = cls.borrowed && !sameClass(cls.active, cls.saved) ? cls.active : null
    await cls.makeMine(c)
    focusUndo.current = true
    setNote({ id: Date.now(), line: [{ b: classLabel(c) }, ' is your class now.'], undo, borrow, busy: false })
    flash.show()
  }

  const undo = async () => {
    if (!note || note.busy) return
    setNote({ ...note, busy: true })
    try {
      // The profile goes back exactly: the stored class, and a curriculum that was never chosen stays unchosen.
      await updateProfile(note.undo as Parameters<typeof updateProfile>[0])
      if (note.borrow) cls.borrow(note.borrow)
      setNote(null)
      focusGradeOf(note.undo.className ?? null)
      flash.show('Put back')
    } catch {
      setNote({ ...note, busy: false, line: ['Couldn’t put it back. Try again.'] })
    }
  }

  // ── the country ──
  const [moving, setMoving] = useState<CountryCode | null>(null)
  const [countryErr, setCountryErr] = useState('')
  const changeCountry = async (next: CountryCode) => {
    if (next === country || moving) return
    const undoTo = profileUndo(before(), true)
    const borrow = cls.borrowed ? cls.active : null
    setMoving(next)
    setCountryErr('')
    try {
      // The same school year in the new country's naming, on its own curriculum, nearest with books.
      const c = classInCountry(saved.className, next, await loadClasses(next).catch(() => null))
      await updateProfile({ country: next, className: c.className, curriculum: c.curriculum })
      // A class borrowed for one quiz belonged to the old country.
      cls.clearBorrow()
      setNote({ id: Date.now(), line: [{ b: COUNTRIES[next].name }, ': ', { b: classLabel(c) }, ' is your class now.'], undo: undoTo, borrow, busy: false })
      flash.show()
    } catch {
      setCountryErr('Couldn’t change your country. Try again.')
    } finally {
      setMoving(null)
    }
  }

  return (
    <Section k="class" sub={SUB} flash={flash} isNew>
      <div ref={rootRef} className="st-clsb">
        <div className="st-now">
          <span className="st-now-i" aria-hidden="true"><GraduationCap /></span>
          <span>
            <b>{classLabel(saved)}</b>
            <small>
              {books !== null ? plural(books, 'book') : ''}
              {books !== null && where ? ' · ' : ''}
              {where ? `in ${where}` : ''}
            </small>
          </span>
          {cls.borrowed && !sameClass(cls.active, saved) && (
            <span className="st-tmp">Practice is showing {classLabel(cls.active)} for one quiz</span>
          )}
        </div>
        <Row label="Country" htmlFor="st-country" help={countryErr ? <span className="st-bad-t" role="alert">{countryErr}</span> : 'Decides which curricula you see.'}>
          <select
            id="st-country"
            className="st-in st-sel"
            value={moving ?? country}
            // Not disabled while it saves: that would drop the focus. A second change waits for the first.
            aria-busy={!!moving || undefined}
            onChange={(e) => void changeCountry(e.target.value as CountryCode)}
          >
            <optgroup label={COUNTRY_GROUP_LABELS.international}>
              {COUNTRY_LIST.filter((c) => c.group === 'international').map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </optgroup>
            <optgroup label={COUNTRY_GROUP_LABELS.africa}>
              {COUNTRY_LIST.filter((c) => c.group === 'africa').map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </optgroup>
          </select>
        </Row>
        <div className="st-cz">
          <ClassPicker mode="settings" country={country} active={saved} saved={saved} borrowed={false} onMakeMine={onMakeMine} />
          {note && (
            <div className="st-note">
              <ClassNote key={note.id} line={note.line} busy={note.busy} onUndo={undo} onDone={() => setNote(null)} />
            </div>
          )}
        </div>
        <Subjects saved={saved} flash={flash} />
      </div>
    </Section>
  )
}

// ── the class's subjects: these come first in Practice ─────────────────────

function Subjects({ saved, flash }: { saved: ClassChoice; flash: Flash }) {
  const { user, updateProfile } = useAuth()
  const [subjects, setSubjects] = useState<Subject[] | null>(null)
  useEffect(() => {
    const ctrl = new AbortController()
    setSubjects(null)
    fetch(`/api/practice/catalog?class_name=${encodeURIComponent(saved.className)}&curriculum=${saved.curriculum}`, { signal: ctrl.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((json) => {
        const books = (Array.isArray(json?.books) ? json.books : []) as CatalogBook[]
        setSubjects(subjectsOf(books.map((b) => ({ ...b, chapters: b.chapters.map((c) => ({ ...c, label: null, gap: false })) }))))
      })
      .catch(() => { if (!ctrl.signal.aborted) setSubjects([]) })
    return () => ctrl.abort()
  }, [saved.className, saved.curriculum])

  // What the profile says, changed at once on a tap; saves go one after another, the last tap winning.
  const stored = Array.isArray(user?.subjects) ? user.subjects : []
  const [mine, setMine] = useState<string[]>(stored)
  const q = useRef<{ want: string[] | null; busy: boolean }>({ want: null, busy: false })
  const storedKey = stored.join('|')
  useEffect(() => { if (!q.current.busy && !q.current.want) setMine(stored) }, [storedKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const [err, setErr] = useState('')
  const [open, setOpen] = useState(false)

  const flush = async () => {
    q.current.busy = true
    try {
      while (q.current.want) {
        const want = q.current.want
        q.current.want = null
        await updateProfile({ subjects: want })
      }
      setErr('')
      flash.show()
    } catch {
      q.current.want = null
      setErr('Couldn’t save your subjects. Try again.')
      setMine(Array.isArray(user?.subjects) ? user.subjects : [])
    } finally {
      q.current.busy = false
    }
  }
  const names = (subjects ?? []).map((s) => s.name)
  const tap = (name: string) => {
    const next = toggleSubject(mine, name, names)
    setMine(next)
    q.current.want = next
    if (!q.current.busy) void flush()
  }

  if (subjects === null) {
    return (
      <Row label="Your subjects" className="st-col">
        <span className="st-wait" role="status">{'Loading this class’s subjects…'}</span>
      </Row>
    )
  }
  if (!subjects.length) return null
  const on = subjects.filter((s) => isChosen(s.name, mine, names))
  const off = subjects.filter((s) => !isChosen(s.name, mine, names))
  const chip = (s: Subject) => (
    <button key={s.key} type="button" className={`st-sj st-f-${s.family}`} aria-pressed={isChosen(s.name, mine, names)} onClick={() => tap(s.name)}>
      <SubjectSquares />
      {s.name}
    </button>
  )
  return (
    <Row
      label="Your subjects"
      help={err ? <span className="st-bad-t" role="alert">{err}</span> : on.length ? 'These come first in Practice. Tap to take one off.' : 'Pick the ones you take. They come first in Practice.'}
      className="st-col"
    >
      <div className="st-subj" role="group" aria-label="Your subjects">
        {on.map(chip)}
        {(open || !on.length) && off.map(chip)}
        {on.length > 0 && off.length > 0 && (
          <button type="button" className="st-more" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {open ? 'Show fewer' : (
              <>
                <Plus aria-hidden="true" />
                Add a subject <span>{off.length}</span>
              </>
            )}
          </button>
        )}
      </div>
    </Row>
  )
}

// ── a university student: the course and the year ─────────────────────────

function UniversityClass({ flash }: { flash: Flash }) {
  const { user, updateProfile } = useAuth()
  const courses = getUniversityCourseNames()
  const course = user?.universityCourse || courses[0] || ''
  const year = user?.universityYear || getUniversityYearsForCourse(course)[0] || 1
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const save = async (c: string, y: number) => {
    if (busy) return
    setBusy(true)
    setErr('')
    try {
      await updateProfile({ universityCourse: c, universityYear: y })
      flash.show()
    } catch {
      setErr('Couldn’t save that. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Section k="class" sub="Your course and year of study. They shape Practice and LearnSpace." flash={flash} isNew>
      <div className="st-now">
        <span className="st-now-i" aria-hidden="true"><GraduationCap /></span>
        <span>
          <b>{course}</b>
          <small>{getUniversityYearLabel(course, year)}</small>
        </span>
      </div>
      <Row label="Course" htmlFor="st-course" help={err ? <span className="st-bad-t" role="alert">{err}</span> : undefined}>
        <select
          id="st-course"
          className="st-in st-sel"
          value={course}
          aria-busy={busy || undefined}
          onChange={(e) => {
            const c = e.target.value
            const years = getUniversityYearsForCourse(c)
            void save(c, years.includes(year) ? year : years[0] ?? 1)
          }}
        >
          {courses.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </Row>
      <Row label="Year of study" htmlFor="st-year">
        <select id="st-year" className="st-in st-sel" value={year} aria-busy={busy || undefined} onChange={(e) => void save(course, Number(e.target.value))}>
          {getUniversityYearsForCourse(course).map((y) => <option key={y} value={y}>{getUniversityYearLabel(course, y)}</option>)}
        </select>
      </Row>
    </Section>
  )
}
