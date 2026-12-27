'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { useAuth } from '@/components/AuthProvider'
import { SquareMark } from '@/components/Brand'
import { useSubscription } from '@/components/SubscriptionProvider'
import { DayTiles } from '@/components/plan/DayTiles'
import { PENDING_REF, PENDING_USER } from '@/components/plan/usePay'
import { oneADay, useShownPlan } from '@/components/plan/useShownPlan'
import { Kana } from '@/components/studylab/kana/Kana'
import type { KanaPose } from '@/lib/studylab/kana/poses'
import { verifyPayment } from '@/lib/flutterwave-client'
import { longDay } from '@/lib/study-days'
import '@/components/practice/practice.css'
import '@/components/plan/plan.css'

type State = 'checking' | 'paid' | 'waiting' | 'stopped' | 'signedOut'

/** Mobile money can take a minute to be confirmed: ask again this often, this many times. */
const AGAIN_MS = 6000
const TRIES = 20

const read = (key: string) => {
  try {
    return sessionStorage.getItem(key)
  } catch {
    return null
  }
}

/** Back from Flutterwave: did it work, and what to do next. */
export default function SubscriptionSuccessPage() {
  const { user, isLoading } = useAuth()
  const { snapshot, refresh, openPaywall } = useSubscription()
  const [state, setState] = useState<State>('checking')
  const [until, setUntil] = useState<string | null>(null)
  const [reference, setReference] = useState<string | null>(null)
  const [round, setRound] = useState(0)
  const { plan, today, waiting } = useShownPlan()
  const refreshRef = useRef(refresh)
  refreshRef.current = refresh

  useEffect(() => {
    if (isLoading) return
    const params = new URLSearchParams(window.location.search)
    const txRef = params.get('tx_ref') ?? params.get('reference') ?? read(PENDING_REF)
    const transactionId = params.get('transaction_id')
    const said = params.get('status')
    const userId = user?.id ?? read(PENDING_USER)
    setReference(txRef ?? transactionId)

    if (said && said !== 'successful' && said !== 'completed' && said !== 'pending') return setState('stopped')
    if (!userId) return setState('signedOut')
    if (!txRef && !transactionId) return setState('stopped')

    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const ask = async (n: number) => {
      try {
        const paid = await verifyPayment({ userId }, txRef ?? '', transactionId ?? undefined)
        if (!live) return
        await refreshRef.current()
        try {
          sessionStorage.removeItem(PENDING_USER)
          sessionStorage.removeItem(PENDING_REF)
        } catch {
          /* nothing to clear */
        }
        setUntil(paid.expiresAt ?? null)
        setState('paid')
      } catch {
        if (!live) return
        setState('waiting')
        if (n < TRIES) timer = setTimeout(() => void ask(n + 1), AGAIN_MS)
      }
    }
    void ask(1)
    return () => {
      live = false
      if (timer) clearTimeout(timer)
    }
  }, [isLoading, user?.id, round])

  const again = useCallback(() => {
    setState('checking')
    setRound((n) => n + 1)
  }, [])

  const end = until ?? snapshot.expiresAt
  const name = user?.name?.trim().split(/\s+/)[0]
  const next = state === 'paid' && !waiting && plan ? oneADay(plan.sessions, 4) : []
  const first = next[0] ?? null
  const WORDS: Record<State, { pose: KanaPose; title: string; body: string }> = {
    checking: { pose: 'think', title: 'Checking your payment', body: 'This takes a few seconds.' },
    paid: {
      pose: 'celebrate',
      title: name ? `You’re all set, ${name}` : 'You’re all set',
      body: end ? `Every quiz and every lesson is open until ${longDay(new Date(end).toISOString().slice(0, 10), today)}.` : 'Every quiz and every lesson is open.',
    },
    waiting: { pose: 'think', title: 'Your payment is on its way', body: 'Mobile money can take a minute or two. This page keeps checking, and your subscription opens by itself even if you leave.' },
    stopped: { pose: 'concerned', title: 'The payment didn’t finish', body: 'Your subscription hasn’t started. You can try again, or pay another way.' },
    signedOut: { pose: 'wave', title: 'Sign in to finish', body: 'If you’ve paid, your subscription opens by itself in a minute. Sign in to see it.' },
  }
  const w = WORDS[state]

  return (
    <div className="pl pl-page">
      <Link href="/dashboard" className="pl-logo"><SquareMark className="h-8 w-8" />StudySquare</Link>
      <main className="pl-card">
        <span className="pl-ck" aria-hidden="true"><Kana pose={w.pose} size={112} /></span>
        <div role="status">
          <h1>{w.title}</h1>
          <p className="pl-body">{w.body}</p>
        </div>
        {next.length > 0 && (
          <div className="pl-next">
            <DayTiles sessions={next} today={today} size={84} />
          </div>
        )}
        <div className="pl-acts">
          {state === 'paid' && (
            <>
              <Link className="pl-go" href={first?.href ?? '/practice'}>
                {first ? (first.kind === 'check' || first.kind === 'mix' ? first.title : 'Start the first one') : 'Make a quiz'}
                <ArrowRight aria-hidden="true" />
              </Link>
              <Link className="pl-lnk" href="/dashboard">Go to Home</Link>
            </>
          )}
          {state === 'stopped' && (
            <>
              {user ? <button type="button" className="pl-go" onClick={() => openPaywall('plan')}>Try again</button> : <Link className="pl-go" href="/login">Sign in</Link>}
              <Link className="pl-lnk" href="/dashboard">Go to Home</Link>
            </>
          )}
          {state === 'waiting' && (
            <>
              <button type="button" className="pl-go" onClick={again}>Check now</button>
              <Link className="pl-lnk" href="/dashboard">Go to Home</Link>
            </>
          )}
          {state === 'signedOut' && <Link className="pl-go" href="/login">Sign in</Link>}
        </div>
        {(state === 'waiting' || state === 'stopped') && reference && <p className="pl-fine">Payment reference: <span className="pl-ref">{reference.replace(/^sub_[0-9a-f-]{36}_/i, '')}</span></p>}
      </main>
    </div>
  )
}
