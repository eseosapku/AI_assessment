'use client'

import { useEffect, useMemo, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { useAuth } from '@/components/AuthProvider'
import ResultsView from '@/components/results/ResultsView'
import { modelFromSavedResult, type SavedResultData } from '@/components/results/model'
import { buildRetakePayload, rememberRetakeOrigin, CURRENT_ASSESSMENT_KEY } from '@/lib/assessment-retake'

/**
 * A saved result, reviewed: the marked paper, its gaps, the examiner's comment
 * and every question. The page loads the result and hands it to ResultsView,
 * the same view the quiz page shows the moment a paper is submitted.
 */
export default function ResultDetailPage() {
  const { user, isLoading } = useAuth()
  const router = useRouter()
  const params = useParams()
  const resultId = Array.isArray(params?.id) ? params?.id[0] : params?.id
  const isTeacher = user?.role === 'teacher'

  const [isLoadingResult, setIsLoadingResult] = useState(true)
  const [result, setResult] = useState<SavedResultData | null>(null)
  const [retaking, setRetaking] = useState(false)

  useEffect(() => {
    if (!isLoading && !user) router.push('/login')
  }, [user, isLoading, router])

  useEffect(() => {
    if (!user?.id || !resultId) return
    let live = true

    const load = async () => {
      setIsLoadingResult(true)
      const query = new URLSearchParams()
      // A teacher reads any student's result; a student only their own.
      if (!isTeacher && user.id) query.set('user_id', user.id)
      if (isTeacher) query.set('teacher', '1')
      try {
        const res = await fetch(`/api/results/${resultId}?${query.toString()}`)
        const json = await res.json()
        if (!live) return
        if (!res.ok || !json.data) {
          console.error('Failed to load result:', json.error)
          setResult(null)
        } else {
          setResult(json.data as SavedResultData)
        }
      } catch (err) {
        console.error('Failed to load result:', err)
        if (live) setResult(null)
      } finally {
        if (live) setIsLoadingResult(false)
      }
    }

    load()
    return () => {
      live = false
    }
  }, [user?.id, isTeacher, resultId])

  const model = useMemo(() => (result ? modelFromSavedResult(result) : null), [result])

  const handleRetake = () => {
    if (!result || !model) return
    const payload = buildRetakePayload({
      assessment_id: result.assessment_id,
      subject: model.subject,
      questions: model.questions.map((r) => r.q),
      duration: (result.assessments as { duration?: unknown } | null | undefined)?.duration,
    })
    if (!payload) return
    setRetaking(true)
    try {
      sessionStorage.setItem(CURRENT_ASSESSMENT_KEY, JSON.stringify(payload))
      // Carry the score being beaten, so finishing the retake can say what
      // the studying was worth.
      rememberRetakeOrigin({ subject: model.subject, score: model.percent ?? NaN })
    } catch {
      setRetaking(false)
      return
    }
    router.push('/assessment')
  }

  if (isLoading || isLoadingResult) {
    return (
      <div className="flex h-full min-h-[50vh] items-center justify-center">
        <div className="text-center">
          <div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-b-2 border-t-2 border-ss-accent" />
          <p className="font-medium text-ss-slate">Loading results…</p>
        </div>
      </div>
    )
  }

  if (!result || !model) {
    return (
      <div className="flex h-full min-h-[50vh] items-center justify-center">
        <div className="text-center">
          <p className="font-semibold text-ss-ink">Result not found.</p>
          <button
            onClick={() => router.push('/')}
            className="mt-4 rounded-xl bg-ss-accent px-5 py-2 text-sm font-bold text-white transition-opacity hover:opacity-90"
          >
            Back to your home page
          </button>
        </div>
      </div>
    )
  }

  const canRetake = !isTeacher && !!result.assessment_id && model.questions.length > 0

  return (
    // A student sees this inside the app's frame, whose main column sets the
    // height; a teacher's view has no frame, so it takes the window.
    <div className={isTeacher ? 'h-[100dvh] bg-ss-canvas' : 'h-full'}>
      <ResultsView
        model={model}
        audience={isTeacher ? 'teacher' : 'student'}
        framed={!isTeacher}
        // Opened from a link with nowhere to go back to: Progress, where results are listed.
        onBack={() => (window.history.length > 1 ? router.back() : router.push('/progress'))}
        onRetake={canRetake ? handleRetake : undefined}
        retaking={retaking}
        report={{ userId: user?.id ?? null }}
      />
    </div>
  )
}
