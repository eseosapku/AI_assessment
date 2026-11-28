'use client'

import { useId, type CSSProperties } from 'react'
import { GLAZE, cutsFor, piecesFor, pointsAttr, stageOf, type TileStage } from './tile-geometry'
import { glyphFor, type GlyphKey } from './glyph-match'
import { GLYPHS } from './glyphs'
import './gap-tile.css'

/** The clay slot a tile sits in; the same on every tile. */
const SLOT = { rim: '#7E5A37', bedA: '#9C7650', bedB: '#B88C5E', stripe: 'rgba(255,236,204,.13)', shade: 'rgba(50,28,8,.35)', ghost: '#7A5634' }

export interface GapTileProps {
  /** The topic; picks the picture and names the tile for a screen reader when `title` is not given. */
  topic: string
  /** One entry per mark, in order: true where the mark was earned (the piece is set). */
  set: readonly boolean[]
  /** Glaze; by default from the share of marks set. */
  stage?: TileStage
  /** Picture override; by default matched from `topic`. */
  glyph?: GlyphKey
  /**
   * Drop the set pieces in one after another: ms before the first and ms
   * between pieces. Leave it out to draw the tile finished. Reduced motion
   * always draws it finished.
   */
  settle?: { delay: number; step: number }
  /** Accessible name. Without it the tile is decoration (the caller labels it). */
  title?: string
  className?: string
  style?: CSSProperties
}

/**
 * A topic tile in its clay slot, cut into one piece per mark (up to twelve).
 * Earned marks are glazed pieces set in the tile; lost marks leave the slot
 * showing with the topic's picture pressed faintly into the clay.
 */
export default function GapTile({ topic, set, stage, glyph, settle, title, className = '', style }: GapTileProps) {
  const uid = `gt${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const pieces = piecesFor(set)
  const n = pieces.length
  const have = pieces.filter(Boolean).length
  const whole = have === n
  const glaze = GLAZE[stage ?? stageOf((have / n) * 100)]
  const cut = cutsFor(n)
  const draw = GLYPHS[glyph ?? glyphFor(topic)]
  // Order the set pieces settle in: the order the marks were earned.
  const order = new Map<number, number>()
  pieces.forEach((on, i) => {
    if (on) order.set(i, order.size)
  })
  const delayOf = (i: number) => (settle ? `${settle.delay + (order.get(i) ?? 0) * settle.step}ms` : undefined)

  return (
    <svg
      className={`gt ${settle ? 'gt-settle' : ''} ${whole ? 'gt-whole' : ''} ${className}`}
      viewBox="-7 -7 114 122"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
      style={style}
    >
      <defs>
        <clipPath id={`${uid}f`}>
          <rect x="0" y="0" width="100" height="100" rx="17" />
        </clipPath>
        <clipPath id={`${uid}s`}>
          <rect x="0" y="7" width="100" height="100" rx="17" />
        </clipPath>
        {cut.polys.map((p, i) => (
          <clipPath key={i} id={`${uid}p${i}`}>
            <polygon points={pointsAttr(p)} />
          </clipPath>
        ))}
        <linearGradient id={`${uid}g`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor={glaze.a} />
          <stop offset=".55" stopColor={glaze.b} />
          <stop offset="1" stopColor={glaze.c} />
        </linearGradient>
        <linearGradient id={`${uid}b`} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor={SLOT.bedA} />
          <stop offset="1" stopColor={SLOT.bedB} />
        </linearGradient>
        <pattern id={`${uid}r`} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)">
          <rect width="9" height="4" fill={SLOT.stripe} />
        </pattern>
      </defs>

      {/* the clay slot, with the picture pressed into it */}
      <g>
        <rect x="-5" y="-4" width="110" height="116" rx="21" fill={SLOT.rim} />
        <rect x="-2" y="-1" width="104" height="110" rx="19" fill={`url(#${uid}b)`} />
        <rect x="-2" y="-1" width="104" height="110" rx="19" fill={`url(#${uid}r)`} />
        <path d="M-2 18 A19 19 0 0 1 17 -1 H83 A19 19 0 0 1 102 18 V11 A12 12 0 0 0 90 3 H10 A12 12 0 0 0 -2 11 Z" fill={SLOT.shade} />
        <g opacity=".28" transform="translate(0 4)">
          {draw(SLOT.ghost, SLOT.ghost)}
        </g>
      </g>

      {/* each set piece: its thickness, then its face */}
      {pieces.map((on, i) =>
        on ? (
          <g key={i} className="gt-pc" style={{ animationDelay: delayOf(i) }}>
            <g clipPath={`url(#${uid}s)`}>
              <polygon points={pointsAttr(cut.polys[i])} transform="translate(0 7)" fill={glaze.side} />
            </g>
            <g clipPath={`url(#${uid}f)`}>
              <g clipPath={`url(#${uid}p${i})`}>
                <rect x="-4" y="-4" width="108" height="108" fill={`url(#${uid}g)`} />
                <path d="M14 26 Q16 13 30 11 H52" stroke="#fff" strokeOpacity=".42" strokeWidth="5" strokeLinecap="round" fill="none" />
                <g transform="translate(1.5 2.5)" opacity=".35">
                  {draw(glaze.side, glaze.side)}
                </g>
                {draw(glaze.ink, glaze.c)}
                {n > 1 && <polygon className="gt-seam" points={pointsAttr(cut.polys[i])} fill="none" stroke={glaze.side} strokeWidth="3.4" strokeLinejoin="round" />}
              </g>
            </g>
          </g>
        ) : null,
      )}
    </svg>
  )
}
