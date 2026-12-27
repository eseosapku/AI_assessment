'use client'

import Link from 'next/link'
import { ArrowRight, Clock } from 'lucide-react'
import { PbTile } from '@/components/practice/Tiles'
import { familyFor } from '@/lib/studylab/subjectFamily'
import type { LeadItem } from '@/lib/home/next-up'

/**
 * 1. Pick up where you left off: the chapter's own picture, big, and one
 * button. Recall shows a small fan of the latest quizzes' chapters (the cards'
 * own sources aren't loaded; only the due count is).
 */
export default function ResumeCard({
  item,
  loading,
  fan,
  gapIds,
  onGo,
  onDiscard,
}: {
  item: LeadItem | null
  loading: boolean
  /** Pictures for Recall's fan: the latest quizzes' chapters, newest first. */
  fan: { art: string | null; subject: string }[]
  /** Chapters that are gaps: their tile is drawn chipped. */
  gapIds: ReadonlySet<number>
  /** Called as the button is pressed, before the page changes. */
  onGo: (item: LeadItem) => void
  /** A paused quiz can be put away. */
  onDiscard?: () => void
}) {
  if (loading || !item) {
    return (
      <section className="hm-resume hm-skel" aria-labelledby="hm-rt">
        <div className="hm-rin">
          <span className="hm-art" aria-hidden="true" />
          <div className="hm-rtx">
            <p className="sr-only" role="status">Loading where you left off</p>
            <span className="hm-sk" style={{ width: 180, height: 14 }} aria-hidden="true" />
            <h2 id="hm-rt" className="sr-only">Pick up where you left off</h2>
            <span className="hm-sk" style={{ width: '78%', height: 40, marginTop: 14 }} aria-hidden="true" />
            <span className="hm-sk" style={{ width: '58%', height: 14, marginTop: 14 }} aria-hidden="true" />
            <span className="hm-sk" style={{ width: 160, height: 56, marginTop: 34, borderRadius: 999 }} aria-hidden="true" />
          </div>
        </div>
      </section>
    )
  }

  const subject = item.subject || fan[0]?.subject || ''
  const family = familyFor(subject).name
  const fanned = item.kind === 'recall' && fan.length > 0
  const tone = item.topicId !== null && gapIds.has(item.topicId) ? 'gap' : item.kind === 'first' || item.kind === 'next' || item.kind === 'plan' ? 'none' : 'solid'

  return (
    <section className="hm-resume" aria-labelledby="hm-rt">
      <div className="hm-rin">
        <span className={`hm-art pb-f-${family}${fanned ? ' hm-fan' : ''}`} aria-hidden="true">
          {fanned
            ? fan.slice(0, 3).map((f, i) => <PbTile key={i} art={f.art} family={familyFor(f.subject).name} tone="solid" />)
            : <PbTile art={item.art} family={family} tone={tone} />}
        </span>
        <div className="hm-rtx">
          <p className={`hm-rk${item.due ? ' hm-due' : ''}`}>
            {item.due && <Clock aria-hidden="true" />}
            {item.kicker}
          </p>
          <h2 id="hm-rt" className="hm-rt">{item.title}</h2>
          <p className="hm-rm">{item.meta}</p>
          <div className="hm-rprog">
            {item.segs && (
              <span className="hm-segs" aria-hidden="true">
                {item.segs.map((on, i) => <i key={i} className={on ? 'hm-on' : undefined} />)}
              </span>
            )}
            <span>
              {item.rest ? <><b>{item.lead}</b>{' · '}{item.rest}</> : item.lead}
            </span>
          </div>
          <div className="hm-acts">
            <Link className="hm-cta" href={item.href} onClick={() => onGo(item)}>
              {item.cta}
              <ArrowRight aria-hidden="true" />
            </Link>
            {item.kind === 'paused' && onDiscard && (
              <button type="button" className="hm-quiet" onClick={onDiscard}>
                Discard this quiz
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
