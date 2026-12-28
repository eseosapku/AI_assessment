import { db } from '@/lib/db'
import {
  buildSubscriptionSnapshot,
  FREE_ASSESSMENT_LIMIT,
  FREE_LESSON_MESSAGE_LIMIT,
  FREE_LESSON_QUESTIONS,
  isSubscriptionActive,
  isTeacherExempt,
  type SubscriptionSnapshot,
  type SubscriptionUser,
} from '@/lib/subscription'
import { convertUsd, roundForCurrency } from '@/lib/fx-rates'
import {
  fixedLocalAmount,
  isSupportedCheckoutCurrency,
  usdSubscriptionAmount,
  type SubscriptionCurrency,
} from '@/lib/subscription-pricing'
import {
  checkSubscriptionPayment,
  isPaidFlutterwaveStatus,
  userIdFromTxRef,
  type FlutterwaveTransaction,
  type RecordedCheckout,
  type SubscriptionQuote,
} from '@/lib/subscription-payment'

export async function fetchSubscriptionUser(userId: string): Promise<SubscriptionUser | null> {
  const result = await db.query<SubscriptionUser>(
    `SELECT u.id, u.role, u.email, u.subscription_status, u.free_assessments_used,
            u.subscription_started_at, u.subscription_expires_at,
            u.class, u.country, u.curriculum, u.education_level,
            lessons.lessons_started, lessons.first_lesson_id, lessons.first_lesson_status
     FROM users u
     LEFT JOIN LATERAL (
       SELECT COUNT(*)::int AS lessons_started,
              (array_agg(l.id ORDER BY l.created_at))[1] AS first_lesson_id,
              (array_agg(l.status ORDER BY l.created_at))[1] AS first_lesson_status
         FROM learnspaces l
        WHERE l.user_id = u.id
     ) lessons ON TRUE
     WHERE u.id = $1
     LIMIT 1`,
    [userId],
  )
  return result.rows[0] ?? null
}

export async function getSubscriptionSnapshot(userId: string): Promise<SubscriptionSnapshot | null> {
  const user = await fetchSubscriptionUser(userId)
  if (!user) return null
  return buildSubscriptionSnapshot(user)
}

export type SubscriptionGateResult =
  | { allowed: true; snapshot: SubscriptionSnapshot }
  | { allowed: false; snapshot: SubscriptionSnapshot; reason: 'assessment' | 'study'; /** Only their own questions are used up: the lesson goes on. */ asked?: boolean }

/**
 * May this student do this?
 *
 * - assessment: make a quiz (two are free)
 * - study: start a lesson on anything (one is free, where there are no ready-made ones for their class)
 * - ready: start one of the ready-made lessons as the free one
 * - lesson: keep going inside a lesson already started, so the free one can be
 *   finished. It has a ceiling on how much can be said in it.
 * - ask: put a question of their own to Kana in that lesson. These run out first,
 *   and the lesson still goes on to its end.
 */
export async function assertSubscriptionAccess(
  userId: string,
  action: 'assessment' | 'study' | 'ready' | 'lesson' | 'ask',
): Promise<SubscriptionGateResult> {
  const user = await fetchSubscriptionUser(userId)
  if (!user) {
    const snapshot = buildSubscriptionSnapshot(null)
    return { allowed: false, snapshot, reason: action === 'assessment' ? 'assessment' : 'study' }
  }

  const snapshot = buildSubscriptionSnapshot(user)
  if (isTeacherExempt(user)) return { allowed: true, snapshot }

  if (action === 'assessment') {
    if (snapshot.canGenerateAssessment) return { allowed: true, snapshot }
    return { allowed: false, snapshot, reason: 'assessment' }
  }

  if (action === 'lesson' || action === 'ask') {
    if (snapshot.isSubscribed) return { allowed: true, snapshot }
    const said = snapshot.canUseLesson ? await saidIn(snapshot.freeLessonId) : Infinity
    if (said < (action === 'ask' ? FREE_LESSON_QUESTIONS : FREE_LESSON_MESSAGE_LIMIT)) return { allowed: true, snapshot }
    return { allowed: false, snapshot, reason: 'study', ...(action === 'ask' && said < FREE_LESSON_MESSAGE_LIMIT ? { asked: true } : {}) }
  }

  if (snapshot.canStartStudyPlan || (action === 'ready' && snapshot.readyLevel)) return { allowed: true, snapshot }
  return { allowed: false, snapshot, reason: 'study' }
}

async function saidIn(lessonId: string | null): Promise<number> {
  if (!lessonId) return 0
  const { rows } = await db.query<{ said: number | string }>(
    `SELECT COUNT(*)::int AS said FROM learnspace_messages WHERE learnspace_id = $1 AND role = 'user'`,
    [lessonId],
  )
  return Number(rows[0]?.said ?? 0)
}

export function subscriptionPaywallBody(gate: Extract<SubscriptionGateResult, { allowed: false }>) {
  const message =
    gate.reason === 'assessment'
      ? 'You have used your two free quizzes. Subscribe to make more.'
      : gate.asked
      ? 'Those are all the questions your free lesson comes with. You can still finish the lesson, or subscribe to ask as many as you like.'
      : gate.snapshot.readyLevel
      ? 'Your free lesson is one of Kana’s ready lessons. Subscribe to learn anything you choose.'
      : 'You have had your free lesson. Subscribe to start more.'
  return {
    error: message,
    code: 'PAYMENT_REQUIRED' as const,
    reason: gate.reason,
    subscription: gate.snapshot,
  }
}

export async function incrementFreeAssessmentUsage(userId: string): Promise<void> {
  // Do the check and increment in one statement. Two completed generations
  // must not both read the same old count and overwrite each other.
  await db.query(
    `UPDATE users
        SET free_assessments_used = LEAST(COALESCE(free_assessments_used, 0) + 1, $2),
            updated_at = NOW()
      WHERE id = $1
        AND LOWER(COALESCE(role, '')) <> 'teacher'
        AND NOT (
          LOWER(COALESCE(subscription_status, 'free')) = 'active'
          AND (subscription_expires_at IS NULL OR subscription_expires_at > NOW())
        )
        AND COALESCE(free_assessments_used, 0) < $2`,
    [userId, FREE_ASSESSMENT_LIMIT],
  )
}

/** The monthly price the server charges in `currency`. Never taken from the request. */
export async function quoteSubscription(currency: SubscriptionCurrency): Promise<SubscriptionQuote> {
  const fixedCurrency = (process.env.FLW_SUBSCRIPTION_CURRENCY ?? '').toUpperCase()
  const fixedAmount = process.env.FLW_SUBSCRIPTION_AMOUNT ? Number(process.env.FLW_SUBSCRIPTION_AMOUNT) : null
  const amountUsd = usdSubscriptionAmount()

  const fixedLocal = fixedLocalAmount(currency)
  if (fixedLocal != null) return { amount: roundForCurrency(fixedLocal, currency), currency, converted: false }
  if (fixedAmount != null && currency === fixedCurrency) {
    return { amount: roundForCurrency(fixedAmount, currency), currency, converted: false }
  }
  if (currency === 'USD') return { amount: roundForCurrency(amountUsd, currency), currency, converted: false }
  return { amount: roundForCurrency(await convertUsd(amountUsd, currency), currency), currency, converted: true }
}

export async function recordCheckout(
  txRef: string,
  userId: string,
  quote: SubscriptionQuote,
  referral?: { id: string; baseAmount: number; discountPercentage: number } | null,
): Promise<void> {
  await db.query(
    `INSERT INTO subscription_checkouts
       (tx_ref, user_id, amount, currency, base_amount, discount_percentage, referral_code_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      txRef,
      userId,
      quote.amount,
      quote.currency,
      referral?.baseAmount ?? quote.amount,
      referral?.discountPercentage ?? null,
      referral?.id ?? null,
    ],
  )
}

export async function findCheckout(txRef: string | undefined | null): Promise<RecordedCheckout | null> {
  const ref = String(txRef ?? '').trim()
  if (!ref) return null
  const { rows } = await db.query<{
    user_id: string
    amount: string | number
    currency: string
    base_amount: string | number | null
    discount_percentage: string | number | null
    referral_code_id: string | null
  }>(
    `SELECT user_id, amount, currency, base_amount, discount_percentage, referral_code_id
       FROM subscription_checkouts WHERE tx_ref = $1 LIMIT 1`,
    [ref],
  )
  const row = rows[0]
  return row
    ? {
        userId: String(row.user_id),
        amount: Number(row.amount),
        currency: String(row.currency),
        baseAmount: row.base_amount == null ? null : Number(row.base_amount),
        discountPercentage: row.discount_percentage == null ? null : Number(row.discount_percentage),
        referralCodeId: row.referral_code_id ? String(row.referral_code_id) : null,
      }
    : null
}

export async function userIdForEmail(email: string | undefined | null): Promise<string | null> {
  const value = String(email ?? '').trim()
  if (!value) return null
  const { rows } = await db.query<{ id: string }>(`SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`, [value])
  return rows[0]?.id ? String(rows[0].id) : null
}

/** A fallback price for charges with no recorded checkout, or null for an unsupported currency. */
export async function fallbackQuoteFor(currency: string | undefined | null): Promise<SubscriptionQuote | null> {
  const code = String(currency ?? '').toUpperCase()
  return isSupportedCheckoutCurrency(code) ? quoteSubscription(code) : null
}

/**
 * Check a transaction Flutterwave reported as paid, then spend it. Shared by
 * /verify (which names the account asking) and the webhook (which does not).
 */
export async function settleSubscriptionPayment(
  txn: FlutterwaveTransaction | null,
  claimedUserId?: string | null,
): Promise<{ ok: true; userId: string; transactionId: string; applied: boolean } | { ok: false; status: number; error: string }> {
  if (!txn || !isPaidFlutterwaveStatus(txn.status)) {
    return { ok: false, status: 402, error: 'Payment not confirmed.' }
  }
  const checkout = await findCheckout(txn.txRef)
  const fallbackQuote = checkout ? null : await fallbackQuoteFor(txn.currency)
  const needsEmail = !checkout && !userIdFromTxRef(txn.txRef) && !txn.metaUserId
  const emailUserId = needsEmail ? await userIdForEmail(txn.customerEmail) : null

  const check = checkSubscriptionPayment(txn, { claimedUserId, checkout, fallbackQuote, emailUserId })
  if (!check.ok) return check

  const result = await applySubscriptionPayment({
    userId: check.userId,
    transactionId: check.transactionId,
    txRef: txn.txRef,
    amount: txn.amount,
    currency: txn.currency,
    referralCodeId: checkout?.referralCodeId,
  })
  if (!result.ok) return result
  return { ok: true, userId: check.userId, transactionId: check.transactionId, applied: result.applied }
}

export type ApplyPaymentResult =
  | { ok: true; applied: boolean }
  | { ok: false; status: number; error: string }

/**
 * Spend one Flutterwave transaction on one account, once.
 *
 * The claim and the extension are one statement so a /verify and a webhook
 * for the same payment cannot both extend. Renewing early adds 30 days to
 * what is left instead of resetting the clock.
 */
export async function applySubscriptionPayment(params: {
  userId: string
  transactionId: string
  txRef?: string | null
  amount?: number | null
  currency?: string | null
  referralCodeId?: string | null
}): Promise<ApplyPaymentResult> {
  const update = await db.query<{ subscription_status: string }>(
    `WITH claimed AS (
       INSERT INTO subscription_payments (transaction_id, user_id, tx_ref, amount, currency)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (transaction_id) DO NOTHING
       RETURNING user_id
     )
     , activated AS (
       UPDATE users
        SET subscription_status = 'active',
            subscription_started_at = NOW(),
            subscription_expires_at = GREATEST(COALESCE(subscription_expires_at, NOW()), NOW()) + INTERVAL '30 days',
            flutterwave_ref = $1,
            updated_at = NOW()
      WHERE id = (SELECT user_id FROM claimed)
      RETURNING subscription_status
     ), recorded_referral AS (
       INSERT INTO referral_redemptions
         (referral_code_id, referred_user_id, transaction_id, amount_paid, currency)
       SELECT $6::uuid, $2::uuid, $1, $4, $5
         FROM claimed
        WHERE $6::uuid IS NOT NULL
       ON CONFLICT DO NOTHING
       RETURNING id
     )
     SELECT subscription_status FROM activated`,
    [
      params.transactionId,
      params.userId,
      params.txRef ?? null,
      params.amount ?? null,
      params.currency ?? null,
      params.referralCodeId ?? null,
    ],
  )
  if (update.rows[0]?.subscription_status === 'active') return { ok: true, applied: true }

  const prior = await db.query<{ user_id: string }>(
    `SELECT user_id FROM subscription_payments WHERE transaction_id = $1 LIMIT 1`,
    [params.transactionId],
  )
  const spentBy = prior.rows[0]?.user_id
  if (!spentBy) return { ok: false, status: 500, error: 'Activation failed' }
  if (String(spentBy).toLowerCase() !== params.userId.toLowerCase()) {
    return { ok: false, status: 409, error: 'This payment has already been used.' }
  }
  return { ok: true, applied: false }
}
