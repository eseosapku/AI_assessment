import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchRecallSummary, isLocalFallback } from './client'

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
