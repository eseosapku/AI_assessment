'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Kana } from '@/components/studylab/kana/Kana'
import type { KanaPose } from '@/lib/studylab/kana/poses'
import { sectionLabel, type RackChapter, type RackSection } from '@/lib/studylab/rack'
import { plateFace, type PlateFace, type Stage } from './model'
import { CV, PU } from './plates'
import { Plate } from './Plate'
import { calm } from './motion'

const clamp = (a: number, v: number, b: number) => Math.max(a, Math.min(b, v))
const PHONE = '(max-width: 700px)'
/** Kana's drawing is 440 wide and 410 tall; her feet are at 93% of its height. */
const KANA_H = 410 / 440

interface Pt { x: number; y: number }
interface Board { W: number; H: number; pw: number; side: boolean; big: boolean; nodes: Pt[]; lw: number; stones: (Pt & { seg: number })[]; r: number; ry: number; th: number }

/**
 * Where the plates go, as the demo lays them: one plate big and centred, two or
 * three apart on a diagonal, more winding down the board in book order; on a
 * narrow board they zigzag with their names beside them. Stones follow the bends
 * between them, and a short chapter gets a little of the route in and out.
 */
function layoutBoard(n: number, W: number, Hv: number, firstGap: boolean, phone: boolean, names: string[]): Board | null {
  if (!W || !n) return null
  const side = W < 620
  const base = Math.min(clamp(176, window.innerWidth * 0.136, 250), Math.max(136, (window.innerHeight - 332) / 2.6))
  const first = firstGap ? 0.9 : 0.64
  let pw: number
  let nodes: Pt[]
  let H: number
  const ptxH = n <= 3 ? 56 : 46
  if (side) {
    pw = n === 1 ? Math.min(W * 0.62, 250) : Math.min(W * 0.5, phone ? 176 : 190)
    const top = first * pw + 10
    if (n === 1) {
      nodes = [{ x: W / 2, y: top }]
      H = top + pw * 0.62 + 66
    } else {
      const mx = pw * 0.57, dy = pw * 1.1
      nodes = Array.from({ length: n }, (_, i) => ({ x: i % 2 ? W - mx : mx, y: top + i * dy }))
      H = top + (n - 1) * dy + pw * 0.42 + 12
    }
  } else {
    const cols = W >= 1240 && n >= 8 ? 4 : 3
    if (n === 1) pw = Math.min(W * 0.36, Hv * 0.6, 420)
    else if (n === 2) pw = Math.min(W * 0.29, Hv * 0.44, 360)
    else if (n === 3) pw = Math.min(W * 0.26, Hv * 0.37, 320)
    else pw = clamp(base, Math.min(W / (cols + 0.75), Hv / 3.1), 300)
    pw = Math.max(pw, Math.min(base, W * 0.24))
    const top = first * pw + 10
    const need = pw * 0.41 + ptxH + 14
    if (n <= 3) {
      const xs = n === 1 ? [0.5] : n === 2 ? [0.27, 0.73] : [0.2, 0.8, 0.45]
      const dy = n === 1 ? 0 : clamp(pw * 0.6, (Hv - top - need) / (n - 1), pw * 1.3)
      const y0 = n === 1 ? Math.max(top, (Hv - need + top) / 2 - pw * 0.1) : Math.max(top, (Hv - need - (n - 1) * dy + top) / 2)
      nodes = xs.map((x, i) => ({ x: x * W, y: y0 + i * dy }))
      H = Math.max(Hv, nodes[n - 1].y + need)
    } else {
      const mx = Math.max(pw * 0.68, 70), step = (W - 2 * mx) / (cols - 1), per = 2 * (cols - 1)
      const dy = clamp(pw * 0.75, (Hv - top - need) / (n - 1), pw * 1.02)
      nodes = Array.from({ length: n }, (_, i) => {
        const m = i % per
        return { x: mx + (m < cols ? m : per - m) * step, y: top + i * dy }
      })
      H = Math.max(Hv, top + (n - 1) * dy + need + 18)
    }
  }
  const canvasW = (CV.w / PU) * pw
  const lw = side ? W : Math.min(W, Math.max(canvasW * 1.02, pw * 1.34))

  // what the stones go round: the plates, and the names under (or beside) them
  const blocks = nodes.map((N, i) => {
    if (side && n > 1) {
      const rev = i % 2 === 1
      return rev ? { l: 0, r: N.x - canvasW / 2, t: N.y - 30, b: N.y + 60 } : { l: N.x + canvasW / 2, r: W, t: N.y - 30, b: N.y + 60 }
    }
    const half = Math.min(lw, Math.max(110, names[i].length * 11)) / 2 + 10
    const t = N.y + pw * 0.41 - 6
    return { l: N.x - half, r: N.x + half, t, b: t + ptxH + 12 }
  })
  const inside = (x: number, y: number) =>
    nodes.some((N) => Math.abs(x - N.x) / (pw * 0.66) + Math.abs(y - N.y - pw * 0.05) / (pw * 0.37) < 1) ||
    blocks.some((b) => x > b.l && x < b.r && y > b.t && y < b.b) || x < 8 || x > W - 8 || y < 6
  const curve = (a: Pt, b: Pt): Pt[] => {
    const dx = b.x - a.x, dy = b.y - a.y
    return side ? [a, { x: a.x, y: a.y + dy * 0.62 }, { x: b.x, y: b.y - dy * 0.62 }, b] : [a, { x: a.x + dx * 0.58, y: a.y + dy * 0.05 }, { x: b.x - dx * 0.58, y: b.y - dy * 0.05 }, b]
  }
  const at = (C: Pt[], t: number): Pt => {
    const u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
    return { x: k.reduce((s, v, i) => s + v * C[i].x, 0), y: k.reduce((s, v, i) => s + v * C[i].y, 0) }
  }
  const segs: { C: Pt[]; seg: number }[] = []
  nodes.forEach((N, i) => { if (i < n - 1) segs.push({ C: curve(N, nodes[i + 1]), seg: i }) })
  if (!side && n <= 3) {
    segs.unshift({ C: curve({ x: Math.max(14, nodes[0].x - pw * 1.05), y: Math.max(16, nodes[0].y - pw * 0.5) }, nodes[0]), seg: -1 })
    segs.push({ C: curve(nodes[n - 1], { x: Math.min(W - 14, nodes[n - 1].x + pw * 1.1), y: Math.min(H - 20, nodes[n - 1].y + pw * 0.5) }), seg: n - 1 })
  }
  const gap = clamp(19, pw * 0.118, 32)
  const stones: (Pt & { seg: number })[] = []
  for (const { C, seg } of segs) {
    const P: (Pt & { len: number; free: boolean })[] = []
    let len = 0
    let last: Pt | null = null
    for (let i = 0; i <= 80; i++) {
      const q = at(C, i / 80)
      if (last) len += Math.hypot(q.x - last.x, q.y - last.y)
      last = q
      P.push({ ...q, len, free: !inside(q.x, q.y) })
    }
    const free = P.filter((q) => q.free)
    if (free.length < 2) continue
    const a = free[0].len, b = free[free.length - 1].len, k = Math.max(1, Math.round((b - a) / gap))
    for (let j = 0; j <= k; j++) {
      const L = k ? a + ((b - a) * j) / k : a
      const q = P.reduce((m, v) => (Math.abs(v.len - L) < Math.abs(m.len - L) ? v : m), P[0])
      if (q.free) stones.push({ x: q.x, y: q.y, seg })
    }
  }
  const r = clamp(4.2, pw * 0.027, 7.5)
  return { W, H, pw, side, big: !side && n <= 3, nodes, lw, stones, r, ry: r * 0.56, th: clamp(1.6, pw * 0.011, 2.8) }
}

type Kind = 'hover' | 'wary' | 'stand' | 'idle'
const kindOf = (f: PlateFace): Kind => (f.band === 'gap' ? 'hover' : f.band === 'shaky' ? 'wary' : f.band === 'none' ? 'idle' : 'stand')

/**
 * The board: the chapter's sections as plates on a dotted path. Kana hovers over
 * a gap (it is too broken to stand on), stands warily on a shaky plate and
 * square on a whole one. `mendKey` names a plate whose gap has just been fixed:
 * it is put back together from `mendFrom`.
 */
export function Path({
  chapter,
  selected,
  standOn,
  mendKey,
  mendFrom,
  celebrating,
  onSelect,
}: {
  chapter: RackChapter
  selected: RackSection | null
  standOn: RackSection | null
  mendKey: string | null
  mendFrom: Stage | null
  celebrating: boolean
  onSelect: (s: RackSection) => void
}) {
  const path = useRef<HTMLDivElement>(null)
  const pk = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ W: 0, Hv: 0, phone: false, ticket: 0 })
  const faces = useMemo(() => chapter.sections.map((s) => plateFace(chapter, s)), [chapter])
  const names = chapter.sections.map((s) => s.name)

  // The board's size, and the ticket's height (the path ends above it).
  useEffect(() => {
    const el = path.current
    const bed = el?.parentElement
    if (!el || !bed) return
    const mq = window.matchMedia(PHONE)
    const measure = () => {
      const ticket = bed.querySelector<HTMLElement>('.gm-sheet')?.offsetHeight ?? 0
      setSize({ W: el.clientWidth, Hv: bed.clientHeight - ticket - 16, phone: mq.matches, ticket })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(bed)
    const t = bed.querySelector<HTMLElement>('.gm-sheet')
    if (t) ro.observe(t)
    mq.addEventListener('change', measure)
    return () => { ro.disconnect(); mq.removeEventListener('change', measure) }
  }, [])

  const board = useMemo(
    () => (typeof window === 'undefined' ? null : layoutBoard(chapter.sections.length, size.W, size.phone ? 9999 : size.Hv, faces[0]?.band === 'gap', size.phone, names)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chapter.sections.length, size, faces],
  )

  const standIndex = Math.max(0, chapter.sections.findIndex((s) => s.key === standOn?.key))
  const selIndex = chapter.sections.findIndex((s) => s.key === selected?.key)
  const kind = faces[standIndex] ? kindOf(faces[standIndex]) : 'idle'
  const kanaBox = useCallback(
    (i: number, k: Kind) => {
      if (!board) return null
      const N = board.nodes[i]
      const w = board.pw * 0.6, kh = w * KANA_H
      if (k === 'hover') return { x: N.x - w / 2, y: N.y - kh * 0.97 - board.pw * (size.phone ? 0.3 : 0.36), w }
      if (k === 'wary') return { x: N.x - w / 2 - board.pw * 0.03, y: N.y - kh * 0.93 - board.pw * 0.085, w }
      return { x: N.x - w / 2, y: N.y - kh * 0.93, w }
    },
    [board, size.phone],
  )
  const box = kanaBox(standIndex, kind)
  const pose: KanaPose = celebrating && kind !== 'hover' ? 'celebrate' : kind === 'hover' ? 'fly' : kind === 'wary' ? 'concerned' : kind === 'idle' ? 'point' : 'happy'

  // Kana flies from her old plate to the new one in an arc.
  const prev = useRef<{ i: number; x: number; y: number } | null>(null)
  const [flying, setFlying] = useState(false)
  useLayoutEffect(() => {
    if (!box) return
    const was = prev.current
    prev.current = { i: standIndex, x: box.x, y: box.y }
    const node = pk.current
    if (!was || was.i === standIndex || !node || typeof node.animate !== 'function' || calm()) return
    const H = Math.max(66, Math.abs(was.y - box.y) * 0.42)
    const frames: Keyframe[] = []
    for (let k = 0; k <= 12; k++) {
      const t = k / 12
      frames.push({ transform: `translate(${(was.x + (box.x - was.x) * t).toFixed(1)}px, ${(was.y + (box.y - was.y) * t - H * 4 * t * (1 - t)).toFixed(1)}px)`, offset: t })
    }
    setFlying(true)
    const anim = node.animate(frames, { duration: clamp(470, Math.hypot(box.x - was.x, box.y - was.y) * 0.9, 720), easing: 'cubic-bezier(.35,.1,.45,1)' })
    const done = () => setFlying(false)
    anim.onfinish = done
    anim.oncancel = done
    return () => anim.cancel()
  }, [standIndex, box?.x, box?.y]) // eslint-disable-line react-hooks/exhaustive-deps

  // On opening, the plate that matters sits mid-board: the one being mended, else Kana's.
  const centred = useRef<string | null>(null)
  useEffect(() => {
    const el = path.current
    if (!el || !board) return
    const i = mendKey ? Math.max(0, chapter.sections.findIndex((s) => s.key === mendKey)) : standIndex
    const mark = `${chapter.topicId}:${i}:${board.W}`
    if (centred.current === mark) return
    centred.current = mark
    const N = board.nodes[i]
    if (size.phone) {
      el.querySelectorAll<HTMLElement>('.gm-pl')[i]?.scrollIntoView({ block: 'center' })
      return
    }
    el.scrollTop = Math.max(0, N.y - el.clientHeight * 0.56)
  }, [board, mendKey, standIndex, chapter.topicId, chapter.sections, size.phone])

  const dia = (x: number, y: number) =>
    board ? `M${(x - board.r).toFixed(1)} ${y.toFixed(1)}L${x.toFixed(1)} ${(y - board.ry).toFixed(1)}L${(x + board.r).toFixed(1)} ${y.toFixed(1)}L${x.toFixed(1)} ${(y + board.ry).toFixed(1)}Z` : ''
  const canvasTop = board ? (-CV.y / PU) * board.pw : 0
  const canvasW = board ? (CV.w / PU) * board.pw : 0

  return (
    <div ref={path} className="gm-path" style={!size.phone && size.ticket ? { bottom: size.ticket - 6 } : undefined}>
      <div
        className={`gm-pinner${board?.big ? ' big' : ''}${board?.side && chapter.sections.length > 1 ? ' sided' : ''}`}
        style={board ? ({ height: board.H, '--pw': `${board.pw.toFixed(1)}px` } as React.CSSProperties) : undefined}
      >
        {board && (
          <svg className="gm-stones" width={board.W} height={Math.round(board.H)} viewBox={`0 0 ${board.W} ${Math.round(board.H)}`} aria-hidden="true">
            <path className="st-e" d={board.stones.map((s) => dia(s.x, s.y + board.th)).join('')} />
            <path className="st-on" d={board.stones.filter((s) => s.seg < standIndex).map((s) => dia(s.x, s.y)).join('')} />
            <path className="st-off" d={board.stones.filter((s) => s.seg >= standIndex).map((s) => dia(s.x, s.y)).join('')} />
          </svg>
        )}
        {board &&
          chapter.sections.map((s, i) => {
            const f = faces[i]
            const N = board.nodes[i]
            const sidedRow = board.side && chapter.sections.length > 1
            const rev = sidedRow && i % 2 === 1
            const style: React.CSSProperties = sidedRow
              ? { top: N.y - canvasTop, left: 0, width: board.W }
              : { top: N.y - canvasTop, left: clamp(0, N.x - board.lw / 2, board.W - board.lw), width: board.lw }
            const pvStyle: React.CSSProperties | undefined = sidedRow
              ? rev ? { margin: `0 ${(board.W - N.x - canvasW / 2).toFixed(1)}px 0 0` } : { margin: `0 0 0 ${(N.x - canvasW / 2).toFixed(1)}px` }
              : undefined
            return (
              <button
                key={s.key}
                type="button"
                className={`gm-pl${rev ? ' rev' : ''}${i === selIndex ? ' sel' : ''}`}
                style={style}
                aria-pressed={i === selIndex}
                aria-label={chapter.wholeChapter ? `${s.name}, ${f.line}` : sectionLabel(s)}
                onClick={() => onSelect(s)}
              >
                <span className="gm-pvw" style={pvStyle}>
                  <Plate stage={f.stage} mendFrom={mendKey === s.key ? mendFrom : null} />
                </span>
                <span className="gm-ptx" aria-hidden="true">
                  <b>{s.name}</b>
                  <i className={`t-${f.tone}`}>{f.line}</i>
                </span>
              </button>
            )
          })}
        {board && box && (
          <div ref={pk} className={`gm-pk k-${flying ? 'air' : kind}`} style={{ width: box.w, transform: `translate(${box.x.toFixed(1)}px, ${box.y.toFixed(1)}px)` }} aria-hidden="true">
            <span className="gm-bob">
              <Kana pose={flying ? 'fly' : pose} size={Math.round(box.w)} outfit="tilesetter" simple />
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
