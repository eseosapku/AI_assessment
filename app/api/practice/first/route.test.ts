import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => ({ query: vi.fn(), used: 0, had: null as string | null }))
vi.mock('@/lib/db', () => ({ db: { query: h.query } }))
import { POST } from './route'

const USER = '0a0a0a0a-1111-4222-8333-444444444444'
const ask = (topic: unknown, user = USER) => POST(new NextRequest('http://localhost/api/practice/first', { method: 'POST', body: JSON.stringify({ user_id: user, topic_id: topic }) }))
const sent = (re: RegExp) => h.query.mock.calls.filter(([sql]) => re.test(sql))

beforeEach(() => {
  h.used = 0
  h.had = null
  h.query.mockReset().mockImplementation(async (sql: string) => {
    if (/^\s*SELECT id FROM assessments/.test(sql)) return { rows: h.had ? [{ id: h.had }] : [] }
    if (/FROM users u/.test(sql)) return { rows: [{ id: USER, role: 'student', subscription_status: 'free', free_assessments_used: h.used, lessons_started: 0 }] }
    if (/INSERT INTO assessments/.test(sql)) return { rows: [{ id: 'new-quiz' }] }
    return { rows: [], rowCount: 1 }
  })
})

describe('POST /api/practice/first', () => {
  it('saves the ready quiz as the student’s own and counts it once', async () => {
    const res = await ask(38)
    const json = await res.json()
    expect(res.status).toBe(200)
    expect(json).toMatchObject({ assessment_id: 'new-quiz', textbook_id: 5, topic_ids: [38], subject: 'Biology' })
    expect(json.questions).toHaveLength(10)
    const [, values] = sent(/INSERT INTO assessments/)[0]
    expect(JSON.parse(values[4])[0].ready).toBe('biology-s2')
    expect(sent(/free_assessments_used = LEAST/)).toHaveLength(1)
  })
  it('gives the same quiz back without counting it again, even when none are left', async () => {
    h.had = 'old-quiz'
    h.used = 2
    expect((await (await ask(38)).json()).assessment_id).toBe('old-quiz')
    expect(sent(/INSERT|UPDATE/)).toHaveLength(0)
  })
  it('stops at the free limit', async () => {
    h.used = 2
    const res = await ask(38)
    expect(res.status).toBe(402)
    expect((await res.json()).code).toBe('PAYMENT_REQUIRED')
    expect(sent(/INSERT/)).toHaveLength(0)
  })
  it('refuses a chapter without one, and a bad id', async () => {
    expect((await ask(999999)).status).toBe(404)
    expect((await ask(38, 'me')).status).toBe(400)
  })
})
