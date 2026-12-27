'use client'

import { useEffect, useMemo, useState } from 'react'
import { useStudentDashboard } from '@/lib/hooks/useStudentDashboard'
import { useSubscription } from '@/components/SubscriptionProvider'
import { usePlanSettings, useStudyDays } from '@/lib/hooks/useStudyPlan'
import { dayKey, streakOf } from '@/lib/study-days'
import { studiedDays } from '@/lib/study-plan'
import { buildNotifications, getReadIds, markRead, NOTIF_EVENT, type AppNotification } from '@/lib/studio/notifications'

const UUID_RE = /^[0-9a-f-]{36}$/i

type NotifUser = {
  id: string
  name: string
  email: string | null
  role: 'student' | 'teacher'
  country?: string
} | null

export function useNotifications(user: NotifUser) {
  const { recentAssessments, classrooms, loading } = useStudentDashboard(user)
  const { snapshot } = useSubscription()
  const studentId = user?.role === 'student' && UUID_RE.test(user.id) ? user.id : null
  const { settings } = usePlanSettings(studentId)
  const { days, ready } = useStudyDays(studentId)
  const streak = useMemo(() => (ready ? streakOf(studiedDays(days), dayKey(), settings?.days) : null), [days, ready, settings])
  const items: AppNotification[] = useMemo(
    () => loading ? [] : buildNotifications({ recentAssessments, classrooms, streak, subscription: snapshot }),
    [recentAssessments, classrooms, loading, streak, snapshot],
  )

  const [readIds, setReadIds] = useState<Set<string>>(new Set())
  useEffect(() => {
    const sync = () => setReadIds(getReadIds(user?.id))
    sync()
    window.addEventListener(NOTIF_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(NOTIF_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [user?.id])

  const unreadCount = useMemo(() => items.filter((i) => !readIds.has(i.id)).length, [items, readIds])

  return {
    items,
    readIds,
    unreadCount,
    markOne: (id: string) => user?.id && markRead(user.id, [id]),
    markAllRead: () => user?.id && markRead(user.id, items.map((i) => i.id)),
  }
}
