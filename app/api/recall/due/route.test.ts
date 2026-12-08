import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/db', () => ({ db: { query: vi.fn() } }))

import { db } from '@/lib/db'
import { GET } from './route'

const USER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const DECK = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const DECK2 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'

const card = (over: Record<string, unknown> = {}) => ({
  id: 'c1', deck_id: DECK, user_id: USER, front: 'Q', back: 'A', ease_factor: '2.50',
  interval_days: 1, repetitions: 0, due_at: '2026-12-01T00:00:00Z', last_reviewed_at: null, created_at: '2026-11-01T00:00:00Z',
  last_rating: null, ...over,
})

beforeEach(() => vi.mocked(db.query).mockReset())
const get = () => GET(new NextRequest(`http://localhost/api/recall/due?user_id=${USER}`))

describe('recall due', () => {
  it('returns card views with the chapter picture, quiz and date', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [card({ repetitions: 2, last_rating: 3, last_reviewed_at: '2026-11-30T00:00:00Z' })] } as never)
      .mockResolvedValueOnce({ rows: [{ deck_id: DECK, quiz_at: new Date('2026-10-12T09:00:00Z'), topic_ids: [5], subject: 'Biology' }] } as never)
      .mockResolvedValueOnce({ rows: [{ topic_id: 5, topic: 'Enzymes' }] } as never)
    const json = await (await get()).json()
    expect(json.data).toHaveLength(1)
    expect(json.data[0]).toMatchObject({
      art: '/gap-art/life-enzymes.v1.svg',
      chapter: 'Enzymes',
      sourceQuiz: 'Enzymes quiz',
      sourceDate: '2026-10-12T09:00:00.000Z',
      lastRating: 3,
      timesSeen: 2,
    })
    expect(json.cards).toEqual(json.data)
    expect(json.storage).toBe('database')
  })

  it('leaves the source fields null when the deck has no chapter link, and counts a reset card as seen once', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [card({ deck_id: DECK2, last_reviewed_at: '2026-11-30T00:00:00Z', last_rating: 1 })] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
    const [c] = (await (await get()).json()).data
    expect(c).toMatchObject({ art: null, chapter: null, sourceQuiz: null, sourceDate: null, lastRating: 1, timesSeen: 1 })
  })

  it('still loads cards when the last_rating column is missing', async () => {
    const { last_rating: _omit, ...legacy } = card()
    vi.mocked(db.query)
      .mockRejectedValueOnce(Object.assign(new Error('column "last_rating" does not exist'), { code: '42703' }))
      .mockResolvedValueOnce({ rows: [legacy] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
    const res = await get()
    expect(res.status).toBe(200)
    const [c] = (await res.json()).data
    expect(c.lastRating).toBeNull()
    expect(vi.mocked(db.query).mock.calls[1][0]).not.toContain('last_rating')
  })

  it('still answers when finding sources fails', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [card()] } as never)
      .mockRejectedValueOnce(new Error('boom'))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const json = await (await get()).json()
    expect(json.data[0].art).toBeNull()
    spy.mockRestore()
  })
})
