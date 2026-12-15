'use client'

import { useState } from 'react'
import s from './auth.module.css'

export { s }

export function Heading({ title, lead }: { title: string; lead?: React.ReactNode }) {
  return (
    <>
      <h1 className={s.title}>{title}</h1>
      {lead && <p className={s.lead}>{lead}</p>}
    </>
  )
}

export function Field({
  id,
  label,
  hint,
  aside,
  children,
}: {
  id: string
  label: string
  hint?: React.ReactNode
  aside?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div>
      <div className={s.labelRow}>
        <label htmlFor={id} className={s.label}>{label}</label>
        {aside}
      </div>
      {children}
      {hint && <p id={`${id}-hint`} className={s.hint}>{hint}</p>}
    </div>
  )
}

export function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
  placeholder,
  describedBy,
}: {
  id: string
  value: string
  onChange: (v: string) => void
  autoComplete: 'current-password' | 'new-password'
  placeholder?: string
  describedBy?: string
}) {
  const [shown, setShown] = useState(false)
  return (
    <div className={s.pw}>
      <input
        id={id}
        className={s.input}
        type={shown ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        placeholder={placeholder}
        aria-describedby={describedBy}
        required
      />
      <button
        type="button"
        className={s.show}
        onClick={() => setShown((v) => !v)}
        aria-label={shown ? 'Hide password' : 'Show password'}
      >
        {shown ? 'Hide' : 'Show'}
      </button>
    </div>
  )
}

/** Two answers side by side, like student or teacher. */
export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: [T, string][]
  onChange: (v: T) => void
}) {
  return (
    <div role="group" aria-label={label}>
      <p className={s.label} aria-hidden="true">{label}</p>
      <div className={s.choice}>
        {options.map(([v, text]) => (
          <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  )
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  if (!children) return null
  return (
    <p className={s.error} role="alert">
      {children}
    </p>
  )
}

export function Go({ busy, idle, working }: { busy: boolean; idle: string; working: string }) {
  return (
    <button type="submit" className={s.go} disabled={busy} aria-busy={busy}>
      {busy ? working : idle}
    </button>
  )
}
