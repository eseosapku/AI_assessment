'use client'

import type { CSSProperties } from 'react'
import { PbTile } from '@/components/practice/Tiles'
import { familyFor } from '@/lib/studylab/subjectFamily'
import type { PlanSession } from '@/lib/study-plan'
import { daysBetween, weekdayName } from '@/lib/study-days'

export const toneOfSession = (s: PlanSession) => (s.kind === 'fix' ? 'gap' : s.kind === 'firm' ? 'shaky' : s.kind === 'mix' ? 'solid' : 'none')

/** "Today", "Tomorrow", then the weekday: over a tile, so it has to be short. */
export function dayLabel(day: string, today: string): string {
  const n = daysBetween(today, day)
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n < 7 ? weekdayName(day).slice(0, 3) : `${weekdayName(day).slice(0, 3)} ${Number(day.slice(8))}`
}

/** The next few sessions of a plan, one tile a day, as the Gap Map draws the chapter. */
export function DayTiles({ sessions, today, size = 84 }: { sessions: readonly PlanSession[]; today: string; size?: number }) {
  return (
    <ol className="pl-tiles" style={{ '--t': `${size}px` } as CSSProperties}>
      {sessions.map((s, i) => (
        <li key={s.key} style={{ '--i': i } as CSSProperties}>
          <span className="pl-td">{dayLabel(s.day, today)}</span>
          <span aria-hidden="true">
            <PbTile art={s.art} family={familyFor(s.subject).name} tone={toneOfSession(s)} size={size} />
          </span>
          <span className="pl-tn">{s.title}</span>
        </li>
      ))}
    </ol>
  )
}
