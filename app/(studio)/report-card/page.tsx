'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/components/AuthProvider'
import ReportCardGenerator from '@/components/ReportCardGenerator'

/**
 * A student's report card is the Report card tab of Progress now, so this
 * address opens it there. A teacher's (a class and a student, from class
 * assignments) is still made here.
 */
export default function ReportCardPage() {
  const { user, isLoading } = useAuth()
  const router = useRouter()
  const isStudent = !!user && user.role !== 'teacher'

  useEffect(() => {
    if (isLoading) return
    if (!user) router.push('/login')
    else if (isStudent) router.replace('/progress?tab=report')
  }, [user, isLoading, isStudent, router])

  if (isLoading || isStudent) {
    return (
      <div className="studio-surface flex min-h-[60vh] items-center justify-center">
        <div className="text-center">
          <div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-b-2 border-t-2 border-ss-accent" />
          <p className="font-medium text-ss-slate">Loading your report card…</p>
        </div>
      </div>
    )
  }

  if (!user) return null

  return (
    <main className="min-h-screen">
      <ReportCardGenerator />
    </main>
  )
}
