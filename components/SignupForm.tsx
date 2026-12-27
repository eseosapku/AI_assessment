'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useAuth } from './AuthProvider'
import GoogleSignInButton from './GoogleSignInButton'
import { GENDER_OPTIONS, type Gender } from '@/lib/gender'
import { ErrorNote, Field, Go, Heading, PasswordInput, s } from './auth/parts'
import StudyFields, { studyClass, type Study } from './auth/StudyFields'

export default function SignupForm() {
  const [study, setStudy] = useState<Study>({ role: 'student', level: 'school', country: 'RW', className: '', uniCourse: '', uniYear: '' })
  const [name, setName] = useState('')
  // Students without an email sign up with their school's student ID instead.
  const [byId, setById] = useState(false)
  const [email, setEmail] = useState('')
  const [studentId, setStudentId] = useState('')
  // Optional. Left blank, a one-time question asks after sign-in instead.
  const [gender, setGender] = useState<Gender | ''>('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const { signup, loginWithGoogle } = useAuth()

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
    const mail = byId ? '' : email.trim()
    const id = byId ? studentId.trim() : ''
    if (!mail && !id) { setError(byId ? 'Add your student ID.' : 'Add your email.'); return }
    if (password.length < 6) { setError('Your password needs at least 6 characters.'); return }
    if (password !== confirmPassword) { setError('The two passwords don’t match.'); return }
    const { className, problem } = studyClass(study)
    if (problem) { setError(problem); return }
    const isUni = study.role === 'student' && study.level === 'university'
    setIsLoading(true)
    try {
      await signup(name, mail || null, id || null, password, className, study.role, study.country, {
        ...(isUni
          ? { educationLevel: 'university' as const, universityCourse: study.uniCourse, universityYear: Number(study.uniYear) }
          : { educationLevel: 'school' as const }),
        ...(gender ? { gender } : {}),
      })
    } catch (err: unknown) {
      setError(err instanceof Error && err.message ? err.message : 'We couldn’t create your account. Try again.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <>
      <Heading title="Create your account" lead="Two quizzes and a full lesson free. No card." />

      <form onSubmit={handleSubmit} className={s.form}>
        <GoogleSignInButton onCredential={handleGoogle} label="signup_with" disabled={isLoading} />

        <StudyFields v={study} set={(p) => setStudy((v) => ({ ...v, ...p }))} />

        <Field id="name" label="Full name">
          <input id="name" className={s.input} type="text" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
        </Field>

        {byId ? (
          <Field
            id="studentId"
            label="Student ID"
            hint="The ID your school gave you. You’ll log in with it."
            aside={<button type="button" className={`${s.link} ${s.small}`} onClick={() => setById(false)}>Use email instead</button>}
          >
            <input
              id="studentId"
              className={s.input}
              type="text"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              placeholder="STD-2024-0001"
              autoComplete="username"
              autoCapitalize="characters"
              spellCheck={false}
              aria-describedby="studentId-hint"
              required
            />
          </Field>
        ) : (
          <Field
            id="email"
            label="Email"
            aside={<button type="button" className={`${s.link} ${s.small}`} onClick={() => setById(true)}>No email?</button>}
          >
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

        {/* Asked of teachers too: the boards schools report to count staff as well. */}
        <Field id="gender" label="Gender (you can skip this)">
          <select id="gender" className={s.input} value={gender} onChange={(e) => setGender(e.target.value as Gender | '')}>
            <option value="">Skip</option>
            {GENDER_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </Field>

        <Field id="password" label="Password" hint="At least 6 characters.">
          <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="new-password" describedBy="password-hint" />
        </Field>
        <Field id="confirmPassword" label="Type it again">
          <PasswordInput id="confirmPassword" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" />
        </Field>

        <ErrorNote>{error}</ErrorNote>
        <Go busy={isLoading} idle="Create account" working="Creating your account…" />
      </form>

      <p className={s.foot}>
        Already have an account? <Link className={s.link} href="/login">Log in</Link>
      </p>
    </>
  )
}
