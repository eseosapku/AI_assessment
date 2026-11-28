'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Check, Clock, Eye, EyeOff, Lightbulb, Plus, TimerOff } from 'lucide-react'
import { useDialogBehavior, usePopoverBehavior } from '@/components/ui/Modal'
import { Kana } from '@/components/studylab/kana/Kana'
import { describeRemaining, formatRemaining } from '@/lib/assessment-timer'
import { numberLabel, type NumberState } from './quiz-sit'
import s from './QuizSit.module.css'

const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ')

/** Two plain bars, as in the approved mockup. */
export function PauseGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2.1} strokeLinecap="round" aria-hidden>
      <path d="M9 5v14M15 5v14" />
    </svg>
  )
}

/** Kana, small, for the two places she appears while a quiz is sat. */
export function KanaTip() {
  return (
    <span className={s.kn} aria-hidden>
      <Kana pose="point" size={44} />
    </span>
  )
}

// ── Timer ────────────────────────────────────────────────────────────────────

/**
 * The time-left pill. On a practice quiz tapping it opens a small menu: add
 * five minutes, hide the timer, or turn the time limit off. A class
 * assignment keeps its time, so there it is a plain readout.
 */
export function TimerPill({
  remaining,
  low,
  hidden,
  limitDisabled,
  canExtend,
  canDisable,
  onAdd5,
  onToggleHidden,
  onTurnOff,
}: {
  remaining: number
  low: boolean
  hidden: boolean
  limitDisabled: boolean
  canExtend: boolean
  canDisable: boolean
  onAdd5: () => void
  onToggleHidden: () => void
  onTurnOff: () => void
}) {
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const menuId = useId()
  const close = useRef(() => setOpen(false)).current
  usePopoverBehavior({ open, onClose: close })

  const adjustable = !limitDisabled && (canExtend || canDisable)

  useEffect(() => {
    if (!open) return
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    const away = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])

  const face = limitDisabled ? (
    <>
      <Clock className={s.icon} aria-hidden />
      <b>No limit</b>
    </>
  ) : hidden ? (
    <>
      <Eye className={s.icon} aria-hidden />
      <small>Show timer</small>
    </>
  ) : (
    <>
      <Clock className={s.icon} aria-hidden />
      <b aria-hidden>{formatRemaining(remaining)}</b>
      <small aria-hidden>left</small>
    </>
  )
  const spoken = limitDisabled ? 'No time limit' : hidden ? 'Timer hidden' : describeRemaining(remaining)

  if (!adjustable) {
    return (
      <div className={s.tw}>
        <div className={cx(s.pill, s.timer, s.fixed, low && !hidden && s.low)}>
          {face}
          <span className={s.sr}>{spoken}</span>
        </div>
      </div>
    )
  }

  const pick = (fn: () => void) => () => {
    fn()
    setOpen(false)
  }

  return (
    <div className={s.tw} ref={wrap}>
      <button
        type="button"
        className={cx(s.pill, s.timer, low && !hidden && s.low)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`${spoken}. Timer options`}
        onClick={() => setOpen((v) => !v)}
      >
        {face}
      </button>
      {open && (
        <div
          ref={menu}
          id={menuId}
          role="menu"
          aria-label="Timer"
          className={s.tmenu}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
            e.preventDefault()
            const items = Array.from(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])
            const at = items.indexOf(document.activeElement as HTMLElement)
            const next = (at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
            items[next]?.focus()
          }}
        >
          {canExtend && (
            <button type="button" role="menuitem" onClick={pick(onAdd5)}>
              <Plus className={s.icon} aria-hidden />
              Add 5 minutes
            </button>
          )}
          <button type="button" role="menuitem" onClick={pick(onToggleHidden)}>
            {hidden ? <Eye className={s.icon} aria-hidden /> : <EyeOff className={s.icon} aria-hidden />}
            {hidden ? 'Show the timer' : 'Hide the timer'}
          </button>
          {canDisable && (
            <button type="button" role="menuitem" onClick={pick(onTurnOff)}>
              <TimerOff className={s.icon} aria-hidden />
              Turn off the time limit
            </button>
          )}
        </div>
      )}
    </div>
  )
}

// ── Number row ───────────────────────────────────────────────────────────────

export function NumberRow({
  numbers,
  currentGroup,
  answered,
  total,
  flagged,
  pace,
  onGo,
}: {
  numbers: { number: number; state: NumberState }[]
  currentGroup: number
  answered: number
  total: number
  flagged: number
  pace: { message: string; color: string; mark: string } | null
  onGo: (groupIndex: number) => void
}) {
  const box = useRef<HTMLElement>(null)

  // On a phone the row scrolls sideways; keep the current number in view.
  useEffect(() => {
    const el = box.current
    if (!el || el.scrollWidth <= el.clientWidth) return
    const cur = el.querySelector<HTMLElement>('[aria-current="step"]')
    if (!cur) return
    const b = el.getBoundingClientRect()
    const c = cur.getBoundingClientRect()
    el.scrollLeft += c.left + c.width / 2 - (b.left + b.width / 2)
  }, [currentGroup])

  return (
    <div className={s.strip}>
      <div className={s.col}>
        <nav className={s.nums} aria-label="Questions" ref={box}>
          {numbers.map(({ number, state }, i) => (
            <button
              key={number}
              type="button"
              className={cx(s.tq, state.current && s.cur, state.answered && s.done, state.seen && s.seen, state.flagged && s.flag)}
              aria-current={state.current ? 'step' : undefined}
              aria-label={numberLabel(number, state)}
              onClick={() => onGo(i)}
            >
              {number}
            </button>
          ))}
        </nav>
        <div className={s.prog}>
          <span>
            {answered} of {total} answered
          </span>
          <span className={s.pbar} aria-hidden>
            <i style={{ width: `${total > 0 ? (answered / total) * 100 : 0}%` }} />
          </span>
          {flagged > 0 && <span className={s.fl}>{flagged} flagged</span>}
          {pace && (
            <span className={s.pace} role="status" aria-live="polite" style={{ color: pace.color }}>
              <span aria-hidden>{pace.mark}</span>
              {pace.message}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Back and Next ────────────────────────────────────────────────────────────

/**
 * Back and Next float at fixed positions with no bar behind them, so they are
 * in the same place on every question. Back is hidden on the first question
 * with visibility only, so Next never moves; on the last question Next
 * becomes Submit in the same place.
 */
export function FloatingNav({
  showBack,
  isLast,
  hidden,
  backTo,
  onBack,
  onNext,
}: {
  showBack: boolean
  isLast: boolean
  hidden: boolean
  backTo: number
  onBack: () => void
  onNext: () => void
}) {
  if (hidden) return null
  return (
    <>
      <button
        type="button"
        className={cx(s.navb, s.back)}
        style={{ visibility: showBack ? 'visible' : 'hidden' }}
        aria-hidden={!showBack}
        tabIndex={showBack ? 0 : -1}
        aria-label={`Back to question ${backTo}`}
        onClick={onBack}
      >
        <ArrowLeft className={s.icon} strokeWidth={2.4} aria-hidden />
        Back
      </button>
      <button
        type="button"
        className={cx(s.navb, s.next)}
        aria-label={isLast ? 'Submit your paper' : 'Next question'}
        onClick={onNext}
      >
        {isLast ? 'Submit' : 'Next'}
        {isLast ? (
          <Check className={s.icon} strokeWidth={2.4} aria-hidden />
        ) : (
          <ArrowRight className={s.icon} strokeWidth={2.4} aria-hidden />
        )}
      </button>
    </>
  )
}

// ── Dialogs ──────────────────────────────────────────────────────────────────

/** A small centred dialog: focus moves in, is held there, and goes back on close. */
export function QuizDialog({
  open,
  onClose,
  labelledBy,
  className,
  children,
  live,
}: {
  open: boolean
  /** Must be a stable function: the dialog re-focuses when it changes. */
  onClose: () => void
  labelledBy: string
  className?: string
  children: ReactNode
  /** Announce the content, for the submitting state. */
  live?: boolean
}) {
  const { ref, dialogProps } = useDialogBehavior({ open, onClose, labelledBy })
  if (!open) return null
  return (
    <div className={s.scrim}>
      <div
        ref={ref}
        {...dialogProps}
        className={cx(s.dlg, className)}
        {...(live ? { 'aria-live': 'assertive' as const } : {})}
      >
        {children}
      </div>
    </div>
  )
}

/** The paused state: the question blurred behind a card, and the timer stopped. */
export function PauseCard({
  open,
  onResume,
  remaining,
  timerShown,
  saved,
}: {
  open: boolean
  onResume: () => void
  remaining: number
  timerShown: boolean
  saved: boolean
}) {
  const { ref, dialogProps } = useDialogBehavior({ open, onClose: onResume, labelledBy: 'quiz-paused-title' })
  if (!open) return null
  return (
    <div className={s.pausev}>
      <div ref={ref} {...dialogProps} className={s.dlg}>
        <div className={s.dh}>
          <h2 id="quiz-paused-title">Paused</h2>
        </div>
        <p>
          The timer has stopped
          {timerShown ? (
            <>
              {' '}with <b>{formatRemaining(remaining)}</b> left
            </>
          ) : null}
          .{saved ? ' Your answers are saved.' : ''}
        </p>
        <div className={s.drow}>
          <button type="button" className={s.btnp} onClick={onResume}>
            Carry on
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Hint ─────────────────────────────────────────────────────────────────────

/** One hint behind a button. The page remounts it per question, so it starts shut. */
export function QuizHint({ hints }: { hints: string[] }) {
  const [open, setOpen] = useState(false)
  const hint = hints.map((h) => String(h ?? '').trim()).find(Boolean) ?? ''
  if (!hint) return null
  if (!open) {
    return (
      <button type="button" className={s.hintb} onClick={() => setOpen(true)}>
        <Lightbulb className={s.icon} aria-hidden />
        Show a hint
      </button>
    )
  }
  return (
    <div className={s.hint} role="note">
      <b>Hint</b>
      {hint}
    </div>
  )
}
