/**
 * The demo's plate pictures (.superpowers/demo/pages/gapmap.html): one glazed square
 * plate drawn in five stages from smashed to whole, plus the pieces a repair moves.
 * Every picture shares one canvas, CV, with the plate's top centre at its origin.
 */
import b_none from './wood/plate/plate-none.webp'
import b_s0 from './wood/plate/plate-s0.webp'
import b_s1 from './wood/plate/plate-s1.webp'
import b_s2 from './wood/plate/plate-s2.webp'
import b_s3 from './wood/plate/plate-s3.webp'
import b_s4 from './wood/plate/plate-s4.webp'
import flash from './wood/plate/plate-flash.webp'
import bedLight from './wood/plate/bed-light.webp'
import bedDark from './wood/plate/bed-dark.webp'
import m_s0_base from './wood/plate/move-s0-base.webp'
import m_s0_p0 from './wood/plate/move-s0-p0.webp'
import m_s0_p1 from './wood/plate/move-s0-p1.webp'
import m_s0_p2 from './wood/plate/move-s0-p2.webp'
import m_s0_p3 from './wood/plate/move-s0-p3.webp'
import m_s0_p4 from './wood/plate/move-s0-p4.webp'
import m_s0_p5 from './wood/plate/move-s0-p5.webp'
import m_s0_p6 from './wood/plate/move-s0-p6.webp'
import m_s0_p7 from './wood/plate/move-s0-p7.webp'
import m_s0_p8 from './wood/plate/move-s0-p8.webp'
import m_s0_p9 from './wood/plate/move-s0-p9.webp'
import m_s0_p10 from './wood/plate/move-s0-p10.webp'
import m_s0_p11 from './wood/plate/move-s0-p11.webp'
import m_s1_base from './wood/plate/move-s1-base.webp'
import m_s1_p0 from './wood/plate/move-s1-p0.webp'
import m_s1_p1 from './wood/plate/move-s1-p1.webp'
import m_s1_p2 from './wood/plate/move-s1-p2.webp'
import m_s1_p3 from './wood/plate/move-s1-p3.webp'
import m_s1_p4 from './wood/plate/move-s1-p4.webp'
import m_s1_p5 from './wood/plate/move-s1-p5.webp'
import m_s2_base from './wood/plate/move-s2-base.webp'
import m_s2_p0 from './wood/plate/move-s2-p0.webp'
import m_s2_p1 from './wood/plate/move-s2-p1.webp'
import m_s2_p2 from './wood/plate/move-s2-p2.webp'
import m_s2_p3 from './wood/plate/move-s2-p3.webp'

import type { Stage } from './model'

export type { Stage }
export interface Part { src: string; x: number; y: number; w: number; h: number; k: 'chunk' | 'rub' | 'sq'; ox: number; oy: number; dx: number; dy: number; rot: number }

export const CV = {"x": -124, "y": -72, "w": 248, "h": 172}
/** The plate's width in the units the board lays plates out in. */
export const PU = 208
export const FLASH_AT = [{"x": 0, "y": -17.39}, {"x": 32.56, "y": 0}, {"x": -32.56, "y": 0}, {"x": 0, "y": 17.39}]

export const BODY: Record<Stage, string> = { none: b_none.src, s0: b_s0.src, s1: b_s1.src, s2: b_s2.src, s3: b_s3.src, s4: b_s4.src }
export const FLASH = flash.src
export const BED = { light: bedLight.src, dark: bedDark.src }

/** A repair, one stage at a time: what stays (base) and what moves (parts) on the way to `to`. */
export const MOVES: Partial<Record<Stage, { to: Stage; base: string; parts: Part[] }>> = {
  s0: { to: 's1', base: m_s0_base.src, parts: [
    { src: m_s0_p0.src, x: -17, y: -36, w: 64, h: 58, k: "chunk", ox: 47.375, oy: 41.879, dx: -5.28, dy: -4.3, rot: 6 },
    { src: m_s0_p1.src, x: -51, y: -42, w: 73, h: 37, k: "chunk", ox: 56.0, oy: 28.135, dx: 3.52, dy: 1.1, rot: -13 },
    { src: m_s0_p2.src, x: 9, y: 11, w: 75, h: 38, k: "chunk", ox: 48.107, oy: 39.632, dx: -9.15, dy: -15.87, rot: 15.5 },
    { src: m_s0_p3.src, x: 48, y: -21, w: 61, h: 55, k: "chunk", ox: 59.328, oy: 51.491, dx: -23.85, dy: -7.54, rot: -14.5 },
    { src: m_s0_p4.src, x: -79, y: 12, w: 70, h: 44, k: "chunk", ox: 54.314, oy: 40.432, dx: 8.06, dy: -13.37, rot: -16 },
    { src: m_s0_p5.src, x: -108, y: -23, w: 64, h: 59, k: "chunk", ox: 41.188, oy: 54.186, dx: 22.34, dy: -5.4, rot: 12 },
    { src: m_s0_p6.src, x: 0, y: 39, w: 68, h: 37, k: "chunk", ox: 52.721, oy: 31.757, dx: -9.68, dy: -9.05, rot: 11 },
    { src: m_s0_p7.src, x: -50, y: 32, w: 61, h: 56, k: "chunk", ox: 55.213, oy: 56.018, dx: -4.4, dy: -1.41, rot: -5 },
    { src: m_s0_p8.src, x: -46, y: -45, w: 33, h: 28, k: "rub", ox: 46.543, oy: 54.961, dx: 19, dy: 24.36, rot: 0 },
    { src: m_s0_p9.src, x: 57, y: -2, w: 64, h: 53, k: "rub", ox: 44.472, oy: 54.077, dx: -52.99, dy: -10.53, rot: 0 },
    { src: m_s0_p10.src, x: -23, y: 34, w: 88, h: 40, k: "rub", ox: 57.208, oy: 55.093, dx: -16.95, dy: -28.74, rot: 0 },
    { src: m_s0_p11.src, x: -104, y: 12, w: 85, h: 58, k: "rub", ox: 44.911, oy: 56.91, dx: 40.81, dy: -21.9, rot: 0 }
  ] },
  s1: { to: 's2', base: m_s1_base.src, parts: [
    { src: m_s1_p0.src, x: 1, y: -26, w: 86, h: 72, k: "chunk", ox: 56.488, oy: 40.292, dx: -6.6, dy: -3.18, rot: -3.5 },
    { src: m_s1_p1.src, x: -86, y: -22, w: 82, h: 74, k: "chunk", ox: 46.341, oy: 40.595, dx: 5.61, dy: -1.95, rot: 4.8 },
    { src: m_s1_p2.src, x: -6, y: 28, w: 66, h: 42, k: "chunk", ox: 48.742, oy: 32.619, dx: -8.95, dy: -17.02, rot: 17.8 },
    { src: m_s1_p3.src, x: -55, y: 31, w: 61, h: 55, k: "chunk", ox: 56.197, oy: 56.291, dx: 14.62, dy: -29.94, rot: -16.2 },
    { src: m_s1_p4.src, x: 61, y: 23, w: 25, h: 40, k: "rub", ox: 56.951, oy: 46.882, dx: -46.65, dy: -19.89, rot: 0 },
    { src: m_s1_p5.src, x: -101, y: 17, w: 144, h: 64, k: "rub", ox: 54.341, oy: 58.263, dx: 14.1, dy: -27.66, rot: 0 }
  ] },
  s2: { to: 's3', base: m_s2_base.src, parts: [
    { src: m_s2_p0.src, x: -81, y: -23, w: 133, h: 89, k: "chunk", ox: 45.677, oy: 43.348, dx: 0.79, dy: -4.63, rot: -0.8 },
    { src: m_s2_p1.src, x: -55, y: -14, w: 123, h: 15, k: "rub", ox: 46.107, oy: 53.933, dx: -1.06, dy: 9.66, rot: 0 },
    { src: m_s2_p2.src, x: -39, y: 25, w: 112, h: 33, k: "rub", ox: 64.887, oy: 54.639, dx: -20.88, dy: -20.68, rot: 0 },
    { src: m_s2_p3.src, x: -30, y: 0, w: 60, h: 35, k: "sq", ox: 50, oy: 50, dx: 0, dy: 0, rot: 0 }
  ] },
}
