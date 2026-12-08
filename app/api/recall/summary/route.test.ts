import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/db', () => ({ db: { query: vi.fn() } }))

import { db } from '@/lib/db'
import { GET } from './route'

const USER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const DECK = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

beforeEach(() => {
  vi.mocked(db.query).mockReset()
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-08T10:00:00Z'))
})

describe('recall summary', () => {
  it('adds the forecast and a picture on each deck', async () => {
    const at = (d: number) => new Date(Date.UTC(2026, 11, 8 + d, 9)).toISOString()
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [{ c: 1 }] } as never) // due
      .mockResolvedValueOnce({ rows: [{ c: 5 }] } as never) // total
      .mockResolvedValueOnce({ rows: [
        { due_at: at(0), interval_days: 0 }, { due_at: at(1), interval_days: 1 }, { due_at: at(6), interval_days: 6 },
        { due_at: at(10), interval_days: 10 }, { due_at: at(30), interval_days: 30 },
      ] } as never) // forecast cards
      .mockResolvedValueOnce({ rows: [{ id: DECK, title: 'Biology \u2014 missed items', subject: 'Biology', card_count: 5, due_count: 1 }] } as never)
      .mockResolvedValueOnce({ rows: [{ deck_id: DECK, quiz_at: '2026-10-12T09:00:00Z', topic_ids: [5], subject: 'Biology' }] } as never)
      .mockResolvedValueOnce({ rows: [{ topic_id: 5, topic: 'Enzymes' }] } as never)
    const json = await (await GET(new NextRequest(`http://localhost/api/recall/summary?user_id=${USER}`))).json()
    expect(json.due_today).toBe(1)
    expect(json.total_cards).toBe(5)
    expect(json.storage).toBe('database')
    expect(json.forecast.today).toBe(1)
    expect(json.forecast.days).toHaveLength(7)
    expect(json.forecast.days[1]).toEqual({ date: '2026-12-09', count: 1 })
    expect(json.forecast.days[6]).toEqual({ date: '2026-12-14', count: 1 })
    expect(json.forecast.later).toBe(1)
    expect(json.forecast.kept).toBe(1)
    expect(json.decks[0].art).toBe('/gap-art/life-enzymes.v1.svg')
    expect(json.decks[0].chapter).toBe('Enzymes')
  })

  it('gives decks null art when they have no chapter link', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [{ c: 0 }] } as never)
      .mockResolvedValueOnce({ rows: [{ c: 0 }] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [{ id: DECK, title: 'X', card_count: 0, due_count: 0 }] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
    const json = await (await GET(new NextRequest(`http://localhost/api/recall/summary?user_id=${USER}`))).json()
    expect(json.decks[0]).toMatchObject({ art: null, chapter: null, sourceQuiz: null, sourceDate: null })
    expect(json.forecast.days).toHaveLength(7)
  })

  it('buckets by the tz_offset the student sends, clamped, and ignores a bad one', async () => {
    const run = async (q: string) => {
      vi.mocked(db.query).mockReset()
      vi.mocked(db.query)
        .mockResolvedValueOnce({ rows: [{ c: 0 }] } as never)
        .mockResolvedValueOnce({ rows: [{ c: 1 }] } as never)
        .mockResolvedValueOnce({ rows: [{ due_at: '2026-12-08T22:30:00Z', interval_days: 1 }] } as never)
        .mockResolvedValueOnce({ rows: [] } as never)
      return (await (await GET(new NextRequest(`http://localhost/api/recall/summary?user_id=${USER}${q}`))).json()).forecast
    }
    expect((await run('&tz_offset=120')).days[1]).toEqual({ date: '2026-12-09', count: 1 })
    expect((await run('')).days[0]).toEqual({ date: '2026-12-08', count: 1 })
    expect((await run('&tz_offset=abc')).days[0].date).toBe('2026-12-08')
    expect((await run('&tz_offset=99999')).days[0].date).toBe('2026-12-09')
  })
})
