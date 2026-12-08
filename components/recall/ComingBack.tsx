'use client'

import { useId, type CSSProperties } from 'react'
import { comingBackPiles } from '@/lib/recall/hub-view'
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
  /** Cards filed this session, by data-day key (the review): counted on the pile, ringed on top of it, and a "+2" badge. */
  added?: Readonly<Record<string, number>>
  /** The line beside the heading. */
  note?: string
  /** While the summary loads: the piles are drawn empty, the counts hidden, no pile text, and the strip is aria-busy. */
  loading?: boolean
  /** The same empty piles without aria-busy (the summary failed to load). */
  blank?: boolean
}

/** Never more than this many little cards on a pile; the count says the rest. */
export const PILE_MAX = 5

/** The piles' model lives in lib/recall/hub-view.ts, so it is tested; the review (Task R4) can use it from either place. */
export { comingBackPiles, type ComingBackPile } from '@/lib/recall/hub-view'

/**
 * "Coming back": every card, filed under the day it comes back, as little piles with their counts.
 * At most five cards are drawn on a pile; the number carries the rest. Each pile is an <li data-day>,
 * and its <span class="rc-pile"> is the box a hopping card lands in (the review, Task R4).
 */
export default function ComingBack({ forecast, highlight, fold = 'auto', families, added, note, loading = false, blank = false }: ComingBackProps) {
  const empty = loading || blank
  const piles = comingBackPiles(forecast, undefined, added)
  const fams = families && families.length ? families : null
  const hid = useId()
  return (
    <section className={`rc-strip rc-fold-${fold}${empty ? ' rc-loading' : ''}`} aria-labelledby={hid} aria-busy={loading || undefined}>
      <div className="rc-sin">
        <div className="rc-sh">
          <h2 id={hid} className="rc-lh">Coming back</h2>
          <p className="rc-ss">{note ?? 'Each card is filed under the day it comes back.'}</p>
        </div>
        <ol className="rc-srow">
          {piles.map((p, i) => {
            const plus = Math.max(0, Number(added?.[p.key]) || 0)
            // While loading, only this session's cards are drawn (the counts are hidden).
            const shown = Math.min(empty ? plus : p.count, PILE_MAX)
            const ringed = Math.min(plus, shown)
            const cls = ['rc-sl', i === 0 && 'rc-sl-today', p.key === 'kept' && 'rc-sl-kept', highlight === p.key && 'rc-sl-hl'].filter(Boolean).join(' ')
            return (
              <li key={p.key} className={cls} data-day={p.key}>
                {!empty && <span className="sr-only">{p.spoken}</span>}
                <span className={`rc-sn${p.count ? '' : ' rc-z'}`} aria-hidden="true">{p.count}</span>
                {plus > 0 && <span className="rc-plus" aria-hidden="true">+{plus}</span>}
                <span className="rc-pile" aria-hidden="true">
                  {shown > 0
                    ? Array.from({ length: shown }, (_, j) => (
                        <i
                          key={j}
                          className={`rc-mc${fams ? ` pb-f-${fams[(i * 2 + j) % fams.length]}` : ''}${j >= shown - ringed ? ' rc-mc-now' : ''}`}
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
