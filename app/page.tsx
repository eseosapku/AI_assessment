'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/components/AuthProvider'
import { resolvePostAuthPath } from '@/lib/onboarding'

// A browser opening "/" gets the website itself, a plain page from public/home
// sent by app/website/route.ts (see the rewrite in next.config.js). This page is only reached by moves
// inside the app, like "Home" buttons and logging out: a signed-in person goes
// on to their own page, anyone else gets the website with a full page load.
const HOP = 'ss_home_hop'

export default function Home() {
  const { user, isLoading } = useAuth()
  const router = useRouter()
  const [stuck, setStuck] = useState(false)

  useEffect(() => {
    if (isLoading) return
    if (user) {
      resolvePostAuthPath(user).then((path) => router.replace(path))
      return
    }
    // The website clears this mark when it loads, so finding it still here a few
    // seconds later means the website did not come back (the rewrite is
    // missing): offer the way in instead of looping.
    const last = Number(sessionStorage.getItem(HOP) || 0)
    if (Date.now() - last < 5000) {
      setStuck(true)
      return
    }
    sessionStorage.setItem(HOP, String(Date.now()))
    window.location.replace('/')
  }, [user, isLoading, router])

  if (stuck) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#2d8fc0] p-6 text-center font-semibold text-white">
        <p className="text-xl font-extrabold">StudySquare</p>
        <p>
          <a className="underline underline-offset-4" href="/login">Log in</a>
          {' or '}
          <a className="underline underline-offset-4" href="/signup">create an account</a>
        </p>
      </main>
    )
  }

  // Signed in: the app's own surface, as before. Otherwise the website's blue,
  // so the full load into the website doesn't flash a different colour.
  return user ? (
    <main className="studio-surface flex min-h-screen items-center justify-center">
      <div className="h-12 w-12 animate-spin rounded-full border-2 border-brand-blue border-t-transparent" />
    </main>
  ) : (
    <main className="flex min-h-screen items-center justify-center bg-[#2d8fc0]">
      <div className="h-12 w-12 animate-spin rounded-full border-2 border-white border-t-transparent" />
    </main>
  )
}
