'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CatalogBook } from '@/lib/hooks/usePracticeCatalog'
import { buildPlan, planBooks, readPlan, studiedDays, type PlanChapter, type PlanSettings } from '@/lib/study-plan'
import { dayKey, streakOf, type StudyDay } from '@/lib/study-days'
import { cleanChapterName, lowestGap, type RackChapter, type RackTray } from '@/lib/studylab/rack'
import { browserTimeZone } from '@/lib/time-zone'

/** The bell and the page ask for the same two things as a page opens: one request answers both. */
const asked = new Map<string, { at: number; answer: Promise<any> }>()
function getOnce(url: string): Promise<any> {
  const had = asked.get(url)
  if (had && Date.now() - had.at < 4000) return had.answer
  const answer = fetch(url, { cache: 'no-store' }).then(async (r) => {
    if (!r.ok) throw new Error(String(r.status))
    return r.json()
  })
  asked.set(url, { at: Date.now(), answer })
  answer.catch(() => asked.delete(url))
  return answer
}

const localKey = (userId: string) => `ss-plan:${userId}`

function readLocal(userId: string): PlanSettings | null {
  try {
    return readPlan(JSON.parse(localStorage.getItem(localKey(userId)) ?? 'null'))
  } catch {
    return null
  }
}
function writeLocal(userId: string, plan: PlanSettings | null) {
  try {
    if (plan) localStorage.setItem(localKey(userId), JSON.stringify(plan))
    else localStorage.removeItem(localKey(userId))
  } catch {
    /* storage blocked: the server's copy is enough */
  }
}

async function send(userId: string, plan: PlanSettings | null): Promise<void> {
  asked.clear()
  const res = await fetch('/api/user/plan', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: userId, plan }),
  })
  if (!res.ok) throw new Error('Your plan wasn’t saved. Check your connection and try again.')
}

/** Saves a plan without the hook: the first-time setup leaves the page as it saves. */
export async function savePlan(userId: string, plan: PlanSettings): Promise<void> {
  writeLocal(userId, plan)
  await send(userId, plan)
}

/** The student's plan settings. Kept in the browser too, for a database that has no place for them yet. */
export function usePlanSettings(userId: string | null | undefined) {
  const [state, setState] = useState<{ settings: PlanSettings | null; ready: boolean }>({ settings: null, ready: false })
  useEffect(() => {
    if (!userId) return
    let live = true
    const local = readLocal(userId)
    if (local) setState({ settings: local, ready: true })
    getOnce(`/api/user/plan?user_id=${encodeURIComponent(userId)}`)
      .then((json) => {
        if (!live) return
        const remote = readPlan(json?.data)
        if (remote) writeLocal(userId, remote)
        // Made before the database had room for it: hand it over now.
        else if (json?.stored && local) void send(userId, local).catch(() => {})
        setState({ settings: remote ?? local, ready: true })
      })
      .catch(() => {
        if (live) setState({ settings: local, ready: true })
      })
    return () => {
      live = false
    }
  }, [userId])

  const save = useCallback(
    async (plan: PlanSettings | null) => {
      if (!userId) return
      writeLocal(userId, plan)
      setState({ settings: plan, ready: true })
      await send(userId, plan)
    },
    [userId],
  )
  return { ...state, save }
}

/** The days this student studied, newest first. */
export function useStudyDays(userId: string | null | undefined) {
  const [state, setState] = useState<{ days: StudyDay[]; ready: boolean; failed: boolean }>({ days: [], ready: false, failed: false })
  const load = useCallback(async () => {
    if (!userId) return
    try {
      const json = await getOnce(`/api/user/study-days?user_id=${encodeURIComponent(userId)}&tz=${encodeURIComponent(browserTimeZone())}`)
      setState({ days: Array.isArray(json?.data) ? json.data : [], ready: true, failed: false })
    } catch {
      setState((s) => ({ ...s, ready: true, failed: true }))
    }
  }, [userId])
  useEffect(() => {
    void load()
  }, [load])
  return { ...state, reload: load }
}

export interface CatalogSource {
  books: CatalogBook[]
  trays: RackTray[]
}

/** The plan's books as chapters with their Gap Map standing. */
export function planChapters({ books, trays }: CatalogSource, subjects: readonly string[]): PlanChapter[] {
  const rack = new Map<number, RackChapter>()
  for (const t of trays) for (const c of t.chapters) if (!c.ownTopic && c.topicId > 0) rack.set(c.topicId, c)
  return planBooks(books, subjects).flatMap((b) =>
    b.chapters.map((c) => {
      const r = rack.get(c.id)
      const standing = !r || r.state === 'none' ? 'none' : r.state === 'gap' ? 'gap' : r.state === 'shaky' ? 'shaky' : 'solid'
      return { topicId: c.id, textbookId: b.id, name: cleanChapterName(c.name), subject: b.subject, art: c.art, standing, score: r ? lowestGap(r) : null } satisfies PlanChapter
    }),
  )
}

/** Everything the plan page and Home's strip draw, from the settings, the books and the days studied. */
export function useStudyPlan(userId: string | null | undefined, source: CatalogSource, settings: PlanSettings | null) {
  const activity = useStudyDays(userId)
  const [today, setToday] = useState(() => dayKey())
  // A page left open overnight moves on to the new day when it is looked at again.
  const { reload } = activity
  useEffect(() => {
    const look = () => {
      if (document.visibilityState !== 'visible') return
      setToday(dayKey())
      void reload()
    }
    document.addEventListener('visibilitychange', look)
    return () => document.removeEventListener('visibilitychange', look)
  }, [reload])

  const chapters = useMemo(() => (settings ? planChapters(source, settings.subjects) : []), [source, settings])
  const done = useMemo(() => activity.days.find((d) => d.day === today), [activity.days, today])
  const plan = useMemo(() => (settings ? buildPlan({ settings, chapters, today, done }) : null), [settings, chapters, today, done])
  const streak = useMemo(() => streakOf(studiedDays(activity.days), today, settings?.days), [activity.days, today, settings])
  return { today, plan, chapters, activity, streak }
}
