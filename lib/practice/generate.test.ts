import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@/lib/quiz-top-up', () => ({
  completeShortQuiz: vi.fn(async (data: unknown) => data),
}))

import { runGeneration, PaymentRequiredError } from './generate'

const signal = new AbortController().signal

function stubFetch(status: number, body: string) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })))
}

describe('runGeneration', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(() => vi.unstubAllGlobals())

  it('resolves to the quiz on 200', async () => {
    stubFetch(200, JSON.stringify({ questions: [{ q: 1 }] }))
    await expect(runGeneration({ a: 1 }, { signal, asyncJobs: false })).resolves.toEqual({ questions: [{ q: 1 }] })
  })

  it('rejects with PaymentRequiredError on 402', async () => {
    stubFetch(402, JSON.stringify({ error: 'Payment required' }))
    await expect(runGeneration({}, { signal, asyncJobs: false })).rejects.toBeInstanceOf(PaymentRequiredError)
  })

  it('rejects on an empty body', async () => {
    stubFetch(200, '')
    await expect(runGeneration({}, { signal, asyncJobs: false })).rejects.toThrow('Server returned an empty response. Please try again.')
  })

  it('rejects with the server error message on 500', async () => {
    stubFetch(500, JSON.stringify({ error: 'x' }))
    await expect(runGeneration({}, { signal, asyncJobs: false })).rejects.toThrow('x')
  })
})
