'use client'

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Check, Eye, EyeOff } from 'lucide-react'
import { sectionTitle, type SectionKey } from './model'

/**
 * The parts every Settings section shares: the section with its heading and its
 * quiet "Saved", a row (label and help on the left, one control on the right),
 * the fixed foot with its own Save, and a switch.
 */

// ── the quiet "Saved" by a section's heading ───────────────────────────────

export type Flash = { text: ReactNode | null; on: boolean; show: (text?: ReactNode, ms?: number) => void }

/** "Saved" by the heading for a moment, then it fades and its words go, so a screen reader doesn't find it later. */
export function useFlash(): Flash {
  const [state, setState] = useState<{ text: ReactNode | null; on: boolean }>({ text: null, on: false })
  const timers = useRef<number[]>([])
  const clear = () => {
    timers.current.forEach((t) => window.clearTimeout(t))
    timers.current = []
  }
  useEffect(() => clear, [])
  const show = useCallback((text: ReactNode = 'Saved', ms = 2600) => {
    clear()
    setState({ text, on: true })
    timers.current.push(window.setTimeout(() => setState((s) => ({ ...s, on: false })), ms))
    timers.current.push(window.setTimeout(() => setState({ text: null, on: false }), ms + 300))
  }, [])
  return { ...state, show }
}

// ── a section ──────────────────────────────────────────────────────────────

export function Section({ k, sub, flash, isNew = false, card = true, children, after }: {
  k: SectionKey
  sub?: ReactNode
  flash?: Flash
  /** The "New" badge (the Class section). */
  isNew?: boolean
  /** false: the children bring their own cards. */
  card?: boolean
  children: ReactNode
  /** After the card, still in the section. */
  after?: ReactNode
}) {
  return (
    <section className="st-sec" id={`st-${k}`} data-sec={k} aria-labelledby={`st-${k}-h`}>
      <div className="st-sh">
        <h2 id={`st-${k}-h`} tabIndex={-1}>
          {sectionTitle(k)}
          {isNew && <em className="st-new">New</em>}
        </h2>
        <span className={`st-saved${flash?.on ? ' on' : ''}`} role="status" aria-live="polite">
          {flash?.text && (
            <>
              <Check aria-hidden="true" />
              {flash.text}
            </>
          )}
        </span>
      </div>
      {sub && <p className="st-sub">{sub}</p>}
      {card ? <div className="st-card">{children}</div> : children}
      {after}
    </section>
  )
}

// ── a row ──────────────────────────────────────────────────────────────────

export function Row({ label, help, htmlFor, children, className = '' }: {
  label: ReactNode
  help?: ReactNode
  /** The control the label names, when it is one field. */
  htmlFor?: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={`st-row ${className}`}>
      <div className="st-l">
        {htmlFor ? <label htmlFor={htmlFor}>{label}</label> : <b>{label}</b>}
        {help && <small>{help}</small>}
      </div>
      <div className="st-c">{children}</div>
    </div>
  )
}

// ── the fixed foot: status on the left, its own Save on the right ─────────

/**
 * The Save for typed fields. It sits in one place and never moves or changes size:
 * quiet (aria-disabled) until there is something to save; "Saving…" sits in the same cell.
 */
export function SaveFoot({ label, ready, busy, onSave, status, bad = false }: {
  label: string
  ready: boolean
  busy: boolean
  onSave: () => void
  status: ReactNode
  /** The status is a problem: it is read out at once. */
  bad?: boolean
}) {
  const off = !ready || busy
  return (
    <div className="st-foot">
      {/* Both regions stay in place, so a change to either is read out. */}
      <span className={`st-fs${bad ? ' st-bad' : ''}`}>
        <span role="status" className="st-fs-i">{bad ? null : status}</span>
        <span role="alert" className="st-fs-i">{bad ? status : null}</span>
      </span>
      <button
        type="button"
        className="st-btn st-btn-p"
        aria-disabled={off || undefined}
        data-busy={busy || undefined}
        onClick={() => { if (!off) onSave() }}
      >
        <span className="st-btn-a">{label}</span>
        <span className="st-btn-b" aria-hidden="true">{'Saving…'}</span>
      </button>
    </div>
  )
}

export function Done({ children }: { children: ReactNode }) {
  return (
    <>
      <Check aria-hidden="true" />
      {children}
    </>
  )
}

// ── a switch: a whole row that turns one thing on or off ──────────────────

export function SwitchRow({ label, help, on, onToggle }: { label: string; help: string; on: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="st-row st-tog" role="switch" aria-checked={on} onClick={onToggle}>
      <span className="st-l">
        <b>{label}</b>
        <small>{help}</small>
      </span>
      <span className="st-c">
        <span className={`st-sw${on ? ' on' : ''}`} aria-hidden="true"><i /></span>
      </span>
    </button>
  )
}

// ── a password field with show and hide ───────────────────────────────────

export function PasswordField({ id, label, value, onChange, autoComplete, onEnter }: {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  autoComplete: 'current-password' | 'new-password'
  onEnter?: () => void
}) {
  const [show, setShow] = useState(false)
  return (
    <div className="st-pw">
      <label htmlFor={id}>{label}</label>
      <span className="st-pwf">
        <input
          id={id}
          className="st-in"
          type={show ? 'text' : 'password'}
          value={value}
          autoComplete={autoComplete}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && onEnter) {
              e.preventDefault()
              onEnter()
            }
          }}
        />
        <button type="button" className="st-eye" aria-label={`Show ${label.toLowerCase()}`} aria-pressed={show} onClick={() => setShow((s) => !s)}>
          {show ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </button>
      </span>
    </div>
  )
}

/** Arrow keys, Home and End move through a radio group and choose, as radios do. */
export function radioKeys(e: KeyboardEvent<HTMLElement>) {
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

/** The logo's four squares in a subject's colour: the mark on a subject chip. */
export function SubjectSquares() {
  return (
    <svg className="st-sq" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <g fill="var(--st-sa, var(--ss-accent))">
        <rect x="3" y="3" width="15" height="15" rx="4.5" />
        <rect x="22" y="3" width="15" height="15" rx="4.5" fillOpacity=".45" />
        <rect x="3" y="22" width="15" height="15" rx="4.5" fillOpacity=".45" />
        <rect x="22" y="22" width="15" height="15" rx="4.5" />
      </g>
    </svg>
  )
}
