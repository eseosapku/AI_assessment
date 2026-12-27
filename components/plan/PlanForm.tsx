'use client'

import { useState } from 'react'
import type { Subject } from '@/components/practice/model'
import { MAX_SUBJECTS } from '@/lib/study-plan'
import { addDays } from '@/lib/study-days'

export type PlanDraft = { examDate: string | null; days: number[]; subjects: string[] }
export const WEEKDAYS: [number, string, string][] = [[1, 'Mon', 'Monday'], [2, 'Tue', 'Tuesday'], [3, 'Wed', 'Wednesday'], [4, 'Thu', 'Thursday'], [5, 'Fri', 'Friday'], [6, 'Sat', 'Saturday'], [0, 'Sun', 'Sunday']]
export const flip = <T,>(list: readonly T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

const SHOWN = 8

/** Exam day, study days and subjects. The calendar beside it is redrawn with every choice. */
export function PlanForm({ draft, subjects, today, unit, saving, onChange, onSave, onCancel }: {
  draft: PlanDraft
  subjects: Subject[]
  today: string
  unit: string
  saving: boolean
  onChange: (d: PlanDraft) => void
  onSave: () => void
  onCancel?: () => void
}) {
  const [every, setEvery] = useState(false)
  const full = draft.subjects.length >= MAX_SUBJECTS
  // The chosen ones first as the form opens, so a long list never hides a choice.
  const [order] = useState(() => [...subjects].sort((a, b) => Number(draft.subjects.includes(b.key)) - Number(draft.subjects.includes(a.key))))
  const list = every || order.length <= SHOWN + 1 ? order : order.slice(0, SHOWN)
  const ok = draft.days.length > 0 && draft.subjects.length > 0
  return (
    <form className="sp-form" onSubmit={(e) => { e.preventDefault(); if (ok) onSave() }}>
      <h2 id="sp-side-h" className="sr-only">Plan settings</h2>
      <div className="sp-f">
        <label htmlFor="sp-date">First exam</label>
        <input id="sp-date" type="date" min={addDays(today, 1)} max={addDays(today, 730)} value={draft.examDate ?? ''} onChange={(e) => onChange({ ...draft, examDate: e.target.value || null })} />
        <small>{draft.examDate ? '' : 'Leave it empty if you don’t know it yet.'}</small>
      </div>
      <fieldset className="sp-f">
        <legend>Study days</legend>
        <div className="sp-wd">
          {WEEKDAYS.map(([n, short, long]) => (
            <button key={n} type="button" aria-pressed={draft.days.includes(n)} aria-label={long} onClick={() => onChange({ ...draft, days: flip(draft.days, n).sort((a, b) => a - b) })}>{short}</button>
          ))}
        </div>
      </fieldset>
      <fieldset className="sp-f">
        <legend>Subjects <small>{full ? `${MAX_SUBJECTS} is the most a plan can hold` : `up to ${MAX_SUBJECTS}`}</small></legend>
        <div className="sp-sub">
          {list.map((s) => {
            const on = draft.subjects.includes(s.key)
            return (
              <button key={s.key} type="button" aria-pressed={on} disabled={!on && full} onClick={() => onChange({ ...draft, subjects: flip(draft.subjects, s.key) })}>
                <b>{s.name}</b>
                <small>{Math.max(...s.books.map((b) => b.chapters.length))} {unit}s</small>
              </button>
            )
          })}
        </div>
        {list.length < order.length && <button type="button" className="pl-lnk" onClick={() => setEvery(true)}>Show all {order.length} subjects</button>}
      </fieldset>
      <button type="submit" className="pl-go" disabled={!ok || saving} aria-busy={saving || undefined}>{saving ? 'Saving' : 'Save my plan'}</button>
      {onCancel && <button type="button" className="pl-lnk sp-cancel" onClick={onCancel}>Keep it as it was</button>}
    </form>
  )
}
