/**
 * The geometry and glaze of a gap tile: a rounded square cut into one piece
 * per mark. Earned marks are pieces set in the tile; lost marks leave the clay
 * slot showing. Pure and deterministic, so the same tile always cuts the same
 * way (on the results page now, and on the Gap Map later).
 */

export type TileStage = 'whole' | 'lime' | 'yellow' | 'orange' | 'red'

export interface Glaze {
  /** Gradient light, mid and dark. */
  a: string
  b: string
  c: string
  /** The tile's thickness, seen below the face. */
  side: string
  /** The glyph on the face. */
  ink: string
}

/** Glaze by how much of the tile is set; the same five stages the Gap Map uses. */
export const GLAZE: Record<TileStage, Glaze> = {
  whole: { a: '#5CCFAF', b: '#2FA58A', c: '#23876F', side: '#1B6E5A', ink: '#E3FAF2' },
  lime: { a: '#B5DE6A', b: '#8CC63F', c: '#73A92F', side: '#5A8A24', ink: '#F4FBE6' },
  yellow: { a: '#F9D46E', b: '#F2B035', c: '#DA9A22', side: '#B07818', ink: '#FFF6DE' },
  orange: { a: '#F7A57D', b: '#EE7B4A', c: '#D9643A', side: '#AE4C2A', ink: '#FFEDE3' },
  red: { a: '#EF7D7D', b: '#DB4B4B', c: '#C33C3C', side: '#952D2D', ink: '#FFE6E6' },
}

/** Stage from a 0..100 percentage of the tile that is set. */
export function stageOf(percent: number): TileStage {
  const p = Number.isFinite(percent) ? percent : 0
  return p >= 80 ? 'whole' : p >= 65 ? 'lime' : p >= 50 ? 'yellow' : p >= 25 ? 'orange' : 'red'
}

/**
 * The most pieces a tile is drawn with. A topic worth fifteen marks cut into
 * fifteen slivers reads as a starburst, not a tile; past this the pieces stand
 * for marks in proportion.
 */
export const MAX_PIECES = 12

/**
 * How many pieces to draw for `marks`, and which of them are set, keeping the
 * order the marks were earned in. With more marks than MAX_PIECES the set
 * pieces are the earned share, rounded, never rounding a lost mark away to a
 * whole tile or an earned one away to nothing.
 */
export function piecesFor(earned: readonly boolean[]): boolean[] {
  const n = earned.length
  if (n === 0) return [false]
  if (n <= MAX_PIECES) return [...earned]
  const have = earned.filter(Boolean).length
  let set = Math.round((have / n) * MAX_PIECES)
  if (have > 0 && set === 0) set = 1
  if (have < n && set === MAX_PIECES) set = MAX_PIECES - 1
  return Array.from({ length: MAX_PIECES }, (_, i) => i < set)
}

type Pt = [number, number]

export interface TileCut {
  /** One polygon per piece, in a 100x100 box (slightly overhanging the edges). */
  polys: Pt[][]
}

function rngOf(seed: number): () => number {
  let s = seed >>> 0 || 1
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

const CUTS = new Map<number, TileCut>()

/** Cut a 100x100 square into n pieces along jagged seams that all meet near the middle. */
export function cutsFor(n: number): TileCut {
  const count = Math.max(1, Math.floor(n))
  const cached = CUTS.get(count)
  if (cached) return cached
  if (count <= 1) {
    const one: TileCut = { polys: [[[-2, -2], [102, -2], [102, 102], [-2, 102]]] }
    CUTS.set(count, one)
    return one
  }
  const rnd = rngOf(count * 97 + 13)
  const cx = 50 + (rnd() - 0.5) * 8
  const cy = 48 + (rnd() - 0.5) * 8
  const a0 = -1.9 + rnd() * 0.5
  const TAU = 2 * Math.PI
  const rays: { a: number; pts: Pt[] }[] = []
  for (let i = 0; i < count; i++) {
    const a = a0 + (i * TAU) / count + (rnd() - 0.5) * ((0.5 / count) * 2)
    const dx = Math.cos(a)
    const dy = Math.sin(a)
    let t = 1e9
    if (dx > 0) t = Math.min(t, (104 - cx) / dx)
    if (dx < 0) t = Math.min(t, (-4 - cx) / dx)
    if (dy > 0) t = Math.min(t, (104 - cy) / dy)
    if (dy < 0) t = Math.min(t, (-4 - cy) / dy)
    const px = -dy
    const py = dx
    const pts: Pt[] = [[cx, cy]]
    ;[0.3, 0.55, 0.8].forEach((f, k) => {
      const o = (k % 2 ? -1 : 1) * (3 + rnd() * 3.5)
      pts.push([cx + dx * t * f + px * o, cy + dy * t * f + py * o])
    })
    pts.push([cx + dx * t, cy + dy * t])
    rays.push({ a: ((a % TAU) + TAU) % TAU, pts })
  }
  rays.sort((p, q) => p.a - q.a)
  const corners = ([[104, 104], [-4, 104], [-4, -4], [104, -4]] as Pt[]).map((p) => ({
    p,
    a: (Math.atan2(p[1] - cy, p[0] - cx) + TAU) % TAU,
  }))
  const polys = rays.map((r, i) => {
    const s = rays[(i + 1) % count]
    const a1 = r.a
    let a2 = s.a
    if (a2 <= a1) a2 += TAU
    const between = corners
      .map((c) => ({ p: c.p, a: c.a < a1 ? c.a + TAU : c.a }))
      .filter((c) => c.a > a1 && c.a < a2)
      .sort((p, q) => p.a - q.a)
      .map((c) => c.p)
    return [...r.pts, ...between, ...s.pts.slice().reverse()]
  })
  const cut: TileCut = { polys }
  CUTS.set(count, cut)
  return cut
}

/** SVG points attribute. */
export function pointsAttr(poly: readonly Pt[]): string {
  return poly.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
}
