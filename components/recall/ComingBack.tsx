'use client'

import { useId, type CSSProperties } from 'react'
import type { RecallForecast } from '@/lib/recall/types'
import type { FamilyName } from '@/lib/studylab/subjectFamily'
import '@/components/practice/practice.css'
import './recall.css'

export type ComingBackFold = 'auto' | 'full' | 'medium' | 'compact'

export type ComingBackProps = {
  /** From the summary. The Today pile is forecast.today + days[0].count; days[1..6] are the next six piles. */
  forecast: RecallForecast
  /** The data-day key of a pile to mark ('today', an ISO date, 'later' or 'kept'): the review's landing target. */
  highlight?: string
  /** 'auto' (the default) folds by the window's height: full at 880px or more, medium at 761 to 879, compact at 760 or less. */
  fold?: ComingBackFold
  /** Colour families for the little cards' bands, taken in turn (the decks' subjects). Without them the bands are the accent. */
  families?: readonly FamilyName[]
  /** Cards filed this session, by data-day key: drawn as a "+2" on the pile. */
  added?: Readonly<Record<string, number>>
  /** The line beside the heading. */
  note?: string
  /** While the summary loads: the piles are drawn empty and the counts are hidden. */
  loading?: boolean
}

/** One pile, as drawn. `key` is the pile's stable data-day value. */
export type ComingBackPile = {
  key: string
  count: number
  /** The day's name on a wide strip ("Tomorrow", "Thu 10"). */
  label: string
  /** The small line under it ("Wed 9", "1–3 weeks"), or ''. */
  sub: string
  /** The day's name on a phone or a compact strip ("Wed", "Later"). */
  short: string
}

const DN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
/** Never more than this many little cards on a pile; the count says the rest. */
export const PILE_MAX = 5

function localDay(iso: string | undefined, fallback: Date): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '')
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : fallback
}

function isoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * The nine piles, left to right: Today, the next six days, Later (1 to 3 weeks), Kept for good.
 * Day keys are the forecast's own dates (the student's local calendar), so a caller can find a pile by date.
 */
export function comingBackPiles(forecast: RecallForecast, now: Date = new Date()): ComingBackPile[] {
  const days = forecast.days ?? []
  const today = localDay(days[0]?.date, new Date(now.getFullYear(), now.getMonth(), now.getDate()))
  const later = Math.max(0, Number(days[0]?.count) || 0)
  const piles: ComingBackPile[] = [
    { key: 'today', count: Math.max(0, Number(forecast.today) || 0) + later, label: 'Today', sub: later ? 'and later today' : 'due now', short: 'Today' },
  ]
  for (let i = 1; i <= 6; i++) {
    const fallback = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i)
    const d = localDay(days[i]?.date, fallback)
    const name = `${DN[d.getDay()]} ${d.getDate()}`
    piles.push({
      key: days[i]?.date ?? isoDay(d),
      count: Math.max(0, Number(days[i]?.count) || 0),
      label: i === 1 ? 'Tomorrow' : name,
      sub: i === 1 ? name : '',
      short: DN[d.getDay()],
    })
  }
  piles.push({ key: 'later', count: Math.max(0, Number(forecast.later) || 0), label: 'Later', sub: '1–3 weeks', short: 'Later' })
  piles.push({ key: 'kept', count: Math.max(0, Number(forecast.kept) || 0), label: 'Kept for good', sub: 'a month or more', short: 'Kept' })
  return piles
}

const cardsWord = (n: number) => (n === 1 ? '1 card' : `${n} cards`)

/**
 * "Coming back": every card, filed under the day it comes back, as little piles with their counts.
 * At most five cards are drawn on a pile; the number carries the rest. Each pile is an <li data-day>,
 * and its <span class="rc-pile"> is the box a hopping card lands in (the review, Task R4).
 */
export default function ComingBack({ forecast, highlight, fold = 'auto', families, added, note, loading = false }: ComingBackProps) {
  const piles = comingBackPiles(forecast)
  const fams = families && families.length ? families : null
  const hid = useId()
  return (
    <section className={`rc-strip rc-fold-${fold}${loading ? ' rc-loading' : ''}`} aria-labelledby={hid} aria-busy={loading || undefined}>
      <div className="rc-sin">
        <div className="rc-sh">
          <h2 id={hid} className="rc-lh">Coming back</h2>
          <p className="rc-ss">{note ?? 'Each card is filed under the day it comes back.'}</p>
        </div>
        <ol className="rc-srow">
          {piles.map((p, i) => {
            const shown = Math.min(p.count, PILE_MAX)
            const plus = added?.[p.key] ?? 0
            const cls = ['rc-sl', i === 0 && 'rc-sl-today', p.key === 'kept' && 'rc-sl-kept', highlight === p.key && 'rc-sl-hl'].filter(Boolean).join(' ')
            return (
              <li key={p.key} className={cls} data-day={p.key}>
                <span className="sr-only">{`${cardsWord(p.count)}, ${p.label === 'Today' ? 'today' : p.label}${i === 1 ? ` (${p.sub})` : ''}`}</span>
                <span className={`rc-sn${p.count ? '' : ' rc-z'}`} aria-hidden="true">{p.count}</span>
                {plus > 0 && <span className="rc-plus" aria-hidden="true">+{plus}</span>}
                <span className="rc-pile" aria-hidden="true">
                  {shown > 0
                    ? Array.from({ length: shown }, (_, j) => (
                        <i
                          key={j}
                          className={`rc-mc${fams ? ` pb-f-${fams[(i * 2 + j) % fams.length]}` : ''}`}
                          style={{ '--i': j } as CSSProperties}
                        />
                      ))
                    : <i className="rc-mc rc-mc-ghost" style={{ '--i': 0 } as CSSProperties} />}
                </span>
                <span className="rc-sd" aria-hidden="true">
                  <span className="rc-dl">{p.label}</span>
                  <span className="rc-ds">{p.short}</span>
                  {p.sub && <small>{p.sub}</small>}
                </span>
              </li>
            )
          })}
        </ol>
      </div>
    </section>
  )
}
