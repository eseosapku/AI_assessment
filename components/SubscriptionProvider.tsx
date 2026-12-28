'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { useAuth } from '@/components/AuthProvider'
import type { PaywallReason } from '@/lib/plan-sheet'
import type { SubscriptionSnapshot } from '@/lib/subscription'
import { buildSubscriptionSnapshot } from '@/lib/subscription'

// Loaded when it is first needed: most page views never open it.
const PlanSheet = dynamic(() => import('@/components/plan/PlanSheet'), { ssr: false })

type SubscriptionContextValue = {
  snapshot: SubscriptionSnapshot
  loading: boolean
  /** The snapshot is this user's own (fetched, or its fallback). Before that it is the placeholder, which reads as subscribed. */
  ready: boolean
  refresh: () => Promise<SubscriptionSnapshot | null>
  /** Opens the plan sheet. `topic` is what the student was about to do. */
  openPaywall: (reason?: PaywallReason, about?: { topic?: string }) => void
  closePaywall: () => void
  canGenerateAssessment: boolean
  canStartStudyPlan: boolean
  handlePaymentRequired: (reason: 'assessment' | 'study') => void
}

const defaultSnapshot = buildSubscriptionSnapshot(null)

/** Counted once for each student, for the new-student view in admin. Nothing waits for it. */
function noteFirstPaywall(user: { id: string; role?: string | null } | null | undefined) {
  if (!user?.id || user.role !== 'student') return
  const key = `ss-first-paywall:${user.id}`
  try {
    if (localStorage.getItem(key)) return
    localStorage.setItem(key, '1')
  } catch {
    // Private browsing: the server keeps only the first anyway.
  }
  void fetch('/api/user/first', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: user.id, step: 'paywall' }), keepalive: true }).catch(() => {})
}

const SubscriptionContext = createContext<SubscriptionContextValue>({
  snapshot: defaultSnapshot,
  loading: false,
  ready: true,
  refresh: async () => null,
  openPaywall: () => {},
  closePaywall: () => {},
  canGenerateAssessment: true,
  canStartStudyPlan: true,
  handlePaymentRequired: () => {},
})

export function useSubscription() {
  return useContext(SubscriptionContext)
}

export function SubscriptionProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  const [snapshot, setSnapshot] = useState<SubscriptionSnapshot>(defaultSnapshot)
  const [loading, setLoading] = useState(false)
  // Whose snapshot this is: null until the first answer (or fallback) for the signed-in user.
  const [checkedFor, setCheckedFor] = useState<string | null>(null)
  const [sheet, setSheet] = useState<{ reason: PaywallReason; topic?: string } | null>(null)

  const refresh = useCallback(async (): Promise<SubscriptionSnapshot | null> => {
    if (!user?.id) {
      setSnapshot(defaultSnapshot)
      setCheckedFor(null)
      return null
    }
    const id = user.id
    setLoading(true)
    try {
      const res = await fetch(`/api/subscription/status?user_id=${encodeURIComponent(user.id)}`)
      const json = await res.json()
      if (res.ok && json?.data) {
        setSnapshot(json.data)
        return json.data as SubscriptionSnapshot
      }
      const fallback = buildSubscriptionSnapshot({ id: user.id, role: user.role })
      setSnapshot(fallback)
      return fallback
    } catch {
      const fallback = buildSubscriptionSnapshot({ id: user.id, role: user.role })
      setSnapshot(fallback)
      return fallback
    } finally {
      setLoading(false)
      setCheckedFor(id)
    }
  }, [user])

  useEffect(() => {
    refresh()
  }, [refresh])

  const openPaywall = useCallback((reason: PaywallReason = 'plan', about?: { topic?: string }) => {
    setSheet({ reason, topic: about?.topic })
    noteFirstPaywall(user)
  }, [user])

  const closePaywall = useCallback(() => setSheet(null), [])

  const handlePaymentRequired = useCallback(
    (reason: 'assessment' | 'study') => {
      openPaywall(reason)
    },
    [openPaywall],
  )

  const value = useMemo(
    () => ({
      snapshot,
      loading,
      ready: !!user?.id && checkedFor === user.id,
      refresh,
      openPaywall,
      closePaywall,
      canGenerateAssessment: snapshot.canGenerateAssessment,
      canStartStudyPlan: snapshot.canStartStudyPlan,
      handlePaymentRequired,
    }),
    [snapshot, loading, user?.id, checkedFor, refresh, openPaywall, closePaywall, handlePaymentRequired],
  )

  return (
    <SubscriptionContext.Provider value={value}>
      {children}
      {sheet && user && <PlanSheet reason={sheet.reason} topic={sheet.topic} snapshot={snapshot} onClose={closePaywall} />}
    </SubscriptionContext.Provider>
  )
}
