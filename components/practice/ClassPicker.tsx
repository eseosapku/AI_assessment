'use client'

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, GraduationCap, Undo2 } from 'lucide-react'
import { calm } from '@/components/studylab/gapmap/motion'
import { COUNTRIES, normalizeCountry } from '@/lib/countries'
import { classLabel, type ClassChoice } from '@/lib/student-class'
import {
  classListCountry, curriculumCards, footState, gradeGroups, sameName, switchCurriculum, toCountryClasses, type CountryClass,
} from './classChoice'
import { plural, type Line } from './model'
import './class-picker.css'

// ── the country's classes: asked for once per country while the page lives ──

const lists = new Map<string, Promise<CountryClass[]>>()

/** The country's school classes and their books (/api/classes). Safe to call early: the answer is shared. */
export function loadClasses(country: string | null | undefined): Promise<CountryClass[]> {
  const c = classListCountry(country)
  let p = lists.get(c)
  if (!p) {
    p = fetch(`/api/classes?country=${c}`).then(async (res) => {
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || 'Could not load the classes.')
      return toCountryClasses(json?.data)
    })
    // A failed answer is not kept: the next open asks again.
    p.catch(() => lists.delete(c))
    lists.set(c, p)
  }
  return p
}

function useCountryClasses(country: string | null | undefined) {
  const [state, setState] = useState<{ list: CountryClass[] | null; error: boolean }>({ list: null, error: false })
  const [tries, setTries] = useState(0)
  useEffect(() => {
    let live = true
    setState((s) => ({ list: s.list, error: false }))
    loadClasses(country)
      .then((list) => { if (live) setState({ list, error: false }) })
      .catch(() => { if (live) setState({ list: null, error: true }) })
    return () => { live = false }
  }, [country, tries])
  return { ...state, retry: () => setTries((t) => t + 1) }
}

/** Arrow keys, Home and End move through a radio group and choose, as radios do. Options that are off are skipped. */
function radioKeys(e: KeyboardEvent<HTMLElement>) {
  const step: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }
  const opts = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=radio]:not(:disabled)'))
  if (!opts.length) return
  const at = opts.indexOf(document.activeElement as HTMLButtonElement)
  let to: number
  if (e.key in step) to = at < 0 ? 0 : (at + step[e.key] + opts.length) % opts.length
  else if (e.key === 'Home') to = 0
  else if (e.key === 'End') to = opts.length - 1
  else return
  e.preventDefault()
  opts[to].focus()
  opts[to].click()
}

// ── the picker ─────────────────────────────────────────────────────────────

export type ClassPickerProps = {
  /** practice: "Just for this quiz" or "Make it my class". settings: "Make it my class" only. */
  mode: 'practice' | 'settings'
  /** The student's country: it decides the curricula and the classes. */
  country: string | null | undefined
  /** The class Practice is showing (the borrowed one, or the student's own). */
  active: ClassChoice
  /** The student's own class, on the profile. */
  saved: ClassChoice
  /** Whether `active` is borrowed just for this quiz. */
  borrowed: boolean
  /** Practice: show this class just for this quiz. */
  onBorrow?: (c: ClassChoice) => void
  /** Save this class on the profile. A rejection shows "Couldn't save your class. Try again." and changes nothing. */
  onMakeMine: (c: ClassChoice) => Promise<void> | void
  /** Practice: back to the student's own class. */
  onBack?: () => void
  /** Move the focus to the chosen curriculum once the classes are in (the popover does). */
  focusOnLoad?: boolean
  /**
   * False: no foot. The caller has its own buttons (the shell's class prompt, where the class shown is
   * already the saved one, so the foot would only say "This is your class"). Default true.
   */
  foot?: boolean
  /** The class being looked at, and whether it can be chosen (the classes are in and it has books). */
  onDraft?: (c: ClassChoice, canChoose: boolean) => void
}

/**
 * Choose a class: the curricula offered in the student's country, then the grade
 * (Rwanda: Primary and Secondary; Nigeria: Primary, Junior and Senior secondary),
 * with the chosen grade's book count. It owns only what is being looked at; the
 * class itself comes in as props and goes out through the callbacks, so Practice
 * and Settings each keep their own one `useActiveClass`.
 */
export default function ClassPicker({ mode, country, active, saved, borrowed, onBorrow, onMakeMine, onBack, focusOnLoad = false, foot: showFoot = true, onDraft }: ClassPickerProps) {
  const uid = useId().replace(/:/g, '')
  const start = mode === 'settings' ? saved : active
  const startKey = `${start.className}|${start.curriculum}`
  const [draft, setDraftState] = useState<ClassChoice>(start)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  // A class that changes from outside (saved in Settings, borrowed in Practice) is the one looked at again.
  useEffect(() => {
    setDraftState(start)
    setFailed(false)
  }, [startKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const setDraft = (c: ClassChoice) => {
    setDraftState(c)
    setFailed(false)
  }
  const { list, error, retry } = useCountryClasses(country)
  const rootRef = useRef<HTMLDivElement>(null)

  // The popover holds the focus itself until the classes are in, then hands it to the chosen curriculum.
  const focused = useRef(false)
  useEffect(() => {
    if (!focusOnLoad || !list || focused.current) return
    focused.current = true
    const root = rootRef.current
    const box = root?.closest<HTMLElement>('[role=dialog]')
    if (box && document.activeElement !== box && box.contains(document.activeElement)) return
    root?.querySelector<HTMLElement>('[role=radio][aria-checked=true]')?.focus({ preventScroll: true })
  }, [list, focusOnLoad])

  const cc = normalizeCountry(country)
  const where = cc === 'INT' ? null : COUNTRIES[cc]?.name ?? null
  const ng = classListCountry(country) === 'NG'
  const cards = list ? curriculumCards(country, list, [draft.curriculum]) : []
  const groups = list ? gradeGroups(country, list, draft.curriculum) : []
  const grades = groups.flatMap((g) => g.grades)
  const at = grades.find((g) => sameName(g.className, draft.className)) ?? null
  // With nothing chosen (a class this country doesn't list), the first grade that can be chosen takes the Tab stop.
  const tabStop = at ?? grades.find((g) => g.has) ?? null
  const foot = footState(mode, draft, active, saved, borrowed)
  const canChoose = !!list && !!at?.has
  const told = useRef(onDraft)
  told.current = onDraft
  useEffect(() => {
    told.current?.(draft, canChoose)
  }, [draft, canChoose])

  const make = async () => {
    if (saving || !canChoose) return
    setSaving(true)
    setFailed(false)
    try {
      await onMakeMine(draft)
    } catch {
      setFailed(true)
    } finally {
      setSaving(false)
    }
  }
  const mine = (
    <button
      type="button"
      className="cz-btn cz-p cz-mk"
      data-saving={saving || undefined}
      aria-disabled={saving || !canChoose || undefined}
      onClick={make}
    >
      <span className="cz-mk-a">Make it my class</span>
      <span className="cz-mk-b" aria-hidden="true">{'Saving…'}</span>
    </button>
  )

  return (
    <div ref={rootRef} className="cz" data-mode={mode}>
      {!list ? (
        error ? (
          <p className="cz-wait" role="alert">
            {'The classes didn’t load. '}
            <button type="button" className="cz-lnk" onClick={retry}>Try again</button>
          </p>
        ) : (
          <p className="cz-wait" role="status">{'Loading the classes…'}</p>
        )
      ) : (
        <>
          <div>
            <p className="cz-h" id={`${uid}-cur`}>Curriculum{where && <small>in {where}</small>}</p>
            <div className="cz-curs" role="radiogroup" aria-labelledby={`${uid}-cur`} onKeyDown={radioKeys}>
              {cards.map((c) => {
                const on = c.numeric === draft.curriculum
                return (
                  <button
                    key={c.numeric}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    tabIndex={on ? 0 : -1}
                    className="cz-cu"
                    onClick={() => { if (!on) setDraft(switchCurriculum(draft, c.numeric, list)) }}
                  >
                    <b>{c.name}</b>
                    <small>{plural(c.classes, 'class', 'classes')}</small>
                  </button>
                )
              })}
            </div>
          </div>
          <div>
            <p className="cz-h" id={`${uid}-g`}>
              {ng ? 'Class' : 'Grade'}
              {!ng && draft.curriculum === 0 && <small>REB years shown under each</small>}
            </p>
            <div className="cz-gs" role="radiogroup" aria-labelledby={`${uid}-g`} onKeyDown={radioKeys}>
              {groups.map((g) => (
                <div key={g.head} className="cz-grp">
                  <span className="cz-gh" aria-hidden="true">{g.head}</span>
                  <span className="cz-row">
                    {g.grades.map((x) => {
                      const on = at?.className === x.className
                      return (
                        <button
                          key={x.className}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          aria-label={x.has ? x.label : `${x.label}, no books yet`}
                          tabIndex={tabStop?.className === x.className ? 0 : -1}
                          disabled={!x.has && !on}
                          className="cz-g"
                          onClick={() => { if (!on) setDraft({ className: x.className, curriculum: draft.curriculum }) }}
                        >
                          <b>{x.short}</b>
                          {x.sub && <small>{x.sub}</small>}
                        </button>
                      )
                    })}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <p className="cz-sum" aria-live="polite">
            <b>{classLabel(draft)}</b> {'·'} {at && at.books ? plural(at.books, 'book') : 'no books yet'}
          </p>
        </>
      )}
      {failed && <p className="cz-err" role="alert">{'Couldn’t save your class. Try again.'}</p>}
      <span className="sr-only" role="status">{saving ? 'Saving your class…' : ''}</span>
      {showFoot && <div className="cz-foot">
        {foot === 'mine' && <p className="cz-same"><Check aria-hidden="true" />This is your class</p>}
        {foot === 'back' && (
          <>
            <p className="cz-same cz-quiet">This is your class</p>
            <button type="button" className="cz-btn cz-p" onClick={onBack}>Back to my class</button>
          </>
        )}
        {foot === 'borrowed' && (
          <>
            <p className="cz-same"><Check aria-hidden="true" />Showing it for this quiz</p>
            <button type="button" className="cz-btn cz-s" onClick={onBack}>Back to my class</button>
            {mine}
          </>
        )}
        {foot === 'choose' && (
          <>
            {mode === 'practice' && (
              <button type="button" className="cz-btn cz-s" disabled={!canChoose || saving} onClick={() => onBorrow?.(draft)}>
                Just for this quiz
              </button>
            )}
            {mine}
          </>
        )}
      </div>}
      {mode === 'practice' && foot === 'choose' && <p className="cz-fine">{'“Make it my class” saves it in Settings.'}</p>}
    </div>
  )
}

// ── Practice: the class button, the popover, the note ─────────────────────

const TABBABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]'

/** The class in Practice's head: grade, then curriculum; "this quiz" when it is borrowed. It opens the picker. */
export function ClassButton({ choice, borrowed, open, locked, onOpen, buttonRef, country }: {
  choice: ClassChoice
  borrowed: boolean
  open: boolean
  /** While a quiz is written the class can't change. */
  locked: boolean
  onOpen: () => void
  buttonRef: RefObject<HTMLButtonElement>
  country: string | null | undefined
}) {
  const label = classLabel(choice)
  const [grade, ...rest] = label.split(' · ')
  const warm = () => { void loadClasses(country).catch(() => {}) }
  return (
    <button
      ref={buttonRef}
      type="button"
      className={`pb-cl pb-clb${borrowed ? ' pb-clb-tq' : ''}`}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-disabled={locked || undefined}
      aria-label={`Class: ${label}${borrowed ? ', just for this quiz' : ''}. Change`}
      title={locked ? 'Your quiz is being written' : undefined}
      onPointerEnter={warm}
      onFocus={warm}
      onClick={() => { if (!locked) onOpen() }}
    >
      <GraduationCap className="pb-clb-cap" aria-hidden="true" />
      <span className="pb-clb-t" title={label}>
        <b>{grade}</b>
        {(borrowed || rest.length > 0) && (
          <span className="pb-clb-c">
            {borrowed && <em className="pb-tq">this quiz</em>}
            {rest.join(' · ')}
          </span>
        )}
      </span>
      <ChevronDown className="pb-clb-chv" aria-hidden="true" />
    </button>
  )
}

/**
 * Practice's picker: a dialog under the class button. The focus goes in; Escape
 * closes it and gives the focus back to the button; a click outside closes it.
 */
export function ClassPopover({ anchor, onClose, ...picker }: Omit<ClassPickerProps, 'mode' | 'focusOnLoad'> & {
  anchor: RefObject<HTMLButtonElement | null>
  /** `refocus`: give the focus back to the class button. */
  onClose: (refocus: boolean) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const titleId = useId().replace(/:/g, '')
  const [pos, setPos] = useState<{ left: number; top: number; width: number; maxHeight: number } | null>(null)

  useLayoutEffect(() => {
    const r = anchor.current?.getBoundingClientRect()
    if (!r) return
    const width = Math.min(470, window.innerWidth - 24)
    setPos({
      width,
      left: Math.max(12, Math.min(r.right - width, window.innerWidth - width - 12)),
      top: r.bottom + 8,
      maxHeight: Math.max(240, window.innerHeight - r.bottom - 24),
    })
  }, [anchor])
  // Placed: the focus goes in (the picker moves it on to the chosen curriculum once the classes are in).
  const placed = !!pos
  useEffect(() => {
    if (placed) ref.current?.focus({ preventScroll: true })
  }, [placed])

  const close = useCallback((refocus: boolean) => onClose(refocus), [onClose])
  useEffect(() => {
    const down = (e: MouseEvent) => {
      const t = e.target as Node
      if (ref.current?.contains(t) || anchor.current?.contains(t)) return
      close(false)
    }
    // Only a change of width closes it: a phone's address bar showing or hiding is not a reason.
    const w0 = window.innerWidth
    const resize = () => { if (window.innerWidth !== w0) close(false) }
    // Escape on the class button itself closes it too (inside the picker, its own handler does).
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && anchor.current && anchor.current === document.activeElement) close(true)
    }
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key)
    window.addEventListener('resize', resize)
    return () => {
      document.removeEventListener('mousedown', down)
      document.removeEventListener('keydown', key)
      window.removeEventListener('resize', resize)
    }
  }, [anchor, close])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Tab') return tabOut(e)
    if (e.key !== 'Escape') return
    // Practice's own Escape (the parts row, the phone sheet) is not for this.
    e.stopPropagation()
    close(true)
  }
  // The picker sits at the end of the page. Tab past its edges goes on from the class button,
  // as if the picker sat right after it: back to the button, or on to what follows it.
  const tabOut = (e: KeyboardEvent<HTMLDivElement>) => {
    const box = ref.current
    const usable = (el: HTMLElement) => el.tabIndex >= 0 && !el.closest('[inert]') && el.getClientRects().length > 0
    const inside = Array.from(box?.querySelectorAll<HTMLElement>(TABBABLE) ?? []).filter(usable)
    const at = document.activeElement
    if (e.shiftKey && (at === box || at === inside[0])) {
      e.preventDefault()
      close(true)
    } else if (!e.shiftKey && (at === inside[inside.length - 1] || !inside.length)) {
      e.preventDefault()
      const page = Array.from(document.querySelectorAll<HTMLElement>(TABBABLE)).filter((el) => usable(el) && !box?.contains(el))
      const next = page[page.indexOf(anchor.current as HTMLElement) + 1]
      close(false)
      next?.focus()
    }
  }
  // Tabbing out of the picker closes it, as a click outside does.
  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    const to = e.relatedTarget as Node | null
    if (to && !ref.current?.contains(to) && !anchor.current?.contains(to)) close(false)
  }

  if (!pos) return null
  return createPortal(
    <div ref={ref} className="cz-pop" role="dialog" aria-labelledby={titleId} tabIndex={-1} style={pos} onKeyDown={onKeyDown} onBlur={onBlur}>
      <p className="cz-t" id={titleId}>Your class</p>
      <p className="cz-d">Your class is <b>{classLabel(picker.saved)}</b>. It shapes Practice, Gap Maps and Recall.</p>
      <ClassPicker mode="practice" focusOnLoad {...picker} />
    </div>,
    document.body,
  )
}

/**
 * The note after a change, with Undo: about six seconds at the top of the grid, counted once the
 * new class's books are in (`wait`). Pointing at it or focusing it holds it; it fades out (at once
 * under reduced motion).
 */
export function ClassNote({ line, busy, wait = false, onUndo, onDone }: {
  line: Line
  /** An Undo is being saved. */
  busy: boolean
  /** The books are still loading: the six seconds haven't started. */
  wait?: boolean
  onUndo: () => void
  onDone: () => void
}) {
  const [hold, setHold] = useState(false)
  const [out, setOut] = useState(false)
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => {
    setOut(false)
    if (hold || busy || wait) return
    let fade = 0
    const t = window.setTimeout(() => {
      if (calm()) return done.current()
      setOut(true)
      fade = window.setTimeout(() => done.current(), 200)
    }, 6000)
    return () => {
      window.clearTimeout(t)
      window.clearTimeout(fade)
    }
  }, [hold, busy, wait, line])
  const text: ReactNode[] = line.map((p, i) => (typeof p === 'string' ? <span key={i}>{p}</span> : <b key={i}>{p.b}</b>))
  return (
    <div
      className={`pb-cznote${out ? ' pb-out' : ''}`}
      onPointerEnter={() => setHold(true)}
      onPointerLeave={() => setHold(false)}
      onFocus={() => setHold(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHold(false) }}
    >
      <span>{text}</span>
      <button type="button" className="pb-cznote-u" disabled={busy} onClick={onUndo}>
        <Undo2 aria-hidden="true" />
        Undo
      </button>
    </div>
  )
}
