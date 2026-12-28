'use client'
import { useId } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import type { ActivitySpec, ActivityState, ModelSpec, VaryPayload } from '@/lib/studylab/activities/types'
import { barReadings, extraReadouts, goalOf, modelValue, sceneUrl, unitAfter } from '@/lib/studylab/activities/patterns/vary'
import { assetHint } from '@/lib/studylab/activities/assetCatalog'
import { evaluateExpr } from '@/lib/studylab/activities/expr'
import { ActivityFrame } from './ActivityFrame'
import { useActivityState } from './useActivityState'

const VB_W = 300
const VB_H = 150

const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n)

/** How a reading moves to its new value as the slider goes: over a quarter second, or at once under reduced motion. */
function useRedraw() {
  const reduced = useReducedMotion() ?? false
  return reduced ? { duration: 0 } : { duration: 0.25, ease: 'easeOut' as const }
}

/** A reading as it is said: whole numbers whole, the rest to one place. */
const said = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))

/**
 * Bars: height is expr/max, clamped so a runaway expression stays in the
 * chart, and each one says what it reads, in its unit.
 */
function BarsModel({ payload, value, model }: { payload: VaryPayload; value: number; model: Extract<ModelSpec, { kind: 'bars' }> }) {
  const bars = model.bars
  const slot = VB_W / Math.max(bars.length, 1)
  const barW = Math.min(slot * 0.5, 56)
  const readings = new Map(barReadings(payload, value).map((r) => [r.label, r]))
  const redraw = useRedraw()
  return (
    <g>
      {bars.map((b, i) => {
        const raw = modelValue(payload, b.expr, value)
        // A broken/unsafe expression must be skipped, not drawn as a zero bar —
        // a flat empty bar is indistinguishable from a genuine zero reading and
        // reads as data when it is actually absence of data.
        if (raw === null || !(b.max > 0)) return null
        const frac = clamp01(raw / b.max)
        const h = frac * (VB_H - 26)
        const x = slot * i + (slot - barW) / 2
        return (
          <g key={b.label + i}>
            <motion.rect x={x} width={barW} rx={4} className="fill-[color:var(--ss-accent)]" initial={false} animate={{ y: VB_H - 20 - h, height: h }} transition={redraw} />
            <rect x={x} y={10} width={barW} height={VB_H - 30} rx={4} className="fill-[color:var(--ss-ink)]" fillOpacity={0.05} />
            <text x={x + barW / 2} y={VB_H - 6} textAnchor="middle" className="fill-[color:var(--ss-slate)] text-[12px]">
              {b.label}
            </text>
            {readings.has(b.label) && (
              <motion.text x={x + barW / 2} textAnchor="middle" className="fill-[color:var(--ss-ink)] text-[12px] font-bold" initial={false} animate={{ y: Math.max(9, VB_H - 24 - h) }} transition={redraw}>
                {said(readings.get(b.label)!.value)}{unitAfter(readings.get(b.label)!.value, readings.get(b.label)!.unit)}
              </motion.text>
            )}
          </g>
        )
      })}
    </g>
  )
}

/** Tank: the object floats or sinks as its density crosses the fluid's. */
function TankModel({ payload, value, model }: { payload: VaryPayload; value: number; model: Extract<ModelSpec, { kind: 'tank' }> }) {
  const fluidDensity = modelValue(payload, model.fluidExpr, value)
  const objectDensity = modelValue(payload, model.objectExpr, value)
  // Neutral mid-position if either expression is unusable or the fluid has no
  // (or negative) density — dividing by zero must degrade, never render NaN.
  const ratio =
    fluidDensity !== null && fluidDensity > 0 && objectDensity !== null
      ? clamp01(objectDensity / fluidDensity)
      : 0.5
  const tankTop = 18
  const tankH = VB_H - 34
  const waterTop = tankTop + tankH * 0.18
  const waterH = tankH - tankH * 0.18
  const objSize = 34
  // ratio 0 => floats at the surface, 1 => rests on the bottom.
  const objY = waterTop - objSize / 2 + ratio * (waterH - objSize / 2)
  const redraw = useRedraw()
  return (
    <g>
      <rect x={70} y={waterTop} width={VB_W - 140} height={waterH} rx={3} className="fill-[color:var(--ss-accent)]" fillOpacity={0.22} />
      <rect
        x={70} y={tankTop} width={VB_W - 140} height={tankH} rx={4}
        className="fill-none stroke-[color:var(--ss-ink)]" strokeWidth={2} strokeOpacity={0.3}
      />
      <motion.rect
        initial={false} animate={{ y: objY }} transition={redraw}
        x={VB_W / 2 - objSize / 2} width={objSize} height={objSize} rx={5}
        className="fill-[color:var(--ss-warn)] stroke-[color:var(--ss-ink)]" strokeWidth={1.5} strokeOpacity={0.4}
      />
    </g>
  )
}

/** Room on the left of a plot for the numbers on its scale. */
const PLOT_LEFT = 30

/** A scale number as a student writes it: a real minus sign, no float tails. */
const scaleNumber = (n: number) => String(Number(n.toPrecision(4))).replace('-', '\u2212')

/**
 * Plot: sampled polyline; unusable samples are skipped, not zeroed.
 *
 * The scale is numbered and zero has its own line when it is inside the range:
 * the bottom edge used to be the only line drawn, so on a graph from -20 to 20
 * it read as zero. A curve that goes past the range leaves the plot: held at its
 * edge, a steep parabola had flat arms. Where the slider moves along the graph, a dot marks where it is.
 */
function PlotModel({ payload, value, model }: { payload: VaryPayload; value: number; model: Extract<ModelSpec, { kind: 'plot' }> }) {
  const [x0, x1] = model.xRange
  const [y0, y1] = model.yRange
  const span = x1 - x0
  const ySpan = y1 - y0
  const toX = (xv: number) => PLOT_LEFT + ((xv - x0) / span) * (VB_W - PLOT_LEFT - 8)
  const toY = (yv: number) => VB_H - 14 - ((yv - y0) / ySpan) * (VB_H - 28)
  // Far outside, a value is brought to just beyond the plot, where it cannot be seen.
  const near = (yv: number) => Math.min(y1 + 4 * ySpan, Math.max(y0 - 4 * ySpan, yv))
  const clip = `plot${useId().replace(/\W/g, '')}`
  const pts: string[] = []
  if (span > 0 && ySpan > 0) {
    const N = 48
    for (let i = 0; i <= N; i++) {
      const xv = x0 + (span * i) / N
      const yv = evaluateAt(payload, model.fn, xv, value)
      if (yv === null) continue
      pts.push(`${toX(xv).toFixed(1)},${toY(near(yv)).toFixed(1)}`)
    }
  }
  // A curve that itself changes with the slider has no one point the slider is at.
  const id = payload.variable.id
  const along = id === 'x' || !new RegExp(`(^|[^A-Za-z0-9_])${id.replace(/[^\w]/g, '\\$&')}($|[^A-Za-z0-9_])`).test(model.fn)
  const here = pts.length > 1 && along && value >= x0 && value <= x1 ? evaluateAt(payload, model.fn, value, value) : null
  const marks = span > 0 && ySpan > 0 ? [...new Set([y0, ...(y0 < 0 && y1 > 0 ? [0] : []), y1])] : []
  const redraw = useRedraw()
  return (
    <g>
      <line x1={PLOT_LEFT} y1={14} x2={PLOT_LEFT} y2={VB_H - 14} className="stroke-[color:var(--ss-ink)]" strokeWidth={1} strokeOpacity={0.3} />
      {marks.map((m) => (
        <g key={m}>
          {(m === 0 || m === y0) && (
            <line x1={PLOT_LEFT} y1={toY(m)} x2={VB_W} y2={toY(m)} className="stroke-[color:var(--ss-ink)]" strokeWidth={m === 0 ? 1.5 : 1} strokeOpacity={m === 0 ? 0.55 : 0.15} />
          )}
          <text x={PLOT_LEFT - 5} y={toY(m) + 3.5} textAnchor="end" fontSize={10} fontWeight={700} className="fill-[color:var(--ss-slate)]">{scaleNumber(m)}</text>
        </g>
      ))}
      <clipPath id={clip}><rect x={PLOT_LEFT} y={12} width={VB_W - PLOT_LEFT} height={VB_H - 24} /></clipPath>
      {pts.length > 1 && (
        <motion.polyline clipPath={`url(#${clip})`} initial={false} animate={{ points: pts.join(' ') }} transition={redraw} className="fill-none stroke-[color:var(--ss-accent)]" strokeWidth={2.5} strokeLinejoin="round" />
      )}
      {here !== null && here >= y0 && here <= y1 && (
        <circle cx={toX(value)} cy={toY(here)} r={5} className="fill-[color:var(--ss-accent)] stroke-[color:var(--ss-surface,#fff)]" strokeWidth={2} />
      )}
    </g>
  )
}

/**
 * Sample the plotted function. The axis variable is `x`; the slider variable is
 * also in scope so a curve can respond to the slider (e.g. a changing gradient).
 * The two can collide: a model-authored payload commonly names the slider
 * variable `x` too, since that's the most natural id for a maths activity. If
 * the slider entry were spread in after `x`, it would clobber the sampling
 * axis with the constant slider value and every one of the 48 samples would
 * evaluate to the same point — a flat line with no error. The axis always
 * wins: apply it last, and skip the slider entry entirely when the ids match
 * (it would just be overwritten anyway).
 */
function evaluateAt(payload: VaryPayload, fn: string, x: number, value: number): number | null {
  const vars = payload.variable.id === 'x' ? { x } : { [payload.variable.id]: value, x }
  return evaluateExpr(fn, vars)
}

export function VaryActivity({ id, spec, onOutcome, initialState }: {
  id: string; spec: ActivitySpec; onOutcome: (o: unknown) => void; initialState?: ActivityState
}) {
  const payload = spec.payload as VaryPayload
  const a = useActivityState(id, spec, initialState)
  const value = typeof (a.work as { value?: number }).value === 'number'
    ? (a.work as { value: number }).value
    : payload.variable.min

  const readouts = extraReadouts(payload, value)
  const v = payload.variable
  const scene = sceneUrl(payload)
  const goal = goalOf(payload)

  return (
    <ActivityFrame
      prompt={spec.prompt} solved={a.solved} reveal={spec.reveal} revealed={a.revealed}
      hint={a.hint} hintAvailable={a.hintAvailable} onHint={a.showHint}
      onCheck={() => { const o = a.check(); if (o) onOutcome(o) }}
    >
      <div className="flex flex-col gap-3">
        {goal && <p className="text-[13px] font-bold text-ss-subject-ink">Aim for: {goal.label} = {goal.value}</p>}
        {scene && (
          // The thing the slider changes, so the card is about a river and not a slider.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={scene} alt={assetHint(payload.scene ?? '') ?? ''} className="mx-auto max-h-40 w-full rounded-xl object-contain" />
        )}
        <svg viewBox={`0 0 ${VB_W} ${VB_H}`} className="w-full" style={{ height: 'auto' }} role="img" aria-label={v.label}>
          {payload.model.kind === 'bars' && <BarsModel payload={payload} value={value} model={payload.model} />}
          {payload.model.kind === 'tank' && <TankModel payload={payload} value={value} model={payload.model} />}
          {payload.model.kind === 'plot' && <PlotModel payload={payload} value={value} model={payload.model} />}
        </svg>

        <div>
          <div className="mb-1 flex items-baseline justify-between">
            <label htmlFor={`vary-${id}`} className="text-[12px] font-bold uppercase tracking-widest text-ss-slate">
              {v.label}
            </label>
            <span className="text-[13px] font-extrabold text-ss-ink">
              {value}{unitAfter(value, v.unit)}
            </span>
          </div>
          <input
            id={`vary-${id}`}
            type="range"
            className="nodrag w-full accent-[color:var(--ss-accent)]"
            min={v.min}
            max={v.max}
            step={v.step && v.step > 0 ? v.step : 1}
            value={value}
            onChange={(e) => a.setWork({ value: Number(e.target.value) })}
          />
        </div>

        {readouts.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {readouts.map((r) => (
              <span key={r.label} className="rounded-lg border border-ss-line px-2.5 py-1.5 text-[12px] font-semibold text-ss-ink">
                {r.label}: <span className="text-ss-accent">{Number.isInteger(r.value) ? r.value : r.value.toFixed(2)}</span>
                {unitAfter(r.value, r.unit)}
              </span>
            ))}
          </div>
        )}
      </div>
    </ActivityFrame>
  )
}
