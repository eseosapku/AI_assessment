import { isPaymentRequiredResponse } from '@/lib/subscription'

/** The student has had their free lesson: the plan sheet is the answer, not an error line. */
export class LessonNeedsPlanError extends Error {
  constructor() {
    super('You have had your free lesson. Subscribe to start more.')
    this.name = 'LessonNeedsPlanError'
  }
}

/** Creates a LearnSpace and answers its id. Every "start a lesson" button goes through here. */
export async function createLesson(body: Record<string, unknown>, failure = 'The lesson didn’t open. Try again in a moment.'): Promise<string> {
  const res = await fetch('/api/studylab', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const json = await res.json().catch(() => null)
  if (isPaymentRequiredResponse(res.status, json)) throw new LessonNeedsPlanError()
  if (!res.ok || !json?.data?.id) throw new Error(json?.error || failure)
  return String(json.data.id)
}
