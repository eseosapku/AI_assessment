'use client'

import { useEffect, useLayoutEffect, useState } from 'react'
import { BED, BODY, CV, FLASH, FLASH_AT, MOVES, type Stage } from './plates'
import { calm } from './motion'

/**
 * A section's plate, as the demo draws it: the glazed square plate in one of
 * five stages from smashed (s0) to whole (s4), or pale while untried, on its
 * striped bed. Flat pictures, stacked; the bed never moves.
 *
 * `mendFrom` is the stage the plate was in before a gap was fixed. The plate is
 * then put back together: its loose pieces swing into place, the rubble goes,
 * the whole plate fades up and its four squares flash. The page's one
 * signature moment; with reduced motion the mended plate is simply shown.
 */
export function Plate({ stage, mendFrom = null }: { stage: Stage; mendFrom?: Stage | null }) {
  const mending = !!mendFrom && mendFrom !== stage && mendFrom !== 'none'
  // idle: nothing to mend. set: the broken pieces laid out. go: moving into place. done.
  const [phase, setPhase] = useState<'idle' | 'set' | 'go' | 'done'>('idle')
  useLayoutEffect(() => {
    if (mending && phase === 'idle' && !calm()) setPhase('set')
  }, [mending, phase])
  useEffect(() => {
    if (phase === 'set') {
      let b = 0
      const a = requestAnimationFrame(() => { b = requestAnimationFrame(() => setPhase('go')) })
      return () => { cancelAnimationFrame(a); cancelAnimationFrame(b) }
    }
    if (phase === 'go') {
      const t = window.setTimeout(() => setPhase('done'), 1500)
      return () => window.clearTimeout(t)
    }
  }, [phase])

  const move = mending ? MOVES[mendFrom as Stage] : undefined
  const active = phase === 'set' || phase === 'go'
  const pct = (n: number, of: number) => `${(n / of) * 100}%`
  let chunk = 0
  let rub = 0
  return (
    <span className={`gm-pv${active ? ` mend ${phase}` : ''}`} aria-hidden="true">
      <img className="gm-pbed l" src={BED.light} alt="" draggable={false} />
      <img className="gm-pbed d" src={BED.dark} alt="" draggable={false} />
      {/* while mending, the stage it was in shows first (or its base and loose pieces), and the mended plate fades up over it */}
      <img className="gm-pbody" src={BODY[active && !move ? (mendFrom as Stage) : stage]} alt="" draggable={false} style={active && move ? { opacity: 0 } : undefined} />
      {active && move && (
        <>
          <img className="gm-pbase" src={move.base} alt="" draggable={false} />
          {move.parts.map((p, i) => {
            const kind = p.k
            const delay = kind === 'chunk' ? 170 + chunk++ * 46 : kind === 'rub' ? rub++ * 38 : 460
            const to =
              kind === 'chunk' ? `translate(${pct(p.dx, p.w)}, ${pct(p.dy, p.h)}) rotate(${p.rot}deg)`
              : kind === 'rub' ? `translate(${pct(p.dx, p.w)}, ${pct(p.dy, p.h)}) scale(.42)`
              : 'scale(1)'
            return (
              <img
                key={i}
                className={`gm-pp ${kind}`}
                src={p.src}
                alt=""
                draggable={false}
                style={{
                  left: pct(p.x - CV.x, CV.w), top: pct(p.y - CV.y, CV.h), width: pct(p.w, CV.w), height: pct(p.h, CV.h),
                  transformOrigin: `${p.ox}% ${p.oy}%`,
                  transform: phase === 'go' ? to : kind === 'sq' ? 'scale(.1)' : 'none',
                  // transform, then opacity: a chunk swings into place, and fades only once the whole plate is up
                  transitionDelay: kind === 'chunk' ? `${delay}ms, 790ms` : `${delay}ms`,
                }}
              />
            )
          })}
        </>
      )}
      {active && <img className="gm-pnew" src={BODY[stage]} alt="" draggable={false} />}
      {active && stage === 's4' &&
        FLASH_AT.map((q, k) => (
          <img
            key={k}
            className="gm-pflash"
            src={FLASH}
            alt=""
            draggable={false}
            style={{ left: pct(q.x - 30 - CV.x, CV.w), top: pct(q.y - 17 - CV.y, CV.h), animationDelay: `${950 + [0, 1, 3, 2][k] * 80}ms` }}
          />
        ))}
    </span>
  )
}
