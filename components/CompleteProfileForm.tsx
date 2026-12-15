'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from './AuthProvider'
import { ErrorNote, Field, Go, Heading, s } from './auth/parts'
import StudyFields, { studyClass, type Study } from './auth/StudyFields'

type User = NonNullable<ReturnType<typeof useAuth>['user']>

/** After a first Google sign-in: who you are and what you study, before the app opens. */
export default function CompleteProfileForm() {
  const { user, isLoading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (isLoading) return
    if (!user) {
      // To the website, as before; logging out from here goes there too.
      router.replace('/')
      return
    }
    if (user.profileComplete !== false) router.replace('/dashboard')
  }, [user, isLoading, router])

  if (isLoading || !user || user.profileComplete !== false) return <Heading title="One moment…" />
  // Built once the account has loaded, so the answers start from what Google gave us.
  return <ProfileForm user={user} />
}

function ProfileForm({ user }: { user: User }) {
  const { completeProfile } = useAuth()
  const [study, setStudy] = useState<Study>({
    role: user.role === 'teacher' ? 'teacher' : 'student',
    level: user.educationLevel === 'university' ? 'university' : 'school',
    country: user.country ?? 'RW',
    className: user.class && user.class !== 'Pending' ? user.class : '',
    uniCourse: user.universityCourse ?? '',
    uniYear: user.universityYear ?? '',
  })
  const [name, setName] = useState(user.name ?? '')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    const { className, problem } = studyClass(study)
    if (problem) { setError(problem); return }
    const isUni = study.role === 'student' && study.level === 'university'
    setIsSubmitting(true)
    try {
      await completeProfile({
        name,
        role: study.role,
        country: study.country,
        className,
        educationLevel: isUni ? 'university' : 'school',
        universityCourse: isUni ? study.uniCourse : undefined,
        universityYear: isUni ? Number(study.uniYear) : undefined,
      })
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'We couldn’t save that. Try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <>
      <Heading
        title="Nearly there"
        lead={
          <>
            You’re signed in as <strong>{user.email}</strong>. Tell us what you study so your quizzes match it.
          </>
        }
      />
      <form onSubmit={handleSubmit} className={s.form}>
        <Field id="name" label="Full name">
          <input id="name" className={s.input} type="text" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
        </Field>
        <StudyFields v={study} set={(p) => setStudy((v) => ({ ...v, ...p }))} />
        <ErrorNote>{error}</ErrorNote>
        <Go busy={isSubmitting} idle="Continue" working="Saving…" />
      </form>
    </>
  )
}
