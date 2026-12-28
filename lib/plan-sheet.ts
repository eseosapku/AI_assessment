/** What the plan sheet says, for where the student is. Pure, so every case is tested. */
import { FREE_ASSESSMENT_LIMIT, type SubscriptionSnapshot } from '@/lib/subscription'
import { longDay } from '@/lib/study-days'

export type PaywallReason = 'assessment' | 'study' | 'plan'

const NUM = ['no', 'one', 'two', 'three']
const word = (n: number) => NUM[n] ?? String(n)

/** What is still free, in a line; null when nothing is. */
export function freeLeft(s: SubscriptionSnapshot): string | null {
  if (s.isSubscribed) return null
  const quizzes = s.freeAssessmentsRemaining
  const parts = [
    quizzes > 0 ? `${word(quizzes)} quiz${quizzes === 1 ? '' : 'zes'}` : null,
    s.freeLesson === 'available' ? 'a full lesson' : null,
  ].filter(Boolean)
  return parts.length ? parts.join(' and ') : null
}

export interface SheetWords {
  title: string
  sub: string
  /** A free lesson still open: the sheet offers the way back to it. */
  openLessonId: string | null
  /** The free lesson is still to come: the sheet offers the way to it. */
  pickLesson?: boolean
}

export function sheetWords(s: SubscriptionSnapshot, reason: PaywallReason, topic?: string | null): SheetWords {
  const about = topic?.trim() ? topic.trim() : null
  const left = freeLeft(s)
  const openLessonId = s.freeLessonId && !s.freeLessonDone ? s.freeLessonId : null

  if (s.status !== 'free' && s.expiresAt) {
    const ended = longDay(new Date(s.expiresAt).toISOString().slice(0, 10))
    return { title: `Your subscription ended on ${ended}`, sub: 'Everything you made is still here. Pick up where you stopped.', openLessonId: null }
  }
  if (reason === 'study') {
    if (s.readyLevel) return { title: 'Your free lesson is waiting', sub: about ? `A lesson on ${about} needs a subscription. The ready lessons for your class have one free.` : 'Learning from your own topics and notes needs a subscription. The ready lessons for your class have one free.', openLessonId: null, pickLesson: true }
    if (openLessonId) return { title: 'Your free lesson is still open', sub: about ? `Finish it whenever you like. A lesson on ${about} needs a subscription.` : 'Finish it whenever you like. The next one needs a subscription.', openLessonId }
    return { title: 'That was your free lesson', sub: about ? `Kana can teach you ${about} next.` : 'Here’s what Kana would teach you next.', openLessonId: null }
  }
  if (reason === 'assessment' && s.freeAssessmentsRemaining === 0)
    return { title: `You’ve used your ${word(FREE_ASSESSMENT_LIMIT)} free quizzes`, sub: about ? `The next one is ${about}.` : 'Here’s what comes next for you.', openLessonId: null }
  return {
    title: 'Everything, for 30 days',
    sub: left ? `You still have ${left} free, so there’s no rush.` : 'Here’s what comes next for you.',
    openLessonId: null,
  }
}
