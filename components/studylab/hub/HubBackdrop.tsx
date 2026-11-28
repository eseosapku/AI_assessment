'use client'

import { useEffect, useRef } from 'react'
import s from './hub.module.css'

/** The trail's tiles, far to near: x, y, size, turn. From the approved mockup's drawing. */
const TRAIL: ReadonlyArray<readonly [number, number, number, number]> = [
  [836.8, 102.9, 6.7, -20.8], [827.4, 104.5, 6.9, -22], [817.7, 106.3, 7.2, -23.5], [839.7, 106.4, 6.7, -20.8], [830.5, 108.1, 6.9, -22],
  [807.5, 108.4, 7.5, -25.3], [821.2, 110, 7.2, -23.5], [797.1, 110.6, 7.9, -27.5], [811.4, 112.1, 7.5, -25.3], [786.2, 113.3, 8.3, -30.2],
  [801.5, 114.5, 7.9, -27.5], [775, 116.3, 8.8, -33.8], [791.2, 117.2, 8.3, -30.2], [763.7, 120, 9.3, -38.4], [780.9, 120.3, 8.8, -33.8],
  [770.6, 124, 9.3, -38.4], [752.2, 124.4, 9.9, -44.6], [760.6, 128.3, 9.9, -44.6], [741.1, 129.9, 10.7, -53.2], [751.4, 133.4, 10.7, -53.2],
  [731.3, 136.8, 11.7, -64.6], [744, 139.6, 11.7, -64.6], [724.2, 145.6, 12.9, -78.4], [739.4, 147, 12.9, -78.4], [738.8, 155.5, 14.3, -91.7],
  [721.6, 155.8, 14.3, -91.7], [742.3, 165.1, 15.9, -101.8], [723.7, 166.9, 15.9, -101.8], [749.6, 175.6, 17.6, -108], [729.6, 178.6, 17.6, -108],
  [759.7, 187.2, 19.4, -110.6], [738, 190.9, 19.4, -110.6], [771.5, 200.2, 21.3, -109.6], [747.4, 204.1, 21.3, -109.6], [783.2, 215.3, 23.5, -104.5],
  [755.8, 218.5, 23.5, -104.5], [791.2, 233.3, 26.1, -93.5], [760, 234.2, 26.1, -93.5], [755.1, 250.5, 28.9, -75.8], [788.7, 254.4, 28.9, -75.8],
  [737.9, 266.5, 31.5, -56.9], [769.5, 276, 31.5, -56.9], [711.7, 280.7, 31.5, -43.7], [679.1, 292.9, 31.5, -35.3], [737.9, 293.3, 31.5, -43.7],
  [700.9, 307.1, 31.5, -35.3],
]

/** Little round trees on the far hill: x, ground y, crown radius. */
const TREES: ReadonlyArray<readonly [number, number, number]> = [
  [300, 106.3, 13], [322, 104.9, 9], [1140, 85.2, 12], [1162, 85.4, 8.5], [1290, 91, 10],
]

function Tile({ x, y, size, turn }: { x: number; y: number; size: number; turn: number }) {
  const h = size / 2
  const r = +(size * 0.26).toFixed(1)
  const shape = `scale(1 0.46) rotate(${turn})`
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x={-h} y={-h} width={size} height={size} rx={r} transform={`translate(0 ${(size / 6).toFixed(1)}) ${shape}`} style={{ fill: 'var(--hub-tile-e)' }} />
      <rect x={-h} y={-h} width={size} height={size} rx={r} transform={shape} style={{ fill: 'var(--hub-tile)' }} />
    </g>
  )
}

/**
 * The calm picture behind the page: a sky wash, and along the bottom low hills
 * with a trail of tiles winding up to a flag. It is pinned to the scroller, so
 * a long list scrolls over it and nothing on it moves.
 */
export function HubBackdrop() {
  const ref = useRef<HTMLDivElement>(null)

  // Pinned to the visible height of the scroller it sits in, measured, since
  // the shell's top bar and padding differ by width.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let scroller: HTMLElement | null = el.parentElement
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement
    if (!scroller) return
    const target = scroller
    const fit = () => el.style.setProperty('--hub-view', `${target.clientHeight}px`)
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(target)
    return () => ro.disconnect()
  }, [])

  return (
    <div ref={ref} className={s.backdrop} aria-hidden="true">
      <svg className={s.land} viewBox="0 0 1440 260" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
        <path d="M0 112 C120 84 250 78 380 96 C520 116 640 84 780 92 C900 99 960 82 1080 74 C1220 66 1340 92 1440 84 V260 H0 Z" style={{ fill: 'var(--hub-hill1)' }} />
        {TREES.map(([x, ground, r]) => (
          <g key={x} style={{ fill: 'var(--hub-hill3)' }}>
            <rect x={x - 1.6} y={ground - r * 1.1} width={3.2} height={r * 1.1} rx={1.6} />
            <circle cx={x} cy={ground - r * 1.45} r={r} />
          </g>
        ))}
        <path d="M0 150 C160 128 330 124 500 136 C640 146 720 108 842 104 C960 100 1060 128 1200 134 C1300 138 1380 126 1440 120 V260 H0 Z" style={{ fill: 'var(--hub-hill2)' }} />
        <path d="M0 206 C200 184 420 186 560 198 C700 210 820 214 980 200 C1140 186 1300 184 1440 194 V260 H0 Z" style={{ fill: 'var(--hub-hill4)' }} />
        <rect x="844.6" y="66" width="2.8" height="36" rx="1.4" opacity=".55" style={{ fill: 'var(--hub-pole)' }} />
        <path d="M847.4 67 L870 73 L847.4 80 Z" opacity=".5" style={{ fill: 'var(--ss-accent)' }} />
        <ellipse cx="846" cy="101.5" rx="7" ry="2" style={{ fill: 'var(--hub-shadow)' }} />
        {TRAIL.map(([x, y, size, turn]) => <Tile key={`${x}-${y}`} x={x} y={y} size={size} turn={turn} />)}
      </svg>
    </div>
  )
}
