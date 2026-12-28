'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { BookOpenCheck, Camera, Check, MessagesSquare, X } from 'lucide-react'
import { useAuth } from '@/components/AuthProvider'
import { useDialogBehavior } from '@/components/ui/Modal'
import { Kana } from '@/components/studylab/kana/Kana'
import { sheetWords, type PaywallReason } from '@/lib/plan-sheet'
import { longDay } from '@/lib/study-days'
import type { SubscriptionSnapshot } from '@/lib/subscription'
import { DayTiles } from './DayTiles'
import { ParentLink } from './ParentLink'
import { PayBox } from './PayBox'
import { usePay } from './usePay'
import { oneADay, useShownPlan } from './useShownPlan'
import '@/components/practice/practice.css'
import './plan.css'

/**
 * What a student sees when the free part is used up, or when they open the plan
 * themselves: what they just did, what comes next out of their own plan, what
 * paying adds, and the price with what happens to the money. It lies over the
 * page, so nothing they were making is lost.
 */
export default function PlanSheet({ reason, topic, snapshot, onClose }: { reason: PaywallReason; topic?: string; snapshot: SubscriptionSnapshot; onClose: () => void }) {
  const { user } = useAuth()
  const router = useRouter()
  const { ref, dialogProps } = useDialogBehavior({ open: true, onClose, labelledBy: 'pl-title' })
  const { userId, settings, plan, today, waiting } = useShownPlan()
  const next = useMemo(() => (plan && !waiting ? oneADay(plan.sessions, 5) : []), [plan, waiting])

  const who = useMemo(() => (userId ? { userId } : null), [userId])
  const pay = usePay(who, user?.country)
  const words = sheetWords(snapshot, reason, topic)
  const firstName = user?.name?.trim().split(/\s+/)[0] ?? ''

  const [codeOpen, setCodeOpen] = useState(false)
  const [code, setCode] = useState('')
  const [codeBusy, setCodeBusy] = useState(false)
  const [codeError, setCodeError] = useState<string | null>(null)
  const applyIt = async () => {
    if (!code.trim() || codeBusy) return
    setCodeBusy(true)
    setCodeError(await pay.applyCode(code.trim().toUpperCase()))
    setCodeBusy(false)
  }

  // The page behind has its own view transitions; this only fades and rises.
  const [on, setOn] = useState(false)
  useEffect(() => {
    const raf = requestAnimationFrame(() => setOn(true))
    return () => cancelAnimationFrame(raf)
  }, [])

  const until = settings?.examDate && plan && plan.daysToExam !== null && plan.daysToExam > 0 ? longDay(settings.examDate, today) : null

  return (
    <div className="pl pl-over" data-on={on} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="pl-sheet" ref={ref} {...dialogProps}>
        <button type="button" className="pl-x" onClick={onClose} aria-label="Close">
          <X aria-hidden="true" />
        </button>

        <div className="pl-top">
          <span className="pl-kana" aria-hidden="true"><Kana pose="happy" size={74} /></span>
          <div>
            <h2 id="pl-title">{words.title}</h2>
            <p>
              {words.sub}
              {words.openLessonId && (
                <>
                  {' '}
                  <button type="button" className="pl-lnk" onClick={() => { onClose(); router.push(`/studylab/${words.openLessonId}`) }}>Go back to it</button>
                </>
              )}
              {words.pickLesson && (
                <>
                  {' '}
                  <button type="button" className="pl-lnk" onClick={() => { onClose(); router.push('/studylab') }}>Choose your free lesson</button>
                </>
              )}
            </p>
          </div>
        </div>

        {(waiting || next.length > 0) && (
          <div className="pl-next" aria-busy={waiting || undefined}>
            {waiting ? (
              <ol className="pl-tiles pl-wait" aria-hidden="true">
                {[0, 1, 2, 3, 4].map((i) => <li key={i}><i /></li>)}
              </ol>
            ) : (
              <DayTiles sessions={next} today={today} size={84} />
            )}
          </div>
        )}

        <div className="pl-gives">
          <h3>What you get</h3>
          <ul>
            <li><MessagesSquare aria-hidden="true" /><span><b>Every lesson with Kana.</b> Any chapter, step by step, until you can do it.</span></li>
            <li><BookOpenCheck aria-hidden="true" /><span><b>As many quizzes as you like.</b> From your books, your notes or past papers.</span></li>
            <li><Camera aria-hidden="true" /><span><b>Help with homework.</b> Take a photo and work through it together.</span></li>
          </ul>
          <p className="pl-keep">
            <Check aria-hidden="true" />
            {until ? `Your results, Gap Map, Recall cards and study plan to ${until} stay yours, paid or not.` : 'Your results, Gap Map, Recall cards and study plan stay yours, paid or not.'}
          </p>
        </div>

        <PayBox pay={pay} disabled={!userId}>
          {userId && <ParentLink userId={userId} firstName={firstName} />}
          <div className="pl-small">
            {pay.local !== 'USD' && (
              <button type="button" className="pl-lnk" onClick={() => pay.setUsd(!pay.usd)}>
                {pay.usd ? `Pay in ${pay.local} instead` : 'Pay in US dollars'}
              </button>
            )}
            {pay.discount ? (
              <span className="pl-ok"><Check aria-hidden="true" />{pay.discount.discountPercentage}% off with {pay.discount.code}</span>
            ) : !codeOpen ? (
              <button type="button" className="pl-lnk" onClick={() => setCodeOpen(true)}>I have a code</button>
            ) : null}
          </div>
          {codeOpen && !pay.discount && (
            <form className="pl-code" onSubmit={(e) => { e.preventDefault(); void applyIt() }}>
              <input value={code} onChange={(e) => { setCode(e.target.value.toUpperCase()); setCodeError(null) }} placeholder="Your code" aria-label="Referral code" autoComplete="off" autoFocus />
              <button type="submit" className="pl-b2" disabled={!code.trim() || codeBusy}>{codeBusy ? 'Checking' : 'Use it'}</button>
              {codeError && <p className="pl-err" role="alert">{codeError}</p>}
            </form>
          )}
        </PayBox>
      </div>
    </div>
  )
}
