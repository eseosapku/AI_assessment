'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { apiUrl } from '@/lib/api-url'
import { ErrorNote, Field, Go, Heading, PasswordInput, s } from './auth/parts'

/** The six-digit code, typed onto six tiles. One real input underneath keeps paste and phone autofill working. */
function CodeTiles({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [focused, setFocused] = useState(false)
  return (
    <div className={s.code}>
      <input
        id="otp"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        maxLength={6}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        aria-describedby="otp-hint"
        required
      />
      {Array.from({ length: 6 }, (_, i) => (
        <span
          key={i}
          className={s.slot}
          data-full={i < value.length}
          data-here={focused && i === Math.min(value.length, 5) && value.length < 6}
          aria-hidden="true"
        >
          {value[i] ?? ''}
        </span>
      ))}
    </div>
  )
}

export default function ResetPasswordForm() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const given = searchParams.get('email') ?? ''
  const [email, setEmail] = useState(given)
  const [editEmail, setEditEmail] = useState(!given)
  const [otp, setOtp] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [done, setDone] = useState(false)
  const leave = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(leave.current), [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (!/^\d{6}$/.test(otp)) { setError('Type all 6 digits of the code from your email.'); return }
    if (password.length < 6) { setError('Your new password needs at least 6 characters.'); return }
    if (password !== confirmPassword) { setError('The two passwords don’t match.'); return }
    setIsLoading(true)
    try {
      const response = await fetch(apiUrl('/api/auth/reset-password'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase(), otp, password }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'We couldn’t change your password. Try again.')
      setDone(true)
      leave.current = setTimeout(() => router.push('/login'), 3000)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'We couldn’t change your password. Try again.')
    } finally {
      setIsLoading(false)
    }
  }

  if (done) {
    return (
      <div className={s.done}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/home/a/kana-celebrate.svg" width={98} height={112} alt="" />
        <Heading title="Password changed" lead="Log in with your new one. Taking you there now…" />
        <div className={s.form} style={{ width: '100%' }}>
          <Link className={s.go} href="/login">Log in</Link>
        </div>
      </div>
    )
  }

  return (
    <>
      <Heading
        title="Choose a new password"
        lead={
          editEmail ? (
            'Type your email and the 6-digit code we sent to it.'
          ) : (
            <>
              Type the 6-digit code we sent to <strong>{email}</strong>.{' '}
              <button type="button" className={s.link} onClick={() => setEditEmail(true)}>Not your email?</button>
            </>
          )
        }
      />
      <form onSubmit={handleSubmit} className={s.form}>
        {editEmail && (
          <Field id="email" label="Email">
            <input
              id="email"
              className={s.input}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
            />
          </Field>
        )}
        <Field id="otp" label="Code" hint="It works for 15 minutes.">
          <CodeTiles value={otp} onChange={setOtp} />
        </Field>
        <Field id="password" label="New password" hint="At least 6 characters.">
          <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="new-password" describedBy="password-hint" />
        </Field>
        <Field id="confirmPassword" label="Type it again">
          <PasswordInput id="confirmPassword" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <Go busy={isLoading} idle="Save new password" working="Saving…" />
      </form>
      <p className={s.foot}>
        No code? <Link className={s.link} href="/forgot-password">Send a new one</Link>
      </p>
      <p className={s.foot}>
        <Link className={s.link} href="/login">Back to log in</Link>
      </p>
    </>
  )
}
