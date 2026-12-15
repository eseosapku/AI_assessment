'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { figureSrc } from '@/lib/figure-src'
import { familyFor, subjectStyle } from '@/lib/studylab/subjectFamily'
import type { ChapterState, RackChapter } from '@/lib/studylab/rack'
import type { TileLabel } from './model'
import { calm } from './motion'

/** The glaze family a tile is fired in: its subject's colour family, or the cream of a typed topic. */
export function glazeClass(subject: string, own?: boolean): string {
  return own ? 'f-own' : `f-${familyFor(subject).name}`
}

/** The logo's four squares on the subject colour: the tile with no picture. */
export function LogoSquares() {
  return (
    <svg className="gm-logo" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <g fill="var(--subject)">
        <rect x="6" y="6" width="12" height="12" rx="3.6" fillOpacity="0.9" />
        <rect x="22" y="6" width="12" height="12" rx="3.6" fillOpacity="0.45" />
        <rect x="6" y="22" width="12" height="12" rx="3.6" fillOpacity="0.45" />
        <rect x="22" y="22" width="12" height="12" rx="3.6" fillOpacity="0.9" />
      </g>
    </svg>
  )
}

/** The chapter's picture, or the plain tile when it has none or the file will not load. Never a broken image. */
export function Art({ art }: { art: string | null }) {
  const [failed, setFailed] = useState(false)
  // eslint-disable-next-line @next/next/no-img-element
  return art && !failed ? <img src={figureSrc(art)} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setFailed(true)} /> : <LogoSquares />
}

/** The broken corner of a gap or shaky tile: the clay showing along the break, and a hairline crack. */
const CHIP: Record<'gap' | 'shaky', { edge: string; crack: string }> = {
  gap: { edge: '66,0 70,5 69,10 76,13 79,20 86,20 90,27 96,28 100,34', crack: 'M76 13 L72 19 L74 24 L69 28' },
  shaky: { edge: '74,0 78,4 77,8 84,10 87,17 93,18 100,25', crack: 'M84 10 L80 15 L81 20 L76 24' },
}

/** The chipped corner itself, drawn over the face; `className` sizes it (Gap Maps' is `gm-chip`). */
export function TileChip({ state, className = 'gm-chip' }: { state: ChapterState; className?: string }) {
  const chip = state === 'gap' ? CHIP.gap : state === 'shaky' ? CHIP.shaky : null
  if (!chip) return null
  return (
    <svg className={className} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <polyline points={chip.edge} fill="none" stroke="#8A5F35" strokeWidth="6.4" strokeLinejoin="round" strokeLinecap="round" />
      <polyline points={chip.edge} fill="none" stroke="#EBCBA2" strokeWidth="4.6" strokeLinejoin="round" strokeLinecap="round" />
      <path d={chip.crack} fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth=".7" transform="translate(.4 .5)" />
      <path d={chip.crack} fill="none" stroke="#5A3F22" strokeWidth=".9" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}

/**
 * A glazed chapter tile: its picture on the subject's glaze, a clay edge, and a
 * chipped corner while it has a gap or is shaky. The caller sizes it with `--t`.
 */
export function TileBody({ chapter, subject, state, className = '' }: { chapter: Pick<RackChapter, 'art' | 'ownTopic'>; subject: string; state: ChapterState; className?: string }) {
  return (
    <span className={`gm-tile ss-lesson ${glazeClass(subject, chapter.ownTopic)} s-${state} ${className}`} style={subjectStyle(subject)}>
      <span className="gm-face">
        <Art art={chapter.art} />
        <TileChip state={state} />
      </span>
    </span>
  )
}

/**
 * A chapter tile on the page: a link to the chapter, sitting in its slot, or
 * lifted out of it while it has a gap. Its label says its state in a word.
 */
export function ChapterTile({
  chapter,
  subject,
  state,
  label,
  href,
  ariaLabel,
  dropped = false,
  visible = true,
}: {
  chapter: RackChapter
  subject: string
  /** The state the tile shows: the chapter's, or one quiz's part of it. */
  state: ChapterState
  label: TileLabel | null
  href: string
  ariaLabel: string
  /** It just left its gap behind: it starts lifted and settles once the page is on screen. */
  dropped?: boolean
  visible?: boolean
}) {
  const [lifted, setLifted] = useState(() => dropped && !calm())
  // The parent clears `dropped` after first use, so remember that this tile had it.
  const wasDropped = useRef(dropped)
  useEffect(() => {
    if (!wasDropped.current || !visible) return
    wasDropped.current = false
    let b = 0
    const a = requestAnimationFrame(() => {
      b = requestAnimationFrame(() => setLifted(false))
    })
    return () => {
      cancelAnimationFrame(a)
      cancelAnimationFrame(b)
    }
  }, [visible])

  return (
    <Link href={href} aria-label={ariaLabel} className={`gm-t s-${state}${lifted ? ' lifted' : ''}`} data-topic-id={chapter.topicId} prefetch={false}>
      <span className="gm-slot">
        <span className="gm-well" aria-hidden="true" />
        <span className="gm-lift">
          <TileBody chapter={chapter} subject={subject} state={state} />
          {label && <span className={`gm-lab ${label.tone}`} aria-hidden="true">{label.text}</span>}
        </span>
      </span>
      <span className="gm-nm" title={chapter.name}>{chapter.name}</span>
    </Link>
  )
}
