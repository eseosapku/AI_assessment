import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchDueCards, fetchRecallSummary, isLocalFallback, submitReview } from './client'
import type { RecallCard } from './types'

const USER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'

afterEach(() => {
  vi.unstubAllGlobals()
})

const respond = (status: number, body: string) => vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status, headers: { 'Content-Type': 'application/json' } })))

describe('isLocalFallback', () => {
  it('is only the route’s own 503 with fallback: true', () => {
    expect(isLocalFallback(503, { fallback: true })).toBe(true)
    expect(isLocalFallback(503, { fallback: 'yes' })).toBe(false)
    expect(isLocalFallback(503, null)).toBe(false)
    expect(isLocalFallback(503, 'Service Unavailable')).toBe(false)
    expect(isLocalFallback(500, { fallback: true })).toBe(false)
    expect(isLocalFallback(500, { error: 'Failed to load recall summary' })).toBe(false)
  })
})

describe('fetchRecallSummary', () => {
  it('returns the server’s summary', async () => {
    respond(200, JSON.stringify({ due_today: 3, total_cards: 9, decks: [], forecast: { today: 3, days: [], later: 0, kept: 0 }, storage: 'database' }))
    expect(await fetchRecallSummary(USER)).toMatchObject({ due_today: 3, storage: 'database' })
  })

  it('uses the local store when the server says the tables are missing', async () => {
    respond(503, JSON.stringify({ fallback: true, error: 'Recall tables not migrated' }))
    expect(await fetchRecallSummary(USER)).toMatchObject({ storage: 'local', total_cards: 0 })
  })

  it('uses the local store when the server cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    expect(await fetchRecallSummary(USER)).toMatchObject({ storage: 'local' })
  })

  it('throws on a server error instead of showing an empty Recall', async () => {
    respond(500, JSON.stringify({ error: 'Failed to load recall summary' }))
    await expect(fetchRecallSummary(USER)).rejects.toThrow('500')
    respond(503, '<html>Service Unavailable</html>')
    await expect(fetchRecallSummary(USER)).rejects.toThrow('503')
  })

  it('throws when an OK answer is not JSON', async () => {
    respond(200, '<html>oops</html>')
    await expect(fetchRecallSummary(USER)).rejects.toThrow()
  })
})

const CARD: RecallCard = {
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', deck_id: 'd', user_id: USER, front: 'Q', back: 'A',
  ease_factor: 2.5, interval_days: 0, repetitions: 0, due_at: '2026-12-08T10:00:00Z', created_at: '2026-12-01T10:00:00Z',
}

describe('submitReview', () => {
  it('says server when the server saved it', async () => {
    respond(200, JSON.stringify({ card: { id: CARD.id } }))
    expect(await submitReview(USER, CARD, 3)).toBe('server')
  })

  it('says local only for local mode (the 503 fallback) or no connection at all', async () => {
    respond(503, JSON.stringify({ fallback: true }))
    expect(await submitReview(USER, CARD, 3)).toBe('local')
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    expect(await submitReview(USER, CARD, 3)).toBe('local')
  })

  it('says failed for a server error, and never pretends it was kept on the device', async () => {
    respond(500, JSON.stringify({ error: 'Failed to save review' }))
    expect(await submitReview(USER, CARD, 3)).toBe('failed')
    respond(404, JSON.stringify({ error: 'Card not found' }))
    expect(await submitReview(USER, CARD, 2)).toBe('failed')
    respond(503, '<html>Service Unavailable</html>')
    expect(await submitReview(USER, CARD, 1)).toBe('failed')
  })
})

describe('fetchDueCards', () => {
  it('returns the server cards', async () => {
    respond(200, JSON.stringify({ data: [{ id: 'x' }], storage: 'database' }))
    expect(await fetchDueCards(USER)).toEqual([{ id: 'x' }])
  })

  it('uses the local store for the 503 fallback or no connection', async () => {
    respond(503, JSON.stringify({ fallback: true }))
    expect(await fetchDueCards(USER)).toEqual([])
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    expect(await fetchDueCards(USER)).toEqual([])
  })

  it('throws on a server error instead of saying nothing is due', async () => {
    respond(500, JSON.stringify({ error: 'Failed to load due cards' }))
    await expect(fetchDueCards(USER)).rejects.toThrow('500')
    respond(200, '<html>oops</html>')
    await expect(fetchDueCards(USER)).rejects.toThrow()
  })
})
