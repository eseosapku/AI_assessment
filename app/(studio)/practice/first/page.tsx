'use client'

import { Suspense, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useAuth } from '@/components/AuthProvider'
import { useSubscription } from '@/components/SubscriptionProvider'
import { isPaymentRequiredResponse } from '@/lib/subscription'
import { practiceChapterHref } from '@/lib/home/next-up'
import { readyQuizFor } from '@/lib/ready'

/** /practice/first?chapter=38: opens that chapter's ready-made quiz. A chapter without one goes to Practice. */
export default function FirstQuizPage() {
  return (
    <Suspense fallback={null}>
      <OpenFirstQuiz />
    </Suspense>
  )
}

function OpenFirstQuiz() {
  const router = useRouter()
  const { user } = useAuth()
  const { openPaywall, refresh } = useSubscription()
  const entry = readyQuizFor(Number(useSearchParams().get('chapter')))
  const [failed, setFailed] = useState(false)
  const [tries, setTries] = useState(0)
  const asked = useRef(-1)

  useEffect(() => {
    if (!user?.id || asked.current === tries) return
    asked.current = tries
    if (!entry) {
      router.replace('/practice')
      return
    }
    setFailed(false)
    void (async () => {
      try {
        const res = await fetch('/api/practice/first', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user_id: user.id, topic_id: entry.topicId }),
        })
        const json = await res.json().catch(() => null)
        if (isPaymentRequiredResponse(res.status, json)) {
          openPaywall('assessment', { topic: entry.title })
          router.replace(practiceChapterHref(entry.topicId, entry.textbookId))
          return
        }
        if (!res.ok || !json?.questions?.length) throw new Error('no quiz')
        sessionStorage.setItem('currentAssessment', JSON.stringify(json))
        router.replace('/assessment')
        void refresh()
      } catch {
        setFailed(true)
      }
    })()
  }, [user?.id, entry, tries, router, openPaywall, refresh])

  return (
    <div className="grid min-h-[50vh] place-items-center px-6 text-center" aria-live="polite">
      {failed ? (
        <div>
          <p className="text-[17px] font-bold text-ss-ink">The quiz didn’t open. Check your connection and try again.</p>
          <button type="button" onClick={() => setTries((n) => n + 1)} className="ss-press mt-4 min-h-[48px] rounded-2xl bg-ss-accent px-6 text-[16px] font-bold text-white">
            Try again
          </button>
        </div>
      ) : (
        <p className="text-[17px] font-bold text-ss-slate">Opening your quiz…</p>
      )}
    </div>
  )
}
