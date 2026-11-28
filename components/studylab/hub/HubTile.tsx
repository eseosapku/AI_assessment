'use client'

import { useId } from 'react'
import { placeOf, type HubLesson } from '@/lib/studylab/hubLessons'
import type { HubGlyph } from './hubModel'

/*
 * Flat, code-drawn pictures for the hub's rows. Colours come from the row's
 * `--subject` (set by subjectStyle on an `.ss-lesson` ancestor), so they flip
 * with the theme like every other lesson colour.
 */

const EDGE = 'color-mix(in srgb, var(--subject) 68%, #000)'
const SHINE = 'color-mix(in srgb, var(--subject) 72%, #fff)'

/** White pictures on a tile, drawn in a 100 box. `currentColor` is the tile's darker edge. */
function Glyph({ name }: { name: HubGlyph }) {
  switch (name) {
    case 'leaf':
      return (
        <>
          <path d="M28 70 C26 42 46 26 74 28 C76 56 58 74 28 70 Z" fill="#fff" />
          <path d="M32 66 L62 38" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
        </>
      )
    case 'root':
      return <path d="M24 54 L32 50 L42 72 L54 28 H78" fill="none" stroke="#fff" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
    case 'bolt':
      return <path d="M56 22 L32 56 H50 L42 80 L70 42 H52 Z" fill="#fff" />
    case 'flask':
      return (
        <>
          <path d="M42 24 H58 M45 24 V44 L28 72 C26 76 28 78 32 78 H68 C72 78 74 76 72 72 L55 44 V24" fill="#fff" stroke="#fff" strokeWidth="6" strokeLinejoin="round" strokeLinecap="round" />
          <circle cx="46" cy="66" r="4" fill="currentColor" opacity=".5" />
        </>
      )
    case 'chart':
      return (
        <>
          <rect x="26" y="52" width="13" height="24" rx="4" fill="#fff" />
          <rect x="44" y="38" width="13" height="38" rx="4" fill="#fff" />
          <rect x="62" y="26" width="13" height="50" rx="4" fill="#fff" />
        </>
      )
    case 'clock':
      return (
        <>
          <circle cx="50" cy="50" r="24" fill="#fff" />
          <path d="M50 36 V50 L60 58" stroke="currentColor" strokeWidth="6" strokeLinecap="round" fill="none" />
        </>
      )
    case 'book':
      return (
        <>
          <path d="M24 32 C34 28 44 30 50 36 C56 30 66 28 76 32 V72 C66 68 56 70 50 76 C44 70 34 68 24 72 Z" fill="#fff" />
          <path d="M50 38 V74" stroke="currentColor" strokeWidth="4" opacity=".5" />
        </>
      )
    case 'globe':
      return (
        <>
          <circle cx="50" cy="50" r="25" fill="#fff" />
          <path d="M25 50 H75 M50 25 C38 38 38 62 50 75 M50 25 C62 38 62 62 50 75" stroke="currentColor" strokeWidth="4" fill="none" opacity=".55" />
        </>
      )
    case 'code':
      return <path d="M40 32 L22 50 L40 68 M60 32 L78 50 L60 68" fill="none" stroke="#fff" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
    default:
      return (
        <>
          <rect x="30" y="22" width="40" height="56" rx="6" fill="#fff" />
          <path d="M38 36 H62 M38 46 H62 M38 56 H54" stroke="currentColor" strokeWidth="4" strokeLinecap="round" opacity=".5" />
        </>
      )
  }
}

/** Where pieces have come out of a gap's tile, and the edges they left. */
const MISSING = ['M58 6 L94 6 L94 42 L84 44 L78 34 L70 32 L66 22 L58 18 Z', 'M6 60 L18 58 L26 66 L32 74 L36 82 L40 94 L6 94 Z']
const BROKEN_EDGE = ['M58 18 L66 22 L70 32 L78 34 L84 44 L94 42', 'M6 60 L18 58 L26 66 L32 74 L36 82 L40 94']

/**
 * A glazed tile in the subject's colour with its picture. A gap's tile has
 * pieces out, showing the bed underneath; a shaky one carries a crack.
 */
export function GlazedTile({
  glyph,
  size = 40,
  state = 'solid',
  muted = false,
}: {
  glyph: HubGlyph
  size?: number
  state?: 'solid' | 'gap' | 'shaky'
  /** Grey, for the empty states. */
  muted?: boolean
}) {
  const id = `hubt${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const face = muted ? '#9AA8B4' : 'var(--subject)'
  const edge = muted ? '#6B7884' : EDGE
  const shine = muted ? '#B8C3CC' : SHINE
  const pieces = state === 'gap' ? (size > 36 ? 2 : 1) : 0
  return (
    <svg viewBox="0 0 100 112" width={size} height={Math.round(size * 1.12)} aria-hidden="true" focusable="false" style={{ color: edge, flex: 'none' }}>
      {pieces > 0 && (
        <defs>
          <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="112">
            <rect width="100" height="112" fill="#fff" />
            {MISSING.slice(0, pieces).map((d) => <path key={d} d={d} fill="#000" />)}
          </mask>
        </defs>
      )}
      <rect x="8" y="16" width="88" height="92" rx="24" fill="rgba(20,30,40,.16)" />
      {pieces > 0 && (
        <>
          <rect x="6" y="6" width="88" height="94" rx="24" style={{ fill: 'var(--hub-bed)' }} />
          <rect x="10" y="10" width="80" height="86" rx="20" style={{ fill: 'var(--hub-bed2)' }} />
        </>
      )}
      <g mask={pieces > 0 ? `url(#${id})` : undefined}>
        <rect x="6" y="12" width="88" height="88" rx="24" style={{ fill: edge }} />
        <rect x="6" y="6" width="88" height="88" rx="24" style={{ fill: face }} />
        <path d="M14 30 C14 18 20 12 32 12 H60" fill="none" strokeWidth="6" strokeLinecap="round" opacity=".8" style={{ stroke: shine }} />
        <g transform="translate(5 4) scale(.9)">
          <Glyph name={glyph} />
        </g>
      </g>
      {pieces > 0 && BROKEN_EDGE.slice(0, pieces).map((d) => (
        <path key={d} d={d} fill="none" strokeWidth="3" strokeLinejoin="round" style={{ stroke: 'var(--hub-clay)' }} />
      ))}
      {state === 'shaky' && (
        <>
          <path d="M62 8 L56 26 L64 38 L54 52" fill="none" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" style={{ stroke: edge }} />
          <path d="M94 74 L86 80 L94 86 Z" style={{ fill: 'var(--hub-bed)' }} />
        </>
      )}
    </svg>
  )
}

/** A photographed homework page, small, for a homework lesson with no thumbnail. */
export function PaperIcon({ size = 40 }: { size?: number }) {
  return (
    <svg viewBox="0 0 100 112" width={size} height={Math.round(size * 1.12)} aria-hidden="true" focusable="false" style={{ flex: 'none' }}>
      <g transform="rotate(-4 50 56)">
        <rect x="12" y="12" width="78" height="94" rx="6" fill="rgba(20,30,40,.16)" />
        <rect x="10" y="8" width="78" height="94" rx="6" fill="#FFFDF6" />
        <path d="M20 26 H76 M20 38 H76 M20 50 H76 M20 62 H76 M20 74 H76 M20 86 H76" stroke="#CFE0EC" strokeWidth="2" />
        <path d="M22 23 C30 19 36 25 44 21 S58 23 64 20" stroke="#4A5866" strokeWidth="2.6" fill="none" strokeLinecap="round" />
        <path d="M22 35 C28 31 34 36 40 33" stroke="#4A5866" strokeWidth="2.6" fill="none" strokeLinecap="round" />
        <path d="M22 47 H34 M40 47 C46 44 52 49 58 45" stroke="#4A5866" strokeWidth="2.6" fill="none" strokeLinecap="round" />
        <path d="M22 70 C30 66 36 71 44 67 M22 82 C28 78 36 83 42 79" stroke="#4A5866" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      </g>
    </svg>
  )
}

/**
 * A lesson's trail, small: stones lit as far as they got, the one they are on
 * outlined, a planted flag when it is finished. Nothing for a lesson with no plan.
 */
export function MiniTrail({ lesson, className }: { lesson: HubLesson; className?: string }) {
  const place = placeOf(lesson)
  const steps = lesson.steps ?? []
  const done = place.kind === 'completed'
  const n = Math.min(steps.length, 8)
  if (n === 0 || place.kind === 'new') return null
  const at = place.kind === 'underway' ? place.at : n + 1
  const w = 12
  const g = 7
  const width = n * w + (n - 1) * g + (done ? 22 : 0)
  return (
    <svg className={className} viewBox={`0 -1 ${width} 22`} width={width} height={22} aria-hidden="true" focusable="false">
      {Array.from({ length: n }, (_, i) => {
        const x = i * (w + g)
        const behind = done || i + 1 < at
        const current = !done && i + 1 === at
        return (
          <g key={i}>
            <rect
              x={x} y={4} width={w} height={w} rx={4}
              style={{
                fill: behind ? 'var(--subject)' : current ? 'var(--subject-soft)' : 'var(--hub-stone)',
                stroke: current ? 'var(--subject)' : 'none',
                strokeWidth: current ? 2.6 : 0,
              }}
            />
            {i < n - 1 && (
              <rect x={x + w + 1.5} y={4 + w / 2 - 1.5} width={g - 3} height={3} rx={1.5} opacity={0.7} style={{ fill: behind ? 'var(--subject)' : 'var(--hub-stone)' }} />
            )}
          </g>
        )
      })}
      {done && (
        <>
          <path d={`M${width - 12} 2 V19`} strokeWidth="2.2" strokeLinecap="round" style={{ stroke: 'var(--subject-ink)' }} />
          <path d={`M${width - 11} 2.5 L${width - 1} 6.5 L${width - 11} 10.5 Z`} style={{ fill: 'var(--subject)' }} />
        </>
      )}
    </svg>
  )
}
