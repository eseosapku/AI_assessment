'use client'

import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import s from './QuizSit.module.css'

/**
 * A typed answer on ruled lines, like a printed paper.
 *
 * The rules are a background gradient at the line height and the text is
 * pushed down so its baseline sits just above each rule. The box grows a
 * whole line at a time, so the rules and the text never drift apart.
 */
export function RuledAnswer({
  value,
  onChange,
  rows = 1,
  label,
  placeholder,
  id,
  className = '',
  describedBy,
}: {
  value: string
  onChange: (value: string) => void
  /** Lines shown when empty. One line means a single-line answer: Enter does nothing. */
  rows?: number
  /** Spoken name of the box. */
  label: string
  placeholder?: string
  id?: string
  className?: string
  describedBy?: string
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const singleLine = rows === 1

  const fit = useCallback(() => {
    const t = ref.current
    if (!t) return
    const cs = getComputedStyle(t)
    const line = parseFloat(cs.lineHeight) || 40
    const pad = parseFloat(cs.paddingTop) || 9
    t.style.height = 'auto'
    const need = Math.ceil((t.scrollHeight - pad) / line) * line + pad
    t.style.height = `${Math.max(rows * line + pad, need)}px`
  }, [rows])

  useLayoutEffect(fit, [value, fit])
  useEffect(() => {
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [fit])

  return (
    <label className={`${s.rbox} ${className}`}>
      <span className={s.sr}>{label}</span>
      <textarea
        ref={ref}
        id={id}
        rows={rows}
        className={s.ruled}
        value={value}
        placeholder={placeholder}
        aria-describedby={describedBy}
        spellCheck={false}
        autoComplete="off"
        autoCapitalize="sentences"
        onChange={(e) => onChange(singleLine ? e.target.value.replace(/[\r\n]+/g, ' ') : e.target.value)}
        onKeyDown={(e) => {
          if (singleLine && e.key === 'Enter') e.preventDefault()
        }}
      />
    </label>
  )
}
