'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { usePathname } from 'next/navigation'
import { Check } from 'lucide-react'
import { useAuth } from '@/components/AuthProvider'
import ClassPicker, { loadClasses } from '@/components/practice/ClassPicker'
import { Kana } from '@/components/studylab/kana/Kana'
import { useActiveClass } from '@/lib/hooks/useActiveClass'
import { needsGenderPrompt } from '@/lib/gender'
import { classLabel, type ClassChoice } from '@/lib/student-class'
import {
  classPromptAllowedOn, holdTours, readSnooze, shouldPromptForClass, snoozeUntil, subscribeClassPrompt, tourIsOpen, writeSnooze,
} from '@/lib/class-prompt'
import './class-prompt.css'

/** After the page has painted: the prompt arrives on a settled page, not with it. */
const ARRIVE_MS = 450
/** The dialog's fade out, then it is gone. */
const LEAVE_MS = 170
/** How long the quiet "is your class now" stays. */
const CONFIRM_MS = 4200
/** A save that hasn't answered by now is cancelled and counts as failed, so a stalled phone connection can't hold the dialog. */
const SAVE_TIMEOUT_MS = 15000

const LINE = 'Pick your class so I can show your books.'
const FAIL = 'Couldn’t save your class. Try again.'
const TABBABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]'

type Phase = 'wait' | 'open' | 'leaving'

/**
 * Asks a student, once, for their class and curriculum (owner, 2026-12-08: every account had
 * none, and Practice, Settings and Gap Maps now follow it).
 *
 * A calm dialog over the page: Kana's one line, then Practice's class picker in its settings
 * mode with the likely class already chosen (`defaultClassFor`), so confirming is one tap.
 * "Save my class" saves it through `makeMine`; "Not now" (or Escape) lets it rest for the
 * session. Never over a quiz or Settings, never for a teacher, never once the curriculum is set,
 * and never on top of the gender question or a product tour. It holds the tours back while it
 * waits (lib/class-prompt.ts), so a first visit gets this first and the tour after.
 */
export default function ClassPrompt() {
  const { user } = useAuth()
  const pathname = usePathname() ?? ''
  const cls = useActiveClass()
  const tourOpen = useSyncExternalStore(subscribeClassPrompt, tourIsOpen, () => false)

  const [snoozed, setSnoozed] = useState<number | null>(() => readSnooze())
  // Answered on this page: whatever the profile says next, it is not asked again here.
  const [answered, setAnswered] = useState(false)
  const [phase, setPhase] = useState<Phase>('wait')
  const [confirm, setConfirm] = useState<{ id: number; choice: ClassChoice; out: boolean } | null>(null)

  const allowed = classPromptAllowedOn(pathname)
  const wants =
    !answered &&
    !!user &&
    user.profileComplete !== false &&
    shouldPromptForClass(user, snoozed, Date.now()) &&
    allowed
  // The gender question is asked first: one question at a time.
  const ready = wants && !needsGenderPrompt(user) && !tourOpen

  // Hold every tour while this waits to be asked or answered, and while its confirmation shows.
  const holding = wants || phase !== 'wait' || !!confirm
  useLayoutEffect(() => {
    holdTours(holding)
  }, [holding])
  useLayoutEffect(() => () => holdTours(false), [])

  // Fetch the classes early, so the picker opens with them in.
  const country = user?.country
  useEffect(() => {
    if (wants) void loadClasses(country).catch(() => {})
  }, [wants, country])

  useEffect(() => {
    if (!ready || phase !== 'wait') return
    const t = window.setTimeout(() => setPhase('open'), ARRIVE_MS)
    return () => window.clearTimeout(t)
  }, [ready, phase])

  // Back or Forward onto Settings (or out of the shell) while it is open: it steps aside, unanswered.
  useEffect(() => {
    if (phase === 'open' && !allowed) setPhase('wait')
  }, [phase, allowed])

  useEffect(() => {
    if (phase !== 'leaving') return
    const t = window.setTimeout(() => setPhase('wait'), LEAVE_MS)
    return () => window.clearTimeout(t)
  }, [phase])

  // The confirmation: a few seconds, then a short fade.
  useEffect(() => {
    if (!confirm) return
    const t = window.setTimeout(
      () => (confirm.out ? setConfirm(null) : setConfirm({ ...confirm, out: true })),
      confirm.out ? 220 : CONFIRM_MS,
    )
    return () => window.clearTimeout(t)
  }, [confirm])

  const later = useCallback(() => {
    const until = snoozeUntil(Date.now())
    writeSnooze(until)
    setSnoozed(until)
    setPhase('leaving')
  }, [])

  const saved = useCallback((choice: ClassChoice) => {
    setAnswered(true)
    // Belt and braces: if the profile somehow comes back without a curriculum, this session is still left alone.
    writeSnooze(snoozeUntil(Date.now()))
    setConfirm({ id: Date.now(), choice, out: false })
    // A save that lands after "Not now" only confirms: the dialog, already gone, doesn't come back to leave again.
    setPhase((p) => (p === 'open' ? 'leaving' : p))
  }, [])

  const label = confirm ? `${classLabel(confirm.choice)} is your class now.` : ''

  return (
    <>
      {/* Always here, so the confirmation is read out when it changes. */}
      <p className="sr-only" role="status">{label}</p>
      {(phase === 'open' || phase === 'leaving') &&
        createPortal(
          <PromptDialog key="class-prompt" leaving={phase === 'leaving'} cls={cls} country={country} onLater={later} onSaved={saved} />,
          document.body,
        )}
      {confirm &&
        createPortal(
          <div className="cp-toast-at" aria-hidden="true">
            <div key={confirm.id} className={`cp-toast${confirm.out ? ' cp-out' : ''}`}>
              <Check className="cp-toast-i" />
              <span>
                <b>{classLabel(confirm.choice)}</b> is your class now.
              </span>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}

function PromptDialog({ leaving, cls, country, onLater, onSaved }: {
  leaving: boolean
  cls: ReturnType<typeof useActiveClass>
  country: string | null | undefined
  onLater: () => void
  onSaved: (c: ClassChoice) => void
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  // Where the focus was before the dialog came: taken at the first render, before anything inside is focused.
  const [back] = useState<HTMLElement | null>(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null))
  const [draft, setDraft] = useState<{ choice: ClassChoice; ok: boolean }>({ choice: cls.saved, ok: false })
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)

  const onDraft = useCallback((choice: ClassChoice, ok: boolean) => {
    setDraft({ choice, ok })
    setFailed(false)
  }, [])

  // The focus goes in (the picker hands it on to the chosen curriculum once the classes are in),
  // and comes back where it was when the dialog goes.
  useEffect(() => {
    const box = boxRef.current
    if (box && !box.contains(document.activeElement)) box.focus({ preventScroll: true })
    return () => {
      if (back && back.isConnected && back !== document.body) back.focus({ preventScroll: true })
      else document.getElementById('main-content')?.focus({ preventScroll: true })
    }
  }, [back])

  // Modal: the focus can't wander behind it, and Escape is "Not now" wherever the focus is, even
  // while a save is on its way (a slow save mustn't trap anyone; if it lands, it is confirmed).
  const latest = useRef({ leaving, onLater })
  latest.current = { leaving, onLater }
  useEffect(() => {
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || latest.current.leaving) return
      // The page's own Escape (Practice's sheets) is not for this.
      e.preventDefault()
      e.stopPropagation()
      latest.current.onLater()
    }
    const focusIn = (e: FocusEvent) => {
      const box = boxRef.current
      if (box && !latest.current.leaving && e.target instanceof Node && !box.contains(e.target)) box.focus({ preventScroll: true })
    }
    window.addEventListener('keydown', key, true)
    document.addEventListener('focusin', focusIn)
    return () => {
      window.removeEventListener('keydown', key, true)
      document.removeEventListener('focusin', focusIn)
    }
  }, [])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab') return
    const box = boxRef.current
    if (!box) return
    const items = Array.from(box.querySelectorAll<HTMLElement>(TABBABLE)).filter(
      (el) => el.tabIndex >= 0 && el !== box && el.getClientRects().length > 0,
    )
    if (!items.length) {
      e.preventDefault()
      return
    }
    const first = items[0]
    const last = items[items.length - 1]
    const at = document.activeElement
    if (e.shiftKey && (at === first || at === box)) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && at === last) {
      e.preventDefault()
      first.focus()
    }
  }

  /**
   * Saved through `makeMine`, cancelled after SAVE_TIMEOUT_MS: a hang becomes the failure path. An
   * AbortController and a timer rather than AbortSignal.timeout, which older Safari doesn't have.
   * If "Not now" is pressed meanwhile, the save goes on; a late success still confirms (`onSaved`
   * belongs to the shell's ClassPrompt, which stays mounted).
   */
  const save = async () => {
    if (saving || leaving || !draft.ok) return
    const choice = draft.choice
    setSaving(true)
    setFailed(false)
    const stop = new AbortController()
    const timer = window.setTimeout(() => stop.abort(), SAVE_TIMEOUT_MS)
    try {
      await cls.makeMine(choice, { signal: stop.signal })
      onSaved(choice)
    } catch {
      setFailed(true)
    } finally {
      window.clearTimeout(timer)
      setSaving(false)
    }
  }

  return (
    <div className={`cp-scrim${leaving ? ' cp-out' : ''}`} onMouseDown={(e) => { if (e.target === e.currentTarget) e.preventDefault() }}>
      <div
        ref={boxRef}
        className="cp-box"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cp-line"
        aria-describedby="cp-fine"
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <div className="cp-head">
          <span className="cp-k" aria-hidden="true"><Kana pose="wave" size={64} /></span>
          <p className="cp-bub" id="cp-line">{LINE}</p>
        </div>
        {/* Names the class it suggests, so a student whose stored class is out of date notices before Save. */}
        <p className="cp-fine" id="cp-fine">
          We have you in <b>{classLabel(cls.saved)}</b>. Right? It decides the books in Practice, Gap Maps and Recall. You can change it in Settings.
        </p>
        <div className="cp-body">
          <ClassPicker
            mode="settings"
            foot={false}
            focusOnLoad
            country={country}
            active={cls.saved}
            saved={cls.saved}
            borrowed={false}
            onMakeMine={() => {}}
            onDraft={onDraft}
          />
        </div>
        {failed && <p className="cz-err cp-err" role="alert">{FAIL}</p>}
        <div className="cp-foot">
          {/* Never disabled: a save that hangs must not leave the student without a way out. */}
          <button type="button" className="cz-btn cz-s" onClick={onLater}>Not now</button>
          <button
            type="button"
            className="cz-btn cz-p cp-save"
            data-saving={saving || undefined}
            aria-disabled={saving || !draft.ok || undefined}
            onClick={() => void save()}
          >
            <span className="cp-save-a">Save my class</span>
            <span className="cp-save-b" aria-hidden="true">{'Saving…'}</span>
          </button>
        </div>
        <span className="sr-only" role="status">{saving ? 'Saving your class…' : ''}</span>
      </div>
    </div>
  )
}
