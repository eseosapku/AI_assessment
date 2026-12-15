'use client'

import { useState } from 'react'
import Link from 'next/link'
import { apiUrl } from '@/lib/api-url'
import { ErrorNote, Field, Go, Heading, s } from './auth/parts'

export default function ForgotPasswordForm() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [sent, setSent] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setIsLoading(true)
    try {
      const response = await fetch(apiUrl('/api/auth/forgot-password'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'We couldn’t send the code. Try again.')
      setSent(true)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'We couldn’t send the code. Try again.')
    } finally {
      setIsLoading(false)
    }
  }

  if (sent) {
    const next = `/reset-password?email=${encodeURIComponent(email.trim().toLowerCase())}`
    return (
      <>
        <Heading
          title="Check your email"
          lead={
            <>
              If <strong>{email.trim()}</strong> has an account, a 6-digit code is on its way from braininkedu@gmail.com. It works for 15 minutes.
            </>
          }
        />
        <div className={s.form}>
          <Link className={s.go} href={next}>Type the code</Link>
        </div>
        <p className={s.foot}>
          Nothing came? Check your spam folder, or{' '}
          <button type="button" className={s.link} onClick={() => setSent(false)}>send another code</button>.
        </p>
      </>
    )
  }

  return (
    <>
      <Heading title="Forgot your password?" lead="Type the email on your account and we’ll send you a 6-digit code to set a new one." />
      <form onSubmit={handleSubmit} className={s.form}>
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
        <ErrorNote>{error}</ErrorNote>
        <Go busy={isLoading} idle="Send code" working="Sending…" />
      </form>
      <p className={s.foot}>
        Remembered it? <Link className={s.link} href="/login">Log in</Link>
      </p>
    </>
  )
}
