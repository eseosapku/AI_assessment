import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { paperGroups } from '@/lib/exam-parts'

const state = vi.hoisted(() => ({ calls: 0, incomplete: false, bareArray: false, damageFirst: 0, rejectUntil: 0, rejectFigures: false, badCheckerIds: false, checkerReply: null as null | ((verdicts: { id: number }[], nth: number, model: string) => string), checkerModels: [] as string[], checkerPrompts: [] as string[], generationPrompts: [] as string[], writerModels: [] as string[] }))
vi.mock('@/lib/aws-config', () => ({
  getBedrockCredentials: () => ({ accessKeyId: 'test', secretAccessKey: 'test' }),
  getBedrockRegion: () => 'eu-west-1', BEDROCK_CREDENTIALS_ERROR: 'missing credentials',
}))
vi.mock('@/lib/db', () => ({ db: { query: vi.fn(async (sql: string) => ({ rows: sql.startsWith('INSERT') ? [{ id: 'saved-assessment' }] : [] })) } }))
vi.mock('@/lib/ai-usage-recorder', () => ({ withUsageTracking: (_: unknown, fn: () => unknown) => fn() }))
vi.mock('@/lib/subscription-server', () => ({ assertSubscriptionAccess: async () => ({ allowed: true }), incrementFreeAssessmentUsage: async () => {}, subscriptionPaywallBody: () => ({}) }))
vi.mock('@/lib/subject-figure-catalog', () => ({ buildSubjectFigureCatalog: async () => [] }))
vi.mock('@/lib/textbook-figure-bank', async (original) => ({
  ...await original<typeof import('@/lib/textbook-figure-bank')>(),
  bookInBank: () => false,
  figuresForQuiz: () => Array.from({ length: 5 }, (_, i) => ({
    id: `figure-${i}`, textbookIds: [], textbookName: 'Mathematics', page: i + 1,
    localPath: `/textbook-images/graph-${i}.png`, noun: 'graph', shows: `A coordinate graph with point (${i + 1}, 2).`,
    labels: ['x', 'y'], topic: 'Coordinates', original: 'Calculate the coordinates of the translated point.',
  })),
}))
vi.mock('@/lib/figure-question-bank', async (original) => ({
  ...await original<typeof import('@/lib/figure-question-bank')>(), hasVetted: () => true, hasFreshVetted: () => true,
}))
vi.mock('@aws-sdk/client-bedrock-runtime', () => ({
  InvokeModelCommand: class { constructor(public input: unknown) {} },
  BedrockRuntimeClient: class {
    async send(command: { input: { body: string; modelId: string } }) {
      const body = JSON.parse(command.input.body)
      const message = body.messages[0].content
      const text = typeof message === 'string' ? message : message[0].text
      // Each model answers in its own shape: Nova's, or the OpenAI-style one Kimi and Qwen use.
      const nova = /amazon\.nova/.test(command.input.modelId)
      const reply = (out: string) => (nova ? { output: { message: { content: [{ text: out }] } } } : { choices: [{ message: { content: out } }] })
      if (body.anthropic_version || text.includes('QUESTIONS TO CHECK:')) {
        state.checkerModels.push(command.input.modelId)
        if (state.badCheckerIds && /^\w+\.qwen/.test(command.input.modelId) && !/^qwen/.test(command.input.modelId)) throw new Error('The provided model identifier is invalid.')
        const prompt = text as string
        state.checkerPrompts.push(prompt)
        const match = prompt.match(/SCENARIO:.*coordinates \((\d+),/)
        const candidate = Number(match?.[1]) / 7
        const bad = candidate <= state.rejectUntil || (state.rejectFigures && prompt.includes('FIGURE (picture;'))
        const verdicts = [...prompt.matchAll(/--- Q(\d+) longform/g)].map((m) => ({
          id: Number(m[1]), verdict: bad ? 'drop' : 'ok',
          why: bad ? 'The particle cannot reach the top of the ring with the given speed. Use a different physically possible setup.' : undefined,
        }))
        const response = body.anthropic_version ? { content: [{ type: 'text', text: JSON.stringify(verdicts) }] }
          : reply(state.checkerReply?.(verdicts, state.checkerModels.length, command.input.modelId) ?? JSON.stringify(verdicts))
        return { body: new TextEncoder().encode(JSON.stringify(response)) }
      }
      state.writerModels.push(command.input.modelId)
      state.generationPrompts.push(text)
      const n = ++state.calls
      const questions = (state.incomplete || n <= state.damageFirst ? ['a'] : ['a', 'b', 'c', 'd']).map((part) => ({
        type: 'longform', part, scenario: `A point P has coordinates (${n * 7}, ${n * 11}).`,
        question: part === 'a' ? 'Calculate the new x-coordinate after a translation of 2 units right.'
          : part === 'b' ? 'Calculate the new y-coordinate after a translation of 3 units upwards.'
          : 'State the coordinates of the reflection of P in the x-axis.',
        marks: 2, marking_criteria: ['Use the correct translation or reflection.', 'Give the correct coordinate.'],
        model_answer: `Use the original coordinates (${n * 7}, ${n * 11}) and apply the stated transformation.`,
        explanation: 'A translation adds the displacement to the original coordinate; reflection changes its sign.',
        hints: ['Apply the transformation to the appropriate coordinate.'],
      }))
      const payload = reply(JSON.stringify(state.bareArray ? questions : { questions }))
      return { body: new TextEncoder().encode(JSON.stringify(payload)) }
    }
  },
}))

import { generateAssessment as POST } from '@/lib/assessment-generation'

const generate = (extra: Record<string, unknown> = {}) => POST(new NextRequest('http://localhost/api/generate-assessment', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ subject: 'Mathematics', topics: ['Coordinates'], count: 10, style: 'Exam Style (Past Papers)', curriculum: 'rwanda', grade: 9, difficultyLevel: 'average', ...extra }),
}))

describe('numbered exam generation', () => {
  beforeEach(() => {
    state.calls = 0
    state.incomplete = false
    state.bareArray = false
    state.damageFirst = 0
    state.rejectUntil = 0
    state.rejectFigures = false
    state.checkerReply = null
    state.badCheckerIds = false
    state.checkerModels = []
    state.checkerPrompts = []
    state.generationPrompts = []
    state.writerModels = []
    // The worker Lambda still carries this; quiz writing no longer reads it.
    vi.stubEnv('AWS_GENERATION_MODEL_ID', 'eu.amazon.nova-lite-v1:0')
  })

  it('delivers ten complete question pages, keeps shared images, and gives time for every part', async () => {
    const response = await generate()
    const data = await response.json()
    expect(response.status, JSON.stringify(data)).toBe(200)
    const groups = paperGroups(data.questions)
    expect(groups).toHaveLength(10)
    expect(data.questions).toHaveLength(30)
    expect(data.questions.every((q: { part: string }) => ['a', 'b', 'c'].includes(q.part))).toBe(true)
    expect(groups.filter((g) => data.questions.slice(g.start, g.end).some((q: { image_url?: string }) => q.image_url))).toHaveLength(5)
    expect(data.estimated_time).toBeGreaterThanOrEqual(60)
    expect(data.assessment_id).toBe('saved-assessment')
  })

  it('does not pass thirty lone parts off as ten complete questions', async () => {
    state.incomplete = true
    const response = await generate()
    expect(response.status).toBe(500)
    expect((await response.json()).error).toContain('complete questions')
  })
  it('accepts a bare question array rather than silently discarding every generated group', async () => {
    state.bareArray = true
    const response = await generate()
    const data = await response.json()
    expect(response.status, JSON.stringify(data)).toBe(200)
    expect(paperGroups(data.questions)).toHaveLength(10)
  })

  it('writes with Kimi K3.1 and checks every group with it, whatever AWS_GENERATION_MODEL_ID says', async () => {
    const response = await generate()
    const data = await response.json()
    expect(response.status, JSON.stringify(data)).toBe(200)
    expect(paperGroups(data.questions)).toHaveLength(10)
    expect(data.questions.every((q: any) => q.checked)).toBe(true)
    expect(state.checkerPrompts.length).toBeGreaterThanOrEqual(5)
    expect(state.writerModels.every((id) => id === 'global.moonshotai.kimi-k3.1')).toBe(true)
    expect(state.checkerModels.every((id) => id === 'global.moonshotai.kimi-k3.1')).toBe(true)
  })

  it.each([['reb', 'REB Rwanda'], ['nigeria', 'NERDC Nigeria'], ['waec', 'WAEC'], ['jamb', 'JAMB']])('checks a %s quiz too, at its own level', async (curriculum, level) => {
    const response = await generate({ curriculum, className: 'SS2' })
    const data = await response.json()
    expect(response.status, JSON.stringify(data)).toBe(200)
    expect(data.questions.every((q: { checked?: boolean }) => q.checked)).toBe(true)
    expect(state.checkerPrompts.length).toBeGreaterThan(0)
    expect(state.checkerPrompts.every((p) => p.includes(level))).toBe(true)
  })

  it('asks again about the questions a checker reply left out', async () => {
    const seen = new Set<string>()
    state.checkerReply = (verdicts) => {
      const prompt = state.checkerPrompts.at(-1)!
      const key = prompt.slice(prompt.indexOf('QUESTIONS TO CHECK:'))
      if (seen.has(key)) return JSON.stringify(verdicts)
      seen.add(key)
      return JSON.stringify(verdicts.slice(0, 1))
    }
    const data = await (await generate()).json()
    expect(paperGroups(data.questions)).toHaveLength(10)
    expect(data.questions.every((q: { checked?: boolean }) => q.checked)).toBe(true)
  })

  it('gives the questions to the other checker when the first never answers', async () => {
    state.badCheckerIds = true
    state.checkerReply = (verdicts, _n, model) => (/kimi/.test(model) ? 'I think they are all fine.' : JSON.stringify(verdicts))
    const data = await (await generate()).json()
    expect(paperGroups(data.questions)).toHaveLength(10)
    expect(data.questions.every((q: { checked?: boolean }) => q.checked)).toBe(true)
    expect(state.checkerModels.some((id) => !/kimi/.test(id))).toBe(true)
  })

  it('names the options by letter to the checker', async () => {
    await generate()
    expect(state.checkerPrompts[0]).toMatch(/"right": the LETTER/)
  })

  it('refills complete groups and their lost figures without splitting any group', async () => {
    state.damageFirst = 3
    const response = await generate()
    const data = await response.json()
    expect(response.status, JSON.stringify(data)).toBe(200)
    const groups = paperGroups(data.questions)
    expect(groups).toHaveLength(10)
    expect(groups.every((g) => g.end - g.start === 3)).toBe(true)
    expect(groups.filter((g) => data.questions[g.start].image_url)).toHaveLength(5)
  })

  it('continues beyond three rejected refill passes and returns exactly ten checked questions', async () => {
    state.rejectUntil = 60
    const response = await generate({ curriculum: 'cambridge', className: 'Cambridge AS and A Level Further Mathematics', grade: 12 })
    const data = await response.json()
    expect(response.status, JSON.stringify(data)).toBe(200)
    expect(paperGroups(data.questions)).toHaveLength(10)
    expect(state.calls).toBeGreaterThan(60)
    expect(state.checkerPrompts.every((p) => p.includes('AS and A Level Further Mathematics'))).toBe(true)
    expect(state.checkerPrompts.every((p) => {
      const parts = [...p.matchAll(/--- Q\d+ longform/g)].length
      return parts >= 2 && parts <= 6
    })).toBe(true)
    expect(state.generationPrompts.some((p) => p.includes('Previous attempts had these faults'))).toBe(true)
  })

  it('escapes a repeatedly rejected figure and completes the paper with fresh solvable setups', async () => {
    state.rejectFigures = true
    const response = await generate({ curriculum: 'cambridge' })
    const data = await response.json()
    expect(response.status, JSON.stringify(data)).toBe(200)
    expect(paperGroups(data.questions)).toHaveLength(10)
    expect(data.questions.every((q: { part: string }) => ['a', 'b', 'c'].includes(q.part))).toBe(true)
    const illustratedChecks = state.checkerPrompts.filter((p) => p.includes('FIGURE (picture;'))
    expect(illustratedChecks.length).toBeLessThanOrEqual(10)
  })
})
