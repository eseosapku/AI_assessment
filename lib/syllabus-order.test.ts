import { describe, it, expect } from 'vitest'
import { compareSyllabusNames, sortBySyllabusOrder } from './syllabus-order'

describe('syllabus order', () => {
  it('keeps unnumbered names in their input (book) order', () => {
    const rows = [{ name: 'Cells' }, { name: 'Biological molecules' }, { name: 'Enzymes' }]
    expect(sortBySyllabusOrder(rows).map(r => r.name)).toEqual(['Cells', 'Biological molecules', 'Enzymes'])
  })

  it('sorts numbered names numerically', () => {
    const rows = [{ name: 'Chapter 10: X' }, { name: 'Chapter 2: Y' }, { name: 'Unit 1: Z' }]
    expect(sortBySyllabusOrder(rows).map(r => r.name)).toEqual(['Unit 1: Z', 'Chapter 2: Y', 'Chapter 10: X'])
  })

  it('puts numbered names before unnumbered ones', () => {
    const rows = [{ name: 'Cells' }, { name: 'Chapter 3: A' }, { name: 'Enzymes' }, { name: 'Unit 1: B' }]
    expect(sortBySyllabusOrder(rows).map(r => r.name)).toEqual(['Unit 1: B', 'Chapter 3: A', 'Cells', 'Enzymes'])
  })

  it('returns 0 when neither name is numbered', () => {
    expect(compareSyllabusNames('Zebra', 'Apple')).toBe(0)
  })
})
