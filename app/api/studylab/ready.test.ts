import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => ({ query: vi.fn(), calls: 0, user: {} as Record<string, unknown>, space: null as Record<string, unknown> | null }))
vi.mock('@/lib/db', () => ({ db: { query: h.query } }))
vi.mock('@/lib/bedrock', async (orig) => ({ ...((await orig()) as object), callGemma: async () => { h.calls++; throw new Error('no model') } }))

import { POST } from './route'
import { POST as TUTOR } from './tutor/route'
import { applyAction } from './tutor/dispatch'
import { READY_LESSONS } from '@/lib/ready'
import { loadReadyLesson } from '@/lib/ready/content'
import { policyFor } from '@/lib/studylab/lessonPolicy'
import type { LessonRun } from '@/lib/studylab/lessonRun'

const USER = '0a0a0a0a-1111-4222-8333-444444444444'
const request = (path: string, body: unknown) => new NextRequest(`http://localhost${path}`, { method: 'POST', body: JSON.stringify(body) })
const create = (body: Record<string, unknown>) => POST(request('/api/studylab', { user_id: USER, ...body }))
/** The row the last create wrote. */
function made(): Record<string, unknown> {
  const [sql, values] = h.query.mock.calls.filter(([s]) => /INSERT INTO learnspaces/.test(s)).at(-1)!
  const columns = sql.match(/learnspaces \(([^)]+)\)/)[1].split(', ')
  return Object.fromEntries(columns.map((c: string, i: number) => [c, values[i]]))
}

beforeEach(() => {
  h.calls = 0
  h.space = null
  h.user = { id: USER, role: 'student', subscription_status: 'free', lessons_started: 0, class: 'Grade 8', country: 'RW', curriculum: 0 }
  h.query.mockReset().mockImplementation(async (sql: string) => {
    if (/FROM users u/.test(sql)) return { rows: [h.user] }
    if (/INSERT INTO learnspaces/.test(sql)) return { rows: [{ id: 'sp' }] }
    if (/SELECT \* FROM learnspaces/.test(sql)) return { rows: h.space ? [h.space] : [] }
    if (/COUNT\(\*\)::int AS said/.test(sql)) return { rows: [{ said: 0 }] }
    return { rows: [], rowCount: 1 }
  })
})

describe('starting a ready-made lesson', () => {
  it('opens with its plan already written, whatever title the request sends', async () => {
    expect((await create({ ready: 'biology-junior', title: 'Something else' })).status).toBe(200)
    const row = made()
    expect(row).toMatchObject({ title: 'Osmosis', subject: 'Biology', origin: 'scratch' })
    const run = JSON.parse(String(row.lesson_run))
    expect(run).toMatchObject({ phase: 'planning', ready: 'biology-junior' })
    expect(run.steps).toHaveLength(3)
  })
  it('is what the free lesson is, in a class that has them', async () => {
    const own = await create({ title: 'Black holes' })
    expect(own.status).toBe(402)
    expect((await own.json()).subscription.readyLevel).toBe('junior')
    h.user = { ...h.user, country: 'NG', class: 'SS2', curriculum: null }
    expect((await create({ title: 'Black holes' })).status).toBe(200)
  })
  it('is one, not many, and a subscriber may learn anything', async () => {
    h.user = { ...h.user, lessons_started: 1, first_lesson_id: 'sp', first_lesson_status: 'active' }
    expect((await create({ ready: 'maths-junior' })).status).toBe(402)
    h.user = { ...h.user, subscription_status: 'active' }
    expect((await create({ ready: 'maths-junior' })).status).toBe(200)
    expect((await create({ title: 'Black holes' })).status).toBe(200)
  })
  it('refuses one that does not exist', async () => {
    expect((await create({ ready: '../secrets' })).status).toBe(404)
  })
})

describe('a ready-made lesson, from start to end', () => {
  it('keeps its plan when asked to change it', async () => {
    await create({ ready: 'biology-junior' })
    h.user = { ...h.user, lessons_started: 1, first_lesson_id: 'sp', first_lesson_status: 'active' }
    h.space = { id: 'sp', user_id: USER, title: 'Osmosis', subject: 'Biology', origin: 'scratch', lesson_run: JSON.parse(String(made().lesson_run)) }
    for (const answer of [undefined, 'Make it shorter']) {
      const json = await (await TUTOR(request('/api/studylab/tutor', { learnspaceId: 'sp', userId: USER, action: { type: 'draft_plan', answer } }))).json()
      expect(json.plan).toMatchObject({ fixed: true })
      expect(json.plan.steps).toHaveLength(3)
    }
    expect(h.calls).toBe(0)
  })
  it.each(READY_LESSONS.flatMap((l) => [[l.id, 'solved', 1], [l.id, 'solved', 3], [l.id, 'untried', 0]] as [string, string, number][]))('%s, %s after %i tries, needs no model', async (id, outcome, attempts) => {
    await create({ ready: id })
    const row = made()
    const policy = policyFor('scratch')
    let run = JSON.parse(String(row.lesson_run)) as LessonRun
    const board = { exploreByStep: Object.fromEntries([1, 2, 3].map((n) => [n, { outcome, attempts }])) }
    const act = async (action: unknown) => {
      const out = await applyAction({ run, policy, userId: USER, spaceId: 'sp', action, context: { title: row.title, subject: row.subject, board } } as never)
      expect(out.refusal).toBeUndefined()
      expect(out.run.phase === 'done' || out.actions.length > 0).toBe(true)
      run = out.run
    }
    const lesson = (await loadReadyLesson(id))!
    await act({ type: 'accept_plan' })
    for (let step = 0; step < 3; step++) {
      expect(run.stage).toBe('explore')
      for (const stage of ['name', 'practice', 'check']) {
        await act({ type: 'next_beat' })
        expect(run.stage).toBe(stage)
      }
      const answers = Object.fromEntries(lesson.bundles[step].check.questions.map((q) => [q.id, { given: q.format === 'order' ? q.items : (q as { answer?: unknown }).answer, state: 'correct' }]))
      await act({ type: 'answer_check', passed: true, missed: [], answers })
    }
    expect(run.phase).toBe('done')
    expect(h.calls).toBe(0)
  })
})
