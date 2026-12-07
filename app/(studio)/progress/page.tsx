'use client'

import { Suspense } from 'react'
import Link from 'next/link'
import { useAuth } from '@/components/AuthProvider'
import ProgressPage from '@/components/progress/ProgressPage'

export default function ProgressRoute() {
  const { user } = useAuth()
  if (user?.role === 'teacher') {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <p className="font-display text-2xl font-black text-brand-ink">Teacher insights</p>
        <p className="mt-2 text-sm font-semibold text-brand-slate">
          Assignment analytics live on each classroom. Head to your dashboard or manage classes.
        </p>
        <Link href="/dashboard" className="mt-6 inline-block text-sm font-black text-brand-blue underline">
          Back to dashboard
        </Link>
      </div>
    )
  }
  // The tab is read from the address (?tab=papers, ?tab=report), so the page waits for it.
  return (
    <Suspense fallback={null}>
      <ProgressPage />
    </Suspense>
  )
}
