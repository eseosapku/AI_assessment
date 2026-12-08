'use client'

import { ViewTransition } from 'react'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { PbTile } from '@/components/practice/Tiles'
import { familyFor } from '@/lib/studylab/subjectFamily'
import type { Suggestion } from '@/lib/home/next-up'

/**
 * 2. Create an assessment. It is Practice's paper: a few suggestions on it,
 * each opening Practice with that chapter (or a mix) already on the paper, and
 * Create, which opens Practice to pick your own. No quiz is built on Home.
 */
export default function CreateCard({
  suggestions,
  loading,
  onPick,
}: {
  suggestions: Suggestion[]
  loading: boolean
  /** Called as a suggestion is pressed, before the page changes. */
  onPick: () => void
}) {
  return (
    <section className="hm-create" aria-labelledby="hm-ct">
      {/* The same paper as Practice's (components/practice/Paper.tsx, same name):
          following a suggestion or Create, it carries across into Practice, and
          back again on a link to Home. Only this card and Practice's paper use
          the name. */}
      <ViewTransition name="quiz-paper" share="quiz-paper" default="none">
        <div className="pb-paper">
          <div className="pb-sheet pb-sheet-b" aria-hidden="true" />
          <article className="pb-sheet pb-sheet-f">
            <div className="pb-sh-top">
              <span className="pb-sh-kind">Practice</span>
              <span className="pb-stat">New</span>
            </div>
            <h2 id="hm-ct" className="pb-sh-title">Create an assessment</h2>
            <p className="pb-sh-meta">Your books, any topic, your notes or past papers</p>
            {(loading || suggestions.length > 0) && (
              <div className="hm-sg">
                <p className="hm-sgh" id="hm-sgh">Suggested for you</p>
                {loading ? (
                  <div className="hm-sgl" aria-hidden="true">
                    {[0, 1, 2].map((i) => <span key={i} className="hm-sk hm-sgsk" />)}
                  </div>
                ) : (
                  <ul className="hm-sgl" aria-labelledby="hm-sgh">
                    {suggestions.map((s) => (
                      <li key={s.href}>
                        <Link className="hm-sgst" href={s.href} onClick={onPick}>
                          <span className="hm-sgart" aria-hidden="true">
                            {s.arts.map((art, i) => (
                              <PbTile key={i} art={art} family={familyFor(s.subject).name} tone={s.gap ? 'gap' : s.kind === 'start' ? 'none' : 'solid'} size={s.arts.length > 1 ? 32 : 44} />
                            ))}
                          </span>
                          <span className="hm-tt">
                            <b>{s.title}</b>
                            <span>{s.sub}</span>
                          </span>
                          <ChevronRight aria-hidden="true" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <div className="hm-foot">
              <span>Or pick your own</span>
              {/* The home tour's first step points here (lib/product-tour.ts). */}
              <Link className="pb-go" data-st="create" data-tour="hero-cta" href="/practice">
                <span className="pb-go-l pb-l-create">Create</span>
              </Link>
            </div>
          </article>
        </div>
      </ViewTransition>
    </section>
  )
}
