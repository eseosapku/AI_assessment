import { describe, expect, it } from 'vitest'
import { hopDuration, hopFrames, hopHeight, landingBox } from './hop'

const parse = (t: string) => {
  const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\) rotate\((-?[\d.]+)deg\) scale\(([\d.]+)\)/.exec(t)
  if (!m) throw new Error('bad transform ' + t)
  return { x: +m[1], y: +m[2], r: +m[3], s: +m[4] }
}

describe('the hop', () => {
  it('takes longer, and arcs higher, the longer the card waits', () => {
    expect(hopDuration(0)).toBe(440)
    expect(hopDuration(1)).toBeGreaterThan(hopDuration(0))
    expect(hopDuration(6)).toBeGreaterThan(hopDuration(3))
    expect(hopDuration(60)).toBe(920)
    expect(hopHeight(0)).toBe(50)
    expect(hopHeight(3)).toBeGreaterThan(hopHeight(1))
    expect(hopHeight(25)).toBeGreaterThan(hopHeight(6))
    expect(hopHeight(400)).toBe(260)
  })

  it('animates transform and opacity only, from the card to the pile, shrinking as it lifts', () => {
    const f = hopFrames({ dx: 300, dy: 400, scale: 0.07, days: 3 })
    for (const k of f) expect(Object.keys(k).sort()).toEqual(['offset', 'opacity', 'transform'])
    const first = parse(f[0].transform as string)
    const last = parse(f[f.length - 1].transform as string)
    expect(first).toEqual({ x: 0, y: 0, r: 0, s: 1 })
    expect(last.x).toBeCloseTo(300, 0)
    expect(last.y).toBeCloseTo(400, 0)
    expect(last.s).toBeCloseTo(0.07, 3)
    expect(f[0].opacity).toBe(1)
    expect(f[f.length - 1].opacity).toBe(0)
    const scales = f.map((k) => parse(k.transform as string).s)
    expect(scales.every((s, i) => i === 0 || s <= scales[i - 1] + 1e-9)).toBe(true)
  })

  it('lobs a long wait higher above the straight line than a short one', () => {
    const lift = (days: number) => {
      const f = hopFrames({ dx: 300, dy: 400, scale: 0.07, days })
      // how far above the straight path from start to end the card rises
      return Math.max(...f.map((k) => { const p = parse(k.transform as string); return (400 * p.x) / 300 - p.y }))
    }
    expect(lift(30)).toBeGreaterThan(lift(3))
    expect(lift(3)).toBeGreaterThan(lift(0))
  })

  it('lands on top of the cards already on the pile', () => {
    const pile = { left: 100, width: 80, bottom: 500 }
    expect(landingBox(pile, { mw: 58, mh: 34, off: 5, border: 2, stack: 0 })).toEqual({ left: 111, top: 460, width: 58, height: 34 })
    expect(landingBox(pile, { mw: 58, mh: 34, off: 5, border: 2, stack: 3 }).top).toBe(445)
    // never above the fifth card: the pile draws five at most
    expect(landingBox(pile, { mw: 58, mh: 34, off: 5, border: 2, stack: 9 }).top).toBe(440)
  })
})
