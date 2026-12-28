'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Check, PencilLine } from 'lucide-react'
import { PbTile } from '@/components/practice/Tiles'
import { familyFor } from '@/lib/studylab/subjectFamily'
import type { useStudyPlan } from '@/lib/hooks/useStudyPlan'
import type { PlanWork } from '@/lib/plan-work'
import type { PlanSettings } from '@/lib/study-plan'
import { addDays, didStudy, mondayOf, weekdayName, weekdayOf } from '@/lib/study-days'
import { toneOfSession } from './DayTiles'
import './plan-page.css'

/**
 * Home's week: Monday to Sunday as seven squares. A day studied is filled in, a
 * day to come shows the chapter the plan has for it, and today is outlined. The
 * whole of it opens the plan. It is a count of days studied, so it only ever
 * says a run that really happened.
 */
export default function WeekStrip({ userId, settings, study, work, ready }: { userId: string; settings: PlanSettings | null; work: PlanWork[]; study: ReturnType<typeof useStudyPlan>; ready: boolean }) {
  const { today, plan, activity, streak } = study
  const week = useMemo(() => {
    const done = new Set(activity.days.filter(didStudy).map((d) => d.day))
    const monday = mondayOf(today)
    return Array.from({ length: 7 }, (_, i) => {
      const day = addDays(monday, i)
      return { day, done: done.has(day), session: day < today || done.has(day) ? null : (plan?.sessions.find((s) => s.day === day) ?? null), free: !!settings && !settings.days.includes(weekdayOf(day)), work: settings ? work.filter((w) => w.day === day).length : 0 }
    })
  }, [activity.days, plan, settings, today, work])

  // The day's square fills in once, the first time Home is seen after studying.
  const [fresh, setFresh] = useState(false)
  useEffect(() => {
    if (!ready || !streak.today) return
    const key = `ss-day-seen:${userId}`
    try {
      if (localStorage.getItem(key) === today) return
      localStorage.setItem(key, today)
      setFresh(true)
    } catch {
      /* no storage: it is simply filled */
    }
  }, [ready, streak.today, today, userId])

  const run = streak.days
  const title = run >= 2 ? `${run}-day streak` : settings ? 'This week' : 'Make your study plan'
  const due = week.find((d) => d.day === today)?.work ?? 0
  const sub = !settings
    ? 'Every chapter, before your exams'
    : due
      ? due === 1 ? 'Homework to do today' : `${due} homeworks to do today`
    : streak.today
      ? 'Today is done'
      : run >= 2
        ? settings.days.includes(weekdayOf(today)) ? 'Today keeps it going' : 'Today is a free day'
        : plan?.daysToExam != null && plan.daysToExam > 0
          ? `${plan.daysToExam} day${plan.daysToExam === 1 ? '' : 's'} to your exams`
          : 'Your study plan'

  return (
    <Link href="/plan" className="wk pl" data-on={ready} aria-label={`${title}. ${sub}. Open your study plan`}>
      <span className="wk-t">
        <b>{title}</b>
        <span>{sub}</span>
      </span>
      <span className="wk-d" aria-hidden="true">
        {week.map((d) => (
          <span key={d.day} className={`wk-c${d.done ? ' wk-done' : ''}${d.day === today ? ' wk-now' : ''}${d.free ? ' wk-free' : ''}${fresh && d.day === today ? ' wk-fresh' : ''}`}>
            <i>
              {d.done ? <Check strokeWidth={3.4} /> : d.session ? <PbTile art={d.session.art} family={familyFor(d.session.subject).name} tone={toneOfSession(d.session)} size={36} flat /> : null}
              {d.work > 0 && <em className={d.done || d.session ? 'wk-hw' : 'wk-hw wk-hw-1'}><PencilLine /></em>}
            </i>
            <small>{weekdayName(d.day).charAt(0)}</small>
          </span>
        ))}
      </span>
    </Link>
  )
}
