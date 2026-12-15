'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useAuth } from './AuthProvider'
import GoogleSignInButton from './GoogleSignInButton'
import { ErrorNote, Field, Go, Heading, PasswordInput, s } from './auth/parts'

export default function LoginForm() {
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const { login, loginWithGoogle } = useAuth()

  const handleGoogle = async (idToken: string) => {
    setError('')
    setIsLoading(true)
    try {
      await loginWithGoogle(idToken)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Google sign-in didn’t work. Try again.')
    } finally {
      setIsLoading(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setIsLoading(true)
    try {
      await login(identifier, password)
    } catch {
      setError('That email, student ID or password doesn’t match an account. Check them and try again.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <>
      <Heading title="Welcome back." lead="Log in to pick up where you left off." />

      <form onSubmit={handleSubmit} className={s.form}>
        <GoogleSignInButton onCredential={handleGoogle} label="signin_with" disabled={isLoading} />

        <Field id="identifier" label="Email or student ID">
          <input
            id="identifier"
            className={s.input}
            type="text"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="you@example.com or STD-2024-0001"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
          />
        </Field>

        <Field
          id="password"
          label="Password"
          aside={<Link className={`${s.link} ${s.small}`} href="/forgot-password">Forgot it?</Link>}
        >
          <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="current-password" />
        </Field>

        <ErrorNote>{error}</ErrorNote>
        <Go busy={isLoading} idle="Log in" working="Logging in…" />
      </form>

      <p className={s.foot}>
        New here? <Link className={s.link} href="/signup">Create an account</Link>
      </p>
    </>
  )
}
