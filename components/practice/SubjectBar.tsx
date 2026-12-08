'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Search } from 'lucide-react'
import { GROUPS, plural, type Subject } from './model'
import { SubjectSquares } from './Tiles'

/** How many chips are sure to show at this width; the current subject is moved inside them. */
function chipsThatFit(): number {
  if (typeof window === 'undefined') return 3
  return window.innerWidth >= 1600 ? 5 : window.innerWidth >= 1400 ? 2 : 1
}

/**
 * The subject switcher: the student's own subjects as chips (most results first),
 * then "All subjects", a grouped picker you can type into. The topic search sits beside it.
 */
export default function SubjectBar({
  subjects, top, current, paperSubject, onSubject, query, onQuery, bookCount,
}: {
  subjects: Subject[]
  top: string[]
  current: string
  paperSubject: string | null
  onSubject: (key: string) => void
  query: string
  onQuery: (q: string) => void
  bookCount: number
}) {
  const [fit, setFit] = useState(3)
  useEffect(() => {
    const on = () => setFit(chipsThatFit())
    on()
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  let chips = top.slice()
  const at = chips.indexOf(current)
  if (current && (at < 0 || at >= fit)) chips = [current, ...chips.filter((k) => k !== current)]
  const byKey = new Map(subjects.map((s) => [s.key, s]))
  const [open, setOpen] = useState(false)
  const btnRef = useRef<HTMLButtonElement>(null)

  return (
    <div className="pb-sbar">
      <div className="pb-sb">
        <div className="pb-schips" role="group" aria-label="Your subjects">
          {chips.map((k) => {
            const s = byKey.get(k)
            if (!s) return null
            return (
              <button
                key={k}
                type="button"
                className={`pb-sc pb-f-${s.family}${paperSubject === k ? ' pb-has' : ''}`}
                aria-pressed={k === current}
                onClick={() => onSubject(k)}
              >
                <SubjectSquares />
                <span>{s.name}</span>
                {s.gaps > 0 && <em aria-label={plural(s.gaps, 'gap')}>{s.gaps}</em>}
              </button>
            )
          })}
        </div>
        <button
          ref={btnRef}
          type="button"
          className="pb-allb"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          All subjects<span className="pb-n">{subjects.length}</span><ChevronDown aria-hidden="true" />
        </button>
      </div>
      <label className="pb-fi">
        <Search aria-hidden="true" />
        <span className="sr-only">Find a topic</span>
        <input value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Find any topic" autoComplete="off" />
      </label>
      {open && (
        <Picker
          anchor={btnRef}
          subjects={subjects}
          current={current}
          bookCount={bookCount}
          onPick={(k) => { setOpen(false); onSubject(k) }}
          onClose={(refocus) => { setOpen(false); if (refocus) btnRef.current?.focus() }}
        />
      )}
    </div>
  )
}

/** All subjects: grouped, typeable, like a command menu. */
function Picker({
  anchor, subjects, current, bookCount, onPick, onClose,
}: {
  anchor: React.RefObject<HTMLButtonElement | null>
  subjects: Subject[]
  current: string
  bookCount: number
  onPick: (key: string) => void
  onClose: (refocus: boolean) => void
}) {
  const [q, setQ] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number; width: number; maxHeight: number } | null>(null)

  useLayoutEffect(() => {
    const r = anchor.current?.getBoundingClientRect()
    if (!r) return
    const width = Math.min(760, window.innerWidth - 24)
    setPos({ width, left: Math.max(12, Math.min(r.right - width, window.innerWidth - width - 12)), top: r.bottom + 8, maxHeight: window.innerHeight - r.bottom - 28 })
  }, [anchor])
  // The box is drawn once its place is known: then the cursor goes into its search.
  useEffect(() => {
    if (pos) inputRef.current?.focus({ preventScroll: true })
  }, [pos])

  const close = useCallback((refocus: boolean) => onClose(refocus), [onClose])
  useEffect(() => {
    const down = (e: MouseEvent) => {
      const t = e.target as Node
      if (ref.current?.contains(t) || anchor.current?.contains(t)) return
      close(false)
    }
    const resize = () => close(false)
    document.addEventListener('mousedown', down)
    window.addEventListener('resize', resize)
    return () => {
      document.removeEventListener('mousedown', down)
      window.removeEventListener('resize', resize)
    }
  }, [anchor, close])

  const query = q.trim().toLowerCase()
  const hit = (s: Subject) =>
    !query || s.name.toLowerCase().includes(query) || s.books.some((b) => b.title.toLowerCase().includes(query)) || s.group.toLowerCase().startsWith(query)
  const groups = GROUPS.map((g) => ({ g, list: subjects.filter((s) => s.group === g && hit(s)) })).filter((x) => x.list.length)

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      close(true)
      return
    }
    const opts = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('.pb-sp') ?? [])
    if (e.key === 'Enter' && e.target === inputRef.current && opts[0]) {
      e.preventDefault()
      opts[0].click()
      return
    }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && opts.length) {
      e.preventDefault()
      const i = opts.indexOf(document.activeElement as HTMLButtonElement)
      opts[(i + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length].focus()
    }
  }

  if (!pos) return null
  return createPortal(
    <div ref={ref} className="pb-spick" role="dialog" aria-label="All subjects" style={pos} onKeyDown={onKey}>
      <label className="pb-fi">
        <Search aria-hidden="true" />
        <span className="sr-only">Find a subject</span>
        <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a subject or a book" autoComplete="off" />
        <span className="pb-kbd">{plural(subjects.length, 'subject')} {'·'} {plural(bookCount, 'book')}</span>
      </label>
      <div className="pb-sgroups">
        {groups.length === 0 && <p className="pb-none-s">No subject called that in your class.</p>}
        {groups.map(({ g, list }) => (
          <section key={g}>
            <p className="pb-col-h">{g}</p>
            {list.map((s) => (
              <button key={s.key} type="button" className={`pb-sp pb-f-${s.family}`} aria-current={s.key === current} onClick={() => onPick(s.key)}>
                <SubjectSquares />
                <span className="pb-spt">
                  <b>{s.name}</b>
                  <small>
                    {s.books.length > 1 ? `${s.books.length} books · ` : ''}
                    {plural(s.chapters, 'chapter')}
                    {s.gaps > 0 && <> {'·'} <em>{plural(s.gaps, 'gap')}</em></>}
                  </small>
                </span>
              </button>
            ))}
          </section>
        ))}
      </div>
    </div>,
    document.body,
  )
}
