'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { initiateSubscription, type PaysFor } from '@/lib/flutterwave-client'
import {
  currencyForCountry, formatSubscriptionPrice, getPaymentPlanForCurrency, renewsByItself, SUBSCRIPTION_RWF, SUBSCRIPTION_USD,
  type SubscriptionCurrency,
} from '@/lib/subscription-pricing'
import type { CountryCode } from '@/lib/countries'

type Discount = { code: string; discountPercentage: number; originalFormatted: string; formatted: string }

/** Where the payment result page finds what was being paid for when Flutterwave's address doesn't say. */
export const PENDING_USER = 'flw_pending_user_id'
export const PENDING_REF = 'flw_pending_tx_ref'

/** Price, way to pay and checkout, for the plan sheet and for a parent's payment page. */
export function usePay(who: PaysFor | null, country: CountryCode | string | null | undefined, open = true) {
  const local = useMemo(() => currencyForCountry(country as CountryCode | null), [country])
  const [usd, setUsd] = useState(false)
  const currency: SubscriptionCurrency = usd ? 'USD' : local
  const methods = useMemo(() => {
    const list = getPaymentPlanForCurrency(currency).methods
    // Mobile money first where there is any: it is what most students' families pay with.
    return [...list].sort((a, b) => Number(b.id === 'momo' || b.id === 'mpesa') - Number(a.id === 'momo' || a.id === 'mpesa'))
  }, [currency])
  const [picked, setPicked] = useState<string | null>(null)
  const method = methods.find((m) => m.id === picked)?.id ?? methods[0].id

  const [quote, setQuote] = useState<{ currency: string; formatted: string } | null>(null)
  const [quoteFailed, setQuoteFailed] = useState(false)
  const [tries, setTries] = useState(0)
  useEffect(() => {
    if (!open) return
    const ctrl = new AbortController()
    setQuoteFailed(false)
    fetch(`/api/subscription/pricing?currency=${currency}`, { cache: 'no-store', signal: ctrl.signal })
      .then(async (res) => {
        const json = await res.json()
        if (!res.ok) throw new Error('price')
        setQuote({ currency, formatted: String(json.formatted) })
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setQuoteFailed(true)
      })
    return () => ctrl.abort()
  }, [currency, open, tries])

  const [discount, setDiscount] = useState<Discount | null>(null)
  useEffect(() => setDiscount(null), [currency])
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Coming back from Flutterwave with the browser's Back button brings this page back as it was left.
  useEffect(() => {
    const back = (e: PageTransitionEvent) => {
      if (e.persisted) setStarting(false)
    }
    window.addEventListener('pageshow', back)
    return () => window.removeEventListener('pageshow', back)
  }, [])

  const known = quote?.currency === currency ? quote.formatted : null
  // The fixed prices are known without asking; a converted one is only ever the server's.
  const fallback = quoteFailed && (currency === 'USD' || currency === 'RWF') ? formatSubscriptionPrice(currency, SUBSCRIPTION_USD, currency === 'RWF' ? SUBSCRIPTION_RWF : SUBSCRIPTION_USD) : null
  const price = discount?.formatted ?? known ?? fallback

  const pay = useCallback(async () => {
    if (!who || starting) return
    setStarting(true)
    setError(null)
    try {
      const { checkoutUrl, paymentReference } = await initiateSubscription(who, { currency, method, referralCode: discount?.code })
      if ('userId' in who) {
        try {
          sessionStorage.setItem(PENDING_USER, who.userId)
          sessionStorage.setItem(PENDING_REF, paymentReference)
        } catch {
          /* the address Flutterwave comes back to carries the reference too */
        }
      }
      window.location.href = checkoutUrl
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t open the checkout. Try again.')
      setStarting(false)
    }
  }, [who, starting, currency, method, discount])

  const applyCode = useCallback(
    async (code: string): Promise<string | null> => {
      if (!who || !('userId' in who)) return 'Sign in to use a code.'
      try {
        const res = await fetch('/api/referrals/validate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user_id: who.userId, code, currency }),
        })
        const body = await res.json().catch(() => ({}))
        if (!res.ok) return body?.error || 'That code didn’t work.'
        setDiscount(body as Discount)
        return null
      } catch {
        return 'Couldn’t check the code. Try again.'
      }
    },
    [who, currency],
  )

  return {
    currency, local, usd, setUsd, methods, method, setMethod: setPicked,
    price, was: discount?.originalFormatted ?? null, discount, applyCode,
    priceFailed: quoteFailed && !price, retryPrice: () => setTries((t) => t + 1),
    renews: renewsByItself(currency), starting, error, setError, pay,
  }
}
export type Pay = ReturnType<typeof usePay>
