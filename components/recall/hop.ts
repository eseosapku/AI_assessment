// The hop: a rated card shrinks and arcs into the pile for the day it comes back. A copy of the card flies, so the
// next card can take its place underneath. Web Animations, transform and opacity only, never looping. Reduced motion
// (the OS or html[data-a11y-motion="reduced"]) gives a quick fade in place instead. The timings are the approved
// mockup's (.superpowers/recall-v4/recall.js, rcFly). The pure parts are tested in hop.test.ts.

/** How long the hop takes: longer for a longer wait, 440 ms for later today, never more than 920 ms. */
export const hopDuration = (days: number) => Math.round(Math.min(920, 440 + 104 * Math.log2(1 + Math.max(0, days))))

/** How high the arc rises above the straight line, in px: higher for a longer wait. */
export const hopHeight = (days: number) => Math.round(Math.min(260, 50 + 64 * Math.log2(1 + Math.max(0, days))))

/** The fade that stands in for the hop when motion is reduced. */
export const FADE_MS = 160

const fix = (n: number, d: number) => (Math.abs(n) < 1e-9 ? 0 : n).toFixed(d)

/**
 * The hop's keyframes, from the card's place (0, 0, full size) to the pile (dx, dy, `scale`). It eases out along the
 * way, lifts in a parabola `hopHeight(days)` above the straight line, tips a little towards where it is going, shrinks
 * fastest at the start, and fades over the last tenth as it settles on the pile.
 */
export function hopFrames({ dx, dy, scale, days, steps = 28 }: { dx: number; dy: number; scale: number; days: number; steps?: number }): Keyframe[] {
  const H = hopHeight(days)
  const dir = Math.sign(dx) || 1
  const frames: Keyframe[] = []
  for (let k = 0; k <= steps; k++) {
    const u = k / steps
    const t = 1 - Math.pow(1 - u, 1.5)
    const x = dx * t
    const y = dy * t - H * 4 * t * (1 - t)
    const s = scale + (1 - scale) * Math.pow(1 - u, 2.6)
    const r = dir * 6 * Math.sin(Math.PI * u)
    frames.push({
      offset: u,
      transform: `translate(${fix(x, 1)}px, ${fix(y, 1)}px) rotate(${fix(r, 2)}deg) scale(${fix(s, 4)})`,
      opacity: u > 0.9 ? +fix(1 - (u - 0.9) / 0.1, 3) : 1,
    })
  }
  return frames
}

/**
 * Where the copy ends: one little card's size, centred on the pile, on top of the `stack` cards already there.
 * The strip draws at most five, so the sixth and later land where the fifth sits. Mirrors .rc-mc in recall.css:
 * bottom = 4px + i * --off, inside the pile's bottom border.
 */
export function landingBox(
  pile: { left: number; width: number; bottom: number },
  o: { mw: number; mh: number; off: number; border: number; stack: number },
): { left: number; top: number; width: number; height: number } {
  const k = Math.max(0, Math.min(4, o.stack))
  return { left: pile.left + pile.width / 2 - o.mw / 2, top: pile.bottom - 4 - o.border - k * o.off - o.mh, width: o.mw, height: o.mh }
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false
  return document.documentElement.getAttribute('data-a11y-motion') === 'reduced' || Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

export type HopHandle = {
  /** Skip to the end: the copy is gone and onLand has run when this returns. */
  finish(): void
  /** Leaving the page: the copy goes, and onLand never runs. */
  cancel(): void
}

/**
 * Flies a copy of `card` into `pile` (a Coming back .rc-pile), then removes it and calls onLand once. Without a
 * pile, or with reduced motion, the copy fades where it is. The copy sits in a body-level layer that carries the
 * page's .rc tokens; it is hidden from assistive tech and can't be clicked or focused.
 */
export function flyCard({ card, pile, days, reduced, onLand }: {
  card: HTMLElement
  pile: HTMLElement | null
  days: number
  reduced: boolean
  onLand: () => void
}): HopHandle {
  const a = card.getBoundingClientRect()
  const layer = document.createElement('div')
  layer.className = 'rc rv-fly-layer'
  layer.setAttribute('aria-hidden', 'true')
  layer.inert = true
  const copy = card.cloneNode(true) as HTMLElement
  copy.removeAttribute('id')
  copy.removeAttribute('aria-label')
  copy.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'))
  copy.classList.add('rv-fly')
  Object.assign(copy.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` })
  layer.appendChild(copy)
  document.body.appendChild(layer)
  // The answer keeps the place it was scrolled to.
  const from = card.querySelectorAll<HTMLElement>('[data-rv-scroll]')
  const to = copy.querySelectorAll<HTMLElement>('[data-rv-scroll]')
  from.forEach((el, i) => { if (to[i]) to[i].scrollTop = el.scrollTop })

  let anim: Animation
  if (reduced || !pile) {
    anim = copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: 'linear', fill: 'both' })
  } else {
    const cs = getComputedStyle(pile)
    const num = (name: string, fallback: number) => parseFloat(cs.getPropertyValue(name)) || fallback
    const r = pile.getBoundingClientRect()
    const b = landingBox(r, {
      mw: num('--mw', 58),
      mh: num('--mh', 34),
      off: num('--off', 5),
      border: parseFloat(cs.borderBottomWidth) || 0,
      stack: pile.querySelectorAll('.rc-mc:not(.rc-mc-ghost)').length,
    })
    const dx = b.left + b.width / 2 - (a.left + a.width / 2)
    const dy = b.top + b.height / 2 - (a.top + a.height / 2)
    anim = copy.animate(hopFrames({ dx, dy, scale: b.width / Math.max(1, a.width), days }), { duration: hopDuration(days), easing: 'linear', fill: 'both' })
  }

  let over = false
  const end = () => {
    if (over) return
    over = true
    layer.remove()
    onLand()
  }
  anim.onfinish = end
  return {
    finish() {
      if (over) return
      anim.finish()
      end()
    },
    cancel() {
      over = true
      anim.cancel()
      layer.remove()
    },
  }
}

/** The landing: the pile's top card drops into place and its count ticks up (a fade when motion is reduced). */
export function settlePile(slot: Element | null, reduced: boolean) {
  if (!slot) return
  const minis = slot.querySelectorAll<HTMLElement>('.rc-mc:not(.rc-mc-ghost)')
  const top = minis[minis.length - 1]
  const count = slot.querySelector<HTMLElement>('.rc-sn')
  const fade: Keyframe[] = [{ opacity: 0 }, { opacity: 1 }]
  top?.animate(reduced ? fade : [{ opacity: 0.3, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }], { duration: reduced ? FADE_MS : 200, easing: 'ease-out' })
  count?.animate(reduced ? fade : [{ opacity: 0.2, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: reduced ? FADE_MS : 260, easing: 'ease-out' })
}
