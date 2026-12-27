'use client'

import { useMemo } from 'react'
import { useAuth } from '@/components/AuthProvider'
import { subjectsOf, topSubjects } from '@/components/practice/model'
import { useActiveClass } from '@/lib/hooks/useActiveClass'
import { usePracticeCatalog } from '@/lib/hooks/usePracticeCatalog'
import { usePlanSettings, useStudyPlan } from '@/lib/hooks/useStudyPlan'
import type { PlanSession, PlanSettings } from '@/lib/study-plan'
import { dayKey } from '@/lib/study-days'

const UUID_RE = /^[0-9a-f-]{36}$/i

/** One session a day, for as many tiles as fit. */
export function oneADay(sessions: readonly PlanSession[], n: number): PlanSession[] {
  const seen = new Set<string>()
  const out: PlanSession[] = []
  for (const s of sessions) {
    if (seen.has(s.day)) continue
    seen.add(s.day)
    out.push(s)
    if (out.length === n) break
  }
  return out
}

/** What comes next for the signed-in student: their own plan, or the start of the one they would get. */
export function useShownPlan() {
  const { user } = useAuth()
  const userId = user?.id && UUID_RE.test(user.id) ? user.id : null
  const none = !userId || user?.educationLevel === 'university' || user?.role === 'teacher'
  const cls = useActiveClass()
  const catalog = usePracticeCatalog(cls.saved, userId)
  const { settings, ready } = usePlanSettings(userId)
  const profile = (user?.subjects ?? []).join('|')
  const shown = useMemo<PlanSettings | null>(() => {
    if (none) return null
    if (settings) return settings
    const subjects = topSubjects(subjectsOf(catalog.books), profile ? profile.split('|') : [], 3)
    return subjects.length ? { v: 1, examDate: null, days: [0, 1, 2, 3, 4, 5, 6], subjects, startedOn: dayKey() } : null
  }, [none, settings, catalog.books, profile])
  const { plan, today } = useStudyPlan(userId, catalog, shown)
  return { userId, settings, plan, today, waiting: !none && (catalog.loading || catalog.statesLoading || !ready) }
}
