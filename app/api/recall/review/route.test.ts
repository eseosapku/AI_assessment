import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/db', () => ({ db: { query: vi.fn() } }))

import { db } from '@/lib/db'
import { POST } from './route'

const USER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const CARD = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
const row = { ease_factor: '2.50', interval_days: 1, repetitions: 1, due_at: '2026-12-01T00:00:00Z' }

beforeEach(() => vi.mocked(db.query).mockReset())
const post = (rating: number) =>
  POST(new NextRequest('http://localhost/api/recall/review', { method: 'POST', body: JSON.stringify({ userId: USER, cardId: CARD, rating }) }))

describe('recall review', () => {
  it('stores the rating as last_rating', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [row] } as never)
      .mockResolvedValueOnce({ rows: [{ id: CARD, last_rating: 3 }] } as never)
    const res = await post(3)
    expect(res.status).toBe(200)
    const [sql, params] = vi.mocked(db.query).mock.calls[1]
    expect(sql).toContain('last_rating')
    expect(params).toContain(3)
  })

  it('retries without last_rating when the column is missing (42703)', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [row] } as never)
      .mockRejectedValueOnce(Object.assign(new Error('column "last_rating" of relation "recall_cards" does not exist'), { code: '42703' }))
      .mockResolvedValueOnce({ rows: [{ id: CARD }] } as never)
    const res = await post(2)
    expect(res.status).toBe(200)
    // The card, the refused write, the write that worked, then the day for the streak.
    expect(vi.mocked(db.query)).toHaveBeenCalledTimes(4)
    expect(vi.mocked(db.query).mock.calls[3][0]).toContain('recall_days')
    const [sql, params] = vi.mocked(db.query).mock.calls[2]
    expect(sql).not.toContain('last_rating')
    expect(params).toHaveLength(6)
  })

  it('does not swallow other errors', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [row] } as never)
      .mockRejectedValueOnce(Object.assign(new Error('nope'), { code: '08006' }))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await post(4)).status).toBe(500)
    spy.mockRestore()
  })
})
