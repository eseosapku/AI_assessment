'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  FALLBACK_TYPICAL_SECONDS, browserTimeStore, progressFor, recordGenerationTime, shouldAnnounce, typicalGenerationTime,
} from '@/lib/generation-progress'
import { PaymentRequiredError, runGeneration } from '@/lib/practice/generate'
import { useSubscription } from '@/components/SubscriptionProvider'
import type { Phase } from './Paper'

/**
 * Writes one quiz: Create, then Writing (a calm bar from elapsed time against the
 * typical time; the generator returns the whole quiz at once, so there is no
 * question count to show), then Ready. A change to the paper calls `reset`,
 * which drops the run.
 */
export function useQuizWriter() {
  const { canGenerateAssessment, handlePaymentRequired, refresh } = useSubscription()
  const [phase, setPhase] = useState<Phase>('idle')
  const [elapsed, setElapsed] = useState(0)
  const [typical, setTypical] = useState(FALLBACK_TYPICAL_SECONDS)
  const [data, setData] = useState<unknown>(null)
  const [error, setError] = useState<string | null>(null)
  const [announce, setAnnounce] = useState('')
  const ctrl = useRef<AbortController | null>(null)
  const tick = useRef<ReturnType<typeof setInterval> | null>(null)
  const run = useRef(0)

  // Read the estimate once the browser exists, so the first paint matches the server's.
  useEffect(() => setTypical(typicalGenerationTime(browserTimeStore())), [])

  const stop = useCallback(() => {
    ctrl.current?.abort()
    ctrl.current = null
    if (tick.current) clearInterval(tick.current)
    tick.current = null
  }, [])
  useEffect(() => stop, [stop])

  const reset = useCallback(() => {
    run.current++
    stop()
    setPhase('idle')
    setData(null)
    setElapsed(0)
    setAnnounce('')
  }, [stop])

  const write = useCallback(async (payload: Record<string, unknown>) => {
    if (!canGenerateAssessment) {
      handlePaymentRequired('assessment')
      return
    }
    stop()
    const id = ++run.current
    const c = new AbortController()
    ctrl.current = c
    setPhase('writing')
    setError(null)
    setData(null)
    setElapsed(0)
    setAnnounce('Writing your questions.')
    const t0 = Date.now()
    const typicalNow = typicalGenerationTime(browserTimeStore())
    tick.current = setInterval(() => {
      const secs = Math.round((Date.now() - t0) / 1000)
      setElapsed(secs)
      // Speak on a schedule: a live region that fires every second makes the page unusable.
      if (shouldAnnounce(secs)) setAnnounce(`Still writing. ${secs} seconds so far. ${progressFor(secs, typicalNow).message}`)
    }, 1000)
    try {
      const out = await runGeneration(payload, { signal: c.signal })
      if (id !== run.current || c.signal.aborted) return
      // Only finished runs teach the estimate.
      recordGenerationTime(Math.round((Date.now() - t0) / 1000), browserTimeStore())
      setTypical(typicalGenerationTime(browserTimeStore()))
      setData(out)
      setPhase('ready')
      setAnnounce('Your paper is ready. Start quiz is where Create was.')
      void refresh()
    } catch (e) {
      if (id !== run.current || c.signal.aborted || (e as Error)?.name === 'AbortError') return
      setPhase('idle')
      setAnnounce('')
      if (e instanceof PaymentRequiredError) {
        await refresh()
        handlePaymentRequired('assessment')
        return
      }
      setError((e as Error)?.message || 'The quiz could not be written.')
    } finally {
      if (id === run.current) {
        if (tick.current) clearInterval(tick.current)
        tick.current = null
        ctrl.current = null
      }
    }
  }, [canGenerateAssessment, handlePaymentRequired, refresh, stop])

  const progress = progressFor(elapsed, typical)
  return { phase, typical, data, error, setError, announce, progress, write, reset }
}
