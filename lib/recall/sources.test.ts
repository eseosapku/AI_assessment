import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', () => ({ db: { query: vi.fn() } }))

import { db } from '@/lib/db'
import { deckSources } from './sources'
import { toCardView } from './card-view'

const USER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const DECK = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

beforeEach(() => vi.mocked(db.query).mockReset())

describe('deckSources', () => {
  it('names a mixed quiz by its subject and still finds a picture, reading text arrays', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [{ deck_id: DECK, quiz_at: '2026-10-13T09:00:00Z', topic_ids: '{999999,5}', subject: 'Biology' }] } as never)
      .mockResolvedValueOnce({ rows: [{ topic_id: 5, topic: 'Enzymes' }] } as never)
    const out = await deckSources(USER, [DECK])
    expect(out[DECK]).toEqual({ art: '/gap-art/life-enzymes.v1.svg', chapter: null, sourceQuiz: 'Biology quiz', sourceDate: '2026-10-13T09:00:00Z' })
  })

  it('is read-only, scoped to the student, and quiet without decks', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({ rows: [] } as never)
    await deckSources(USER, [DECK, DECK])
    const [sql, params] = vi.mocked(db.query).mock.calls[0]
    expect(sql).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/i)
    expect(params).toEqual([USER, [DECK]])
    vi.mocked(db.query).mockClear()
    expect(await deckSources(USER, [])).toEqual({})
    expect(db.query).not.toHaveBeenCalled()
  })
})

describe('toCardView', () => {
  const base = { id: 'c', deck_id: DECK, user_id: USER, front: 'q', back: 'a', ease_factor: 2.5, interval_days: 1, repetitions: 0, due_at: 'x', created_at: 'y' }
  it('ignores a rating outside 1 to 4 and counts a reviewed, reset card as seen once', () => {
    expect(toCardView({ ...base, last_rating: 9 }).lastRating).toBeNull()
    expect(toCardView({ ...base, last_reviewed_at: 'z' }).timesSeen).toBe(1)
    expect(toCardView(base).timesSeen).toBe(0)
  })
})
