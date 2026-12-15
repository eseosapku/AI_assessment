'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import WelcomeFlow, { WelcomeWall } from '@/components/studio/WelcomeFlow'
import { useAuth } from '@/components/AuthProvider'
import { fetchOnboardingStatus } from '@/lib/onboarding'

export default function WelcomePage() {
  const { user, isLoading } = useAuth()
  const router = useRouter()

  // Asked once per account: saving the class on this page hands back a new user object, and asking
  // again then would find the setup just finished and send the student Home instead of where they chose.
  const checked = useRef<string | null>(null)
  useEffect(() => {
    if (isLoading) return
    if (!user) {
      router.replace('/login')
      return
    }
    if (user.role === 'teacher') {
      router.replace('/dashboard')
      return
    }
    if (checked.current === user.id) return
    checked.current = user.id
    fetchOnboardingStatus(user.id).then(done => {
      if (done) router.replace('/dashboard')
    })
  }, [user, isLoading, router])

  // Until the account is known: the same wall the page stands on, so nothing flashes.
  if (isLoading || !user) return <WelcomeWall />

  return <WelcomeFlow />
}
