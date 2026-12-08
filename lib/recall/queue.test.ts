import { describe, it, expect } from 'vitest'
import { nextQueue } from './queue'

describe('nextQueue', () => {
  it('puts a forgotten card at the end', () => {
    expect(nextQueue(['a', 'b'], 'a', 1)).toEqual(['b', 'a'])
  })
  it('removes a card for any other rating', () => {
    expect(nextQueue(['a', 'b'], 'a', 2)).toEqual(['b'])
    expect(nextQueue(['a', 'b'], 'b', 4)).toEqual(['a'])
  })
  it('leaves the queue alone for an unknown card and does not mutate', () => {
    const q = ['a', 'b']
    expect(nextQueue(q, 'z', 1)).toEqual(['a', 'b'])
    nextQueue(q, 'a', 1)
    expect(q).toEqual(['a', 'b'])
  })
})
