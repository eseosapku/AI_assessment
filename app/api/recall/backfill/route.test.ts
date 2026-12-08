import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// The route must do all its work through the transaction's query, never the pool's.
const tx = vi.fn()
const pool = vi.fn()
const timeouts: number[] = []
vi.mock('@/lib/db', () => ({
  db: {
    query: (...args: unknown[]) => pool(...args),
    withStatementTimeout: async (ms: number, fn: (q: typeof tx) => unknown) => {
      timeouts.push(ms)
      return fn(tx)
    },
  },
}))

import { POST } from './route'

const USER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const RESULT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const post = (userId: string) => POST(new NextRequest('http://localhost/api/recall/backfill', { method: 'POST', body: JSON.stringify({ userId }) }))

const missedQuiz = {
  id: RESULT,
  assessment_subject: 'Biology',
  // two questions, both answered wrongly: option 0 picked, option 1 right
  questions_data: [
    { type: 'mcq', question: 'Which gas do leaves take in?', options: ['Oxygen', 'Carbon dioxide'], correct_answer: 1 },
    { type: 'mcq', question: 'Where does photosynthesis happen?', options: ['Roots', 'Chloroplasts'], correct_answer: 1 },
  ],
  answers: { 0: 0, 1: 0 },
}

beforeEach(() => {
  tx.mockReset()
  pool.mockReset()
  timeouts.length = 0
})

describe('recall backfill', () => {
  it('takes the student’s lock first, inside the transaction, then reads and inserts there too', async () => {
    tx.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM results r')) return { rows: [missedQuiz] }
      if (sql.includes('INSERT INTO recall_decks')) return { rows: [{ id: 'deck-1' }] }
      return { rows: [] }
    })
    const res = await post(USER)
    expect(res.status).toBe(200)
    expect(timeouts).toEqual([30_000])
    expect(pool).not.toHaveBeenCalled()
    const calls = tx.mock.calls.map(([sql, values]) => [String(sql), values])
    expect(calls[0][0]).toContain('pg_advisory_xact_lock')
    expect(calls[0][0]).toContain("hashtext('recall-backfill:' || $1)")
    expect(calls[0][1]).toEqual([USER])
    expect(calls[1][0]).toContain('FROM results r')
    const json = await res.json()
    expect(json.decksAdded).toBe(1)
    expect(json.cardsAdded).toBe(2)
    expect(calls.filter(([sql]) => sql.includes('INSERT INTO recall_cards'))).toHaveLength(json.cardsAdded)
  })

  it('adds nothing when every quiz is carded already', async () => {
    tx.mockResolvedValue({ rows: [] })
    const json = await (await post(USER)).json()
    expect(json).toEqual({ decksAdded: 0, cardsAdded: 0 })
    expect(String(tx.mock.calls[0][0])).toContain('pg_advisory_xact_lock')
  })

  it('fails as a whole (the transaction rolls back) and says so', async () => {
    tx.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM results r')) return { rows: [missedQuiz] }
      if (sql.includes('INSERT INTO recall_decks')) return { rows: [{ id: 'deck-1' }] }
      if (sql.includes('INSERT INTO recall_cards')) throw new Error('connection lost')
      return { rows: [] }
    })
    const res = await post(USER)
    expect(res.status).toBe(500)
  })

  it('still answers 503 with fallback when the Recall tables are missing', async () => {
    tx.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM results r')) throw new Error('relation "recall_decks" does not exist')
      return { rows: [] }
    })
    const res = await post(USER)
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ fallback: true })
  })

  it('refuses a bad user id without touching the database', async () => {
    const res = await post('nope')
    expect(res.status).toBe(400)
    expect(tx).not.toHaveBeenCalled()
  })
})
