import { afterEach, describe, expect, it, vi } from 'vitest'
import { createLesson, LessonNeedsPlanError } from './startLesson'

const answer = (status: number, body: unknown) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })))

afterEach(() => vi.unstubAllGlobals())

describe('starting a lesson', () => {
  it('answers the new lesson’s id', async () => {
    answer(200, { data: { id: 'abc' } })
    await expect(createLesson({ title: 'Diffusion' })).resolves.toBe('abc')
  })
  it('tells a spent free lesson apart from a failure', async () => {
    answer(402, { code: 'PAYMENT_REQUIRED', error: 'x' })
    await expect(createLesson({})).rejects.toBeInstanceOf(LessonNeedsPlanError)
    answer(500, {})
    await expect(createLesson({}, 'It broke.')).rejects.toThrow('It broke.')
  })
})
