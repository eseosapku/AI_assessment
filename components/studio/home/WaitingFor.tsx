'use client'

import Link from 'next/link'
import { ClipboardList, Copy, LayoutGrid } from 'lucide-react'
import type { WaitCard } from '@/lib/home/next-up'

const ICON = { homework: ClipboardList, cards: Copy, gaps: LayoutGrid }

/** 3. Waiting for you: homework, cards and gaps, each a count and where to go. */
export default function WaitingFor({ cards, loading }: { cards: WaitCard[]; loading: boolean }) {
  return (
    <section className="hm-wait" aria-labelledby="hm-wh">
      <h2 id="hm-wh" className="hm-lh">Waiting for you</h2>
      {loading ? (
        <div className="hm-wcards">
          <p className="sr-only" role="status">Loading what is waiting for you</p>
          {[0, 1, 2].map((i) => (
            <div key={i} className="hm-wcard hm-skel" aria-hidden="true">
              <span className="hm-wtop">
                <span className="hm-sk" style={{ width: 42, height: 42, borderRadius: 13 }} />
              </span>
              <span className="hm-sk" style={{ width: '60%', height: 15 }} />
              <span className="hm-sk" style={{ width: '42%', height: 13 }} />
            </div>
          ))}
        </div>
      ) : (
        <div className="hm-wcards">
          {cards.map((c) => {
            const Icon = ICON[c.key]
            return (
              <Link key={c.key} href={c.href} className={`hm-wcard${c.n ? '' : ' hm-z'}${c.need ? ' hm-need' : ''}`}>
                <span className="hm-wtop">
                  <span className="hm-wi"><Icon aria-hidden="true" /></span>
                  <span className="hm-wn">{c.n}</span>
                </span>
                <span className="hm-wt">
                  <b>{c.title}</b>
                  <span>{c.sub}</span>
                </span>
                {c.details.length > 0 && (
                  <span className="hm-wd">
                    {c.details.map((d) => <span key={d}>{d}</span>)}
                  </span>
                )}
              </Link>
            )
          })}
        </div>
      )}
    </section>
  )
}
