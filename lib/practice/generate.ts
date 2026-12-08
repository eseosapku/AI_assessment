import { fetchAssessment } from '@/lib/assessment-request'
import { createAiJob, triggerAiJobExecution, waitForAiJob } from '@/lib/client-ai-jobs'
import { completeShortQuiz } from '@/lib/quiz-top-up'
import { isPaymentRequiredResponse } from '@/lib/subscription'

const USE_ASYNC_AI_JOBS = process.env.NEXT_PUBLIC_USE_ASYNC_AI_JOBS === 'true'

/** Thrown when generation is refused because the student needs a subscription. */
export class PaymentRequiredError extends Error {
  constructor(message = 'Payment required') {
    super(message)
    this.name = 'PaymentRequiredError'
  }
}

export interface RunGenerationOptions {
  signal: AbortSignal
  onTopUp?: (n: number) => void
  /** Defaults to NEXT_PUBLIC_USE_ASYNC_AI_JOBS === 'true'. */
  asyncJobs?: boolean
}

/** Generate a quiz (async job or direct request), then top it up if it came back short. */
export async function runGeneration(
  payload: Record<string, unknown>,
  opts: RunGenerationOptions,
): Promise<any> {
  const { signal, onTopUp } = opts
  const useAsync = opts.asyncJobs ?? USE_ASYNC_AI_JOBS
  let data: any = null

  if (useAsync) {
    const job = await createAiJob('generate_assessment', payload)
    await triggerAiJobExecution(job.id)
    data = await waitForAiJob<any>(job.id, {
      timeoutMs: 20 * 60_000,
      pollIntervalMs: 2500,
      signal,
    })
  } else {
    const response = await fetchAssessment('/api/generate-assessment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    })
    const text = await response.text()
    if (!text) throw new Error('Server returned an empty response. Please try again.')
    data = JSON.parse(text)
    if (!response.ok) {
      if (isPaymentRequiredResponse(response.status, data)) throw new PaymentRequiredError()
      throw new Error(data.error || 'Failed to generate assessment')
    }
  }

  // A quiz that came back short is topped up before it opens (lib/quiz-top-up.ts).
  return completeShortQuiz(data, payload, { signal, onTopUp })
}
