/** Browser-side Flutterwave helpers — mirrors Brainink_afterskool/flutterwavePaymentService.ts */

export interface SubscriptionStatus {
  active: boolean
  expiresAt?: string
  lastPaymentId?: string
}

export interface InitiatePaymentResult {
  checkoutUrl: string
  paymentReference: string
}

function parseApiError(body: string, fallback: string): string {
  const trimmed = body.trim()
  if (!trimmed) return fallback
  try {
    const json = JSON.parse(trimmed) as { error?: unknown; message?: unknown }
    if (typeof json.error === 'string') return json.error
    if (typeof json.message === 'string') return json.message
  } catch {
    // plain text response
  }
  return trimmed
}

/** Who the payment is for: the signed-in student, or whoever's link this is. */
export type PaysFor = { userId: string } | { payToken: string }
const payerFields = (who: PaysFor) => ('payToken' in who ? { pay_token: who.payToken } : { user_id: who.userId })

export async function initiateSubscription(
  who: PaysFor,
  opts: { currency: string; method?: string | null; referralCode?: string | null },
): Promise<InitiatePaymentResult> {
  const payload: Record<string, unknown> = {
    ...payerFields(who),
    currency: opts.currency.toUpperCase(),
    method: opts.method ?? undefined,
    referral_code: opts.referralCode?.trim() || undefined,
  }

  const res = await fetch('/api/payments/flutterwave/initiate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    const body = await res.text()
    throw new Error(parseApiError(body, 'Couldn’t open the checkout. Try again.'))
  }
  return res.json()
}

export async function verifyPayment(
  who: PaysFor,
  reference: string,
  transactionId?: string,
): Promise<SubscriptionStatus> {
  const res = await fetch('/api/payments/flutterwave/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payerFields(who),
      reference,
      transaction_id: transactionId,
    }),
  })
  if (!res.ok) {
    const body = await res.text()
    throw new Error(parseApiError(body, 'Couldn’t check the payment. Try again in a minute.'))
  }
  return res.json()
}

export async function getSubscriptionStatus(userId: string): Promise<SubscriptionStatus> {
  const res = await fetch(`/api/subscription/status?user_id=${encodeURIComponent(userId)}`)
  if (!res.ok) {
    if (res.status === 404) return { active: false }
    throw new Error('Failed to fetch subscription status')
  }
  const data = await res.json()
  const snapshot = data?.data ?? data?.subscription
  return {
    active: Boolean(snapshot?.isSubscribed ?? data?.active),
    expiresAt: snapshot?.expiresAt ?? data?.expiresAt,
    lastPaymentId: data?.lastPaymentId,
  }
}
