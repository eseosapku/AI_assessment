import { describe, it, expect } from 'vitest'
import { MAX_PIECES, cutsFor, piecesFor, pointsAttr, stageOf } from './tile-geometry'
import { glyphFor } from './glyph-match'

describe('cutsFor', () => {
  it('cuts one piece per mark', () => {
    for (const n of [1, 2, 3, 5, 8, 12]) expect(cutsFor(n).polys).toHaveLength(n)
  })

  it('always cuts the same way', () => {
    expect(pointsAttr(cutsFor(4).polys[2])).toBe(pointsAttr(cutsFor(4).polys[2]))
  })

  it('keeps every piece within the tile, with a little overhang', () => {
    for (const p of cutsFor(7).polys) {
      for (const [x, y] of p) {
        expect(x).toBeGreaterThanOrEqual(-5)
        expect(x).toBeLessThanOrEqual(105)
        expect(y).toBeGreaterThanOrEqual(-5)
        expect(y).toBeLessThanOrEqual(105)
      }
    }
  })
})

describe('piecesFor', () => {
  it('draws a piece per mark up to the limit', () => {
    expect(piecesFor([true, false, true])).toEqual([true, false, true])
  })

  it('scales a big topic down without hiding a lost or an earned mark', () => {
    const fifteen = Array.from({ length: 15 }, (_, i) => i < 14)
    const drawn = piecesFor(fifteen)
    expect(drawn).toHaveLength(MAX_PIECES)
    expect(drawn.filter(Boolean)).toHaveLength(MAX_PIECES - 1)
    const one = Array.from({ length: 30 }, (_, i) => i === 0)
    expect(piecesFor(one).filter(Boolean)).toHaveLength(1)
  })

  it('draws an empty slot for a topic with no marks', () => {
    expect(piecesFor([])).toEqual([false])
  })
})

describe('stageOf', () => {
  it('follows the Gap Map’s five glazes', () => {
    expect([100, 80, 79, 65, 64, 50, 49, 25, 24, 0].map(stageOf)).toEqual(['whole', 'whole', 'lime', 'lime', 'yellow', 'yellow', 'orange', 'orange', 'red', 'red'])
  })
})

describe('glyphFor', () => {
  it('matches the topics on a real paper', () => {
    expect(glyphFor('Cells')).toBe('cells')
    expect(glyphFor('Cell structure and function')).toBe('cells')
    expect(glyphFor('States of matter')).toBe('matter')
    expect(glyphFor('Electricity')).toBe('electricity')
    expect(glyphFor('Forces and motion')).toBe('forces')
    expect(glyphFor('Reactivity')).toBe('reactivity')
    expect(glyphFor('Enzymes')).toBe('enzymes')
    expect(glyphFor('Scientific enquiry')).toBe('enquiry')
    expect(glyphFor('Photosynthesis')).toBe('photosynthesis')
    expect(glyphFor('Simultaneous equations')).toBe('algebra')
    expect(glyphFor('Graphs and charts')).toBe('data')
    expect(glyphFor('Earth and space')).toBe('space')
    expect(glyphFor('Reading comprehension')).toBe('reading')
  })

  it('does not mistake one topic for another on a shared word', () => {
    expect(glyphFor('General')).toBe('squares')
    expect(glyphFor('Rates of reaction')).toBe('enquiry')
    expect(glyphFor('Spreading of disease')).toBe('body')
  })

  it('falls back to the four squares', () => {
    expect(glyphFor('')).toBe('squares')
    expect(glyphFor('Miscellaneous')).toBe('squares')
  })
})
