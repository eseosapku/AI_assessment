'use client'

import { useEffect, useMemo, useState } from 'react'
import { SquareMark } from '@/components/Brand'
import { Kana } from '@/components/studylab/kana/Kana'
import { verifyPayment } from '@/lib/flutterwave-client'
import { longDay } from '@/lib/study-days'
import { PayBox } from './PayBox'
import { usePay } from './usePay'
import '@/components/practice/practice.css'
import './plan.css'

type State = 'pay' | 'checking' | 'waiting' | 'paid'
const AGAIN_MS = 6000
const TRIES = 20

/** For the person who pays, who has never seen StudySquare: who asked, what it is, the price. */
export default function PayPage({ token, name, country, active, activeUntil }: { token: string | null; name: string; country: string | null; active: boolean; activeUntil: string | null }) {
  const who = useMemo(() => (token ? { payToken: token } : null), [token])
  const [state, setState] = useState<State>('pay')
  const [until, setUntil] = useState<string | null>(activeUntil)
  const [stopped, setStopped] = useState(false)
  const pay = usePay(who, country, !!token)
  const them = name || 'your student'

  // Back from Flutterwave with a reference: check it for this link's student.
  useEffect(() => {
    if (!who) return
    const params = new URLSearchParams(window.location.search)
    const txRef = params.get('tx_ref')
    const said = params.get('status')
    if (!txRef) return
    if (said && said !== 'successful' && said !== 'completed' && said !== 'pending') {
      setStopped(true)
      return
    }
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    setState('checking')
    const ask = async (n: number) => {
      try {
        const paid = await verifyPayment(who, txRef, params.get('transaction_id') ?? undefined)
        if (!live) return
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
  }, [who])

  const day = until ? longDay(new Date(until).toISOString().slice(0, 10)) : null
  const logo = <span className="pl-logo"><SquareMark className="h-8 w-8" />StudySquare</span>

  if (!token)
    return (
      <div className="pl pl-page">
        {logo}
        <main className="pl-card">
          <span className="pl-ck" aria-hidden="true"><Kana pose="concerned" size={112} /></span>
          <h1>This link has run out</h1>
          <p className="pl-body">Payment links work for 14 days. Ask for a new one: it’s in StudySquare, under Settings, then Subscription.</p>
        </main>
      </div>
    )

  if (state !== 'pay' || (active && !stopped))
    return (
      <div className="pl pl-page">
        {logo}
        <main className="pl-card">
          <span className="pl-ck" aria-hidden="true"><Kana pose={state === 'checking' || state === 'waiting' ? 'think' : 'celebrate'} size={112} /></span>
          <div role="status">
            {state === 'checking' ? (
              <><h1>Checking the payment</h1><p className="pl-body">This takes a few seconds.</p></>
            ) : state === 'waiting' ? (
              <><h1>The payment is on its way</h1><p className="pl-body">Mobile money can take a minute or two. You can close this page: {them}’s subscription opens by itself.</p></>
            ) : state === 'paid' ? (
              <><h1>Thank you</h1><p className="pl-body">{name || 'Your student'} has every quiz and every lesson{day ? ` until ${day}` : ''}. {pay.renews ? '' : 'Nothing more will be taken.'}</p></>
            ) : (
              <><h1>{name || 'This student'} already has a subscription</h1><p className="pl-body">{day ? `It runs until ${day}. ` : ''}There’s nothing to pay.</p></>
            )}
          </div>
        </main>
      </div>
    )

  return (
    <div className="pl pl-page">
      {logo}
      <main className="pl-sheet pl-still">
        <div className="pl-top">
          <span className="pl-kana" aria-hidden="true"><Kana pose="wave" size={74} /></span>
          <div>
            <h1>{name ? `${name} asked you to pay for StudySquare` : 'Pay for StudySquare'}</h1>
            <p>A study app for school exams, used on a phone or a computer.</p>
          </div>
        </div>
        <div className="pl-gives">
          <h2>What it does</h2>
          <ul className="pl-plain">
            <li><b>It finds what hasn’t been understood yet,</b> with quizzes on the school’s own syllabus.</li>
            <li><b>It teaches those chapters,</b> one step at a time, until they make sense.</li>
            <li><b>It brings them back</b> before the exams, so they aren’t forgotten.</li>
          </ul>
        </div>
        <PayBox pay={pay}>
          {stopped && !pay.starting && <p className="pl-err" role="alert">That payment didn’t finish. You can try again, or pay another way.</p>}
          {pay.local !== 'USD' && (
            <div className="pl-small">
              <button type="button" className="pl-lnk" onClick={() => pay.setUsd(!pay.usd)}>{pay.usd ? `Pay in ${pay.local} instead` : 'Pay in US dollars'}</button>
            </div>
          )}
        </PayBox>
      </main>
    </div>
  )
}
