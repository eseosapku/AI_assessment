import { readyLevelFor, type ReadyLevel } from '@/lib/ready'

export const FREE_ASSESSMENT_LIMIT = 2

/** How many full lessons with Kana a student gets before paying. */
export const FREE_LESSON_LIMIT = 1

/**
 * What the free lesson may cost. Each question to Kana is a paid model call of
 * a few cents and each step about eighteen, so without these one free lesson is
 * a free tutor for ever. Questions run out first and the lesson itself carries
 * on to its end; the higher number is the stop for anything else.
 */
export const FREE_LESSON_QUESTIONS = 15
export const FREE_LESSON_MESSAGE_LIMIT = 60
export const FREE_LESSON_STEPS = 4

/** A lesson a student deleted before paying: gone from every list, still counted as their free one. */
export const REMOVED_LESSON_STATUS = 'removed'

/**
 * Where the free lesson stands: not started; started and still theirs to work
 * through; or behind them (a second one exists, or they deleted it).
 */
export type FreeLessonState = 'available' | 'open' | 'used'

export type SubscriptionStatus = 'free' | 'active' | 'expired' | 'cancelled'

export type SubscriptionUser = {
  id: string
  role?: string | null
  subscription_status?: string | null
  free_assessments_used?: number | null
  subscription_started_at?: string | null
  subscription_expires_at?: string | null
  email?: string | null
  /** LearnSpaces ever started, deleted ones included. */
  lessons_started?: number | string | null
  first_lesson_id?: string | null
  first_lesson_status?: string | null
  class?: string | null
  country?: string | null
  curriculum?: number | null
  education_level?: string | null
}

export type SubscriptionSnapshot = {
  isSubscribed: boolean
  freeAssessmentsUsed: number
  freeAssessmentsRemaining: number
  canGenerateAssessment: boolean
  /** May start a new lesson on anything. */
  canStartStudyPlan: boolean
  /** May keep working in a lesson already started. */
  canUseLesson: boolean
  freeLesson: FreeLessonState
  /** The free lesson, while it is still theirs to open. */
  freeLessonId: string | null
  freeLessonDone: boolean
  /** Their free lesson is one of the ready-made ones for this level, and is still to come. Null: they pick their own. */
  readyLevel: ReadyLevel | null
  status: SubscriptionStatus
  expiresAt: string | null
}

export function normalizeSubscriptionStatus(value: unknown): SubscriptionStatus {
  const s = String(value ?? 'free').toLowerCase()
  if (s === 'active' || s === 'expired' || s === 'cancelled') return s
  return 'free'
}

export function isTeacherExempt(user: Pick<SubscriptionUser, 'role'> | null | undefined): boolean {
  return String(user?.role ?? '').toLowerCase() === 'teacher'
}

export function isSubscriptionActive(user: SubscriptionUser | null | undefined, now = Date.now()): boolean {
  if (!user) return false
  if (isTeacherExempt(user)) return true
  const status = normalizeSubscriptionStatus(user.subscription_status)
  if (status !== 'active') return false
  const exp = user.subscription_expires_at ? new Date(user.subscription_expires_at).getTime() : null
  if (Number.isFinite(exp) && exp! < now) return false
  return true
}

export function freeLessonState(user: SubscriptionUser): FreeLessonState {
  const started = Math.max(0, Number(user.lessons_started) || 0)
  if (started < FREE_LESSON_LIMIT) return 'available'
  if (started > FREE_LESSON_LIMIT || user.first_lesson_status === REMOVED_LESSON_STATUS) return 'used'
  return 'open'
}

export function buildSubscriptionSnapshot(user: SubscriptionUser | null | undefined): SubscriptionSnapshot {
  if (!user || isTeacherExempt(user)) {
    return {
      isSubscribed: true,
      freeAssessmentsUsed: 0,
      freeAssessmentsRemaining: FREE_ASSESSMENT_LIMIT,
      canGenerateAssessment: true,
      canStartStudyPlan: true,
      canUseLesson: true,
      freeLesson: 'available',
      freeLessonId: null,
      freeLessonDone: false,
      readyLevel: null,
      status: 'active',
      expiresAt: null,
    }
  }

  const used = Math.max(0, Number(user.free_assessments_used) || 0)
  const subscribed = isSubscriptionActive(user)
  const remaining = Math.max(0, FREE_ASSESSMENT_LIMIT - used)
  const status = normalizeSubscriptionStatus(user.subscription_status)
  const freeLesson = freeLessonState(user)
  const readyLevel = !subscribed && freeLesson === 'available' ? readyLevelFor(user) : null

  return {
    isSubscribed: subscribed,
    freeAssessmentsUsed: used,
    freeAssessmentsRemaining: subscribed ? FREE_ASSESSMENT_LIMIT : remaining,
    canGenerateAssessment: subscribed || used < FREE_ASSESSMENT_LIMIT,
    canStartStudyPlan: subscribed || (freeLesson === 'available' && !readyLevel),
    canUseLesson: subscribed || freeLesson !== 'used',
    freeLesson,
    freeLessonId: freeLesson === 'open' && user.first_lesson_id ? String(user.first_lesson_id) : null,
    freeLessonDone: freeLesson === 'used' || (freeLesson === 'open' && user.first_lesson_status === 'completed'),
    readyLevel,
    status: subscribed ? 'active' : status,
    expiresAt: user.subscription_expires_at ?? null,
  }
}

export function isPaymentRequiredResponse(status: number, data: { code?: string } | null | undefined): boolean {
  return status === 402 || data?.code === 'PAYMENT_REQUIRED'
}

export function subscriptionBlockedMessage(kind: 'assessment' | 'study'): string {
  if (kind === 'assessment') {
    return 'You have used your two free quizzes. Subscribe to make more.'
  }
  return 'You have had your free lesson. Subscribe to start more.'
}
