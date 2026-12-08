/**
 * The student Settings page's rules, kept pure: its sections in order, which
 * of them an account has, what the email row offers, the password's state,
 * the subscription's line, the class a new country starts on, the subjects
 * and the focus. Tested in model.test.ts; the page reads them.
 */
import { examPrepAvailable, normalizeCountry } from '@/lib/countries'
import type { FocusId } from '@/lib/onboarding'
import { FREE_ASSESSMENT_LIMIT, type SubscriptionSnapshot } from '@/lib/subscription'
import { defaultClassFor, type ClassChoice } from '@/lib/student-class'
import { nearestWithBooks, schoolYear, type CountryClass } from '@/components/practice/classChoice'

// ── sections ────────────────────────────────────────────────────────────────

export type SectionKey = 'profile' | 'class' | 'study' | 'appearance' | 'access' | 'help' | 'plan' | 'password'

/** The approved order. Sign out comes after them, on its own. */
export const SECTIONS: { key: SectionKey; title: string }[] = [
  { key: 'profile', title: 'Profile' },
  { key: 'class', title: 'Class' },
  { key: 'study', title: 'Study' },
  { key: 'appearance', title: 'Appearance' },
  { key: 'access', title: 'Accessibility' },
  { key: 'help', title: 'Help' },
  { key: 'plan', title: 'Subscription' },
  { key: 'password', title: 'Password' },
]
export const SIGN_OUT = 'Sign out'

export const sectionTitle = (k: SectionKey) => SECTIONS.find((s) => s.key === k)?.title ?? k

type Account = { email?: string | null; authProvider?: string | null }

/** A Google-only account has no password of its own (its hash is random), so there is none to change. */
export const hasPassword = (u: Account) => u.authProvider !== 'google'

/** Only what the account has. */
export function visibleSections(u: Account) {
  return SECTIONS.filter((s) => s.key !== 'password' || hasPassword(u))
}

// ── email ───────────────────────────────────────────────────────────────────

/**
 * - show: the email, read-only.
 * - google: Google manages it; nothing to type.
 * - add: none yet; it can be added with the current password (the server asks for it).
 */
export function emailMode(u: Account): 'show' | 'google' | 'add' {
  if (u.authProvider === 'google') return 'google'
  return u.email ? 'show' : 'add'
}

export const isEmail = (v: string) => /^\S+@\S+\.\S+$/.test(v.trim())

// ── password ────────────────────────────────────────────────────────────────

export function passwordCheck(p: { cur: string; nw: string; cf: string }): { ready: boolean; hint: string } {
  const ready = !!p.cur && p.nw.length >= 6 && p.nw === p.cf
  if (p.nw && p.cf && p.nw !== p.cf) return { ready, hint: 'The new passwords don’t match yet.' }
  if (p.nw && p.nw.length < 6) return { ready, hint: 'At least 6 characters.' }
  return { ready, hint: ready ? 'Ready to change.' : '' }
}

// ── subscription ────────────────────────────────────────────────────────────

const day = (iso: string | null) => {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

export type PlanLine = { title: string; help: string; state: 'active' | 'free' | 'ended' | 'checking' }

/** The real state from useSubscription, in a line. */
export function planLine(s: SubscriptionSnapshot, loading: boolean): PlanLine {
  if (loading) return { title: 'Your plan', help: 'Checking your plan…', state: 'checking' }
  if (s.isSubscribed) {
    const until = day(s.expiresAt)
    return { title: 'StudySquare', help: until ? `Your subscription is on. It runs until ${until}.` : 'Your subscription is on.', state: 'active' }
  }
  const more = 'Subscribe for as many as you like, plus study plans.'
  if (s.status === 'expired' || s.status === 'cancelled') {
    const ended = day(s.expiresAt)
    return { title: 'Your subscription ended', help: `${ended ? `It ended on ${ended}. ` : ''}Subscribe again for as many quizzes as you like, plus study plans.`, state: 'ended' }
  }
  const left = s.freeAssessmentsRemaining
  return {
    title: 'Free plan',
    help: left > 0 ? `${left} of your ${FREE_ASSESSMENT_LIMIT} free quizzes left. ${more}` : `You’ve used your ${FREE_ASSESSMENT_LIMIT} free quizzes. ${more}`,
    state: 'free',
  }
}

// ── class ───────────────────────────────────────────────────────────────────

/** The school year (1 to 12) named the way the country names it: P4, JSS2, SS1; elsewhere Grade 10. */
export function yearName(country: string | null | undefined, year: number): string {
  if (normalizeCountry(country) !== 'NG') return `Grade ${year}`
  if (year <= 6) return `P${year}`
  if (year <= 9) return `JSS${year - 6}`
  return `SS${year - 9}`
}

/**
 * A new country: the same school year in its own naming, on its own curriculum (Nigeria NERDC, Rwanda REB,
 * elsewhere Cambridge). With the country's classes in hand, a year without books moves to the nearest one with books.
 */
export function classInCountry(className: string, country: string, list: CountryClass[] | null): ClassChoice {
  const curriculum = defaultClassFor({ country, curriculum: null }).curriculum
  const name = yearName(country, schoolYear(className) ?? 10)
  if (!list) return { className: name, curriculum }
  const here = list.find((k) => k.name.toLowerCase() === name.toLowerCase())
  if (here && here.books.some((b) => b.curriculum === curriculum)) return { className: here.name, curriculum }
  return { className: nearestWithBooks(list, name, curriculum) ?? name, curriculum }
}

/**
 * What Undo sends to put the profile back exactly as it was: the stored class (left out when empty, which
 * the server refuses) and the stored curriculum, null included. The country too, when it changed.
 */
export function profileUndo(
  before: { class?: string | null; curriculum?: number | null; country?: string | null },
  withCountry = false,
): { className?: string; curriculum: number | null; country?: string } {
  const cls = String(before.class ?? '').trim()
  return {
    ...(cls ? { className: cls } : {}),
    curriculum: typeof before.curriculum === 'number' ? before.curriculum : null,
    ...(withCountry && before.country ? { country: before.country } : {}),
  }
}

// ── subjects ────────────────────────────────────────────────────────────────

const low = (s: string) => s.trim().toLowerCase()

/**
 * Whether a profile entry stands for this class subject: the same name, or loosely ("English Studies" for English),
 * as Practice's chips match. An entry that is exactly another of the class's subjects is that one's only:
 * "Mathematics" is not Further Mathematics.
 */
function standsFor(entry: string, subject: string, all: readonly string[]): boolean {
  const m = low(entry)
  const k = low(subject)
  if (!m) return false
  if (m === k) return true
  if (all.some((a) => low(a) === m)) return false
  return k.includes(m) || m.includes(k)
}

/** Whether a class subject is on the profile. `all`: the class's subjects. */
export function isChosen(subject: string, profile: readonly string[], all: readonly string[] = []): boolean {
  return profile.some((p) => standsFor(p, subject, all))
}

/** Take a subject off (with every profile entry that stands for it), or put it on at the end. */
export function toggleSubject(profile: readonly string[], subject: string, all: readonly string[] = []): string[] {
  if (!isChosen(subject, profile, all)) return [...profile, subject]
  return profile.filter((p) => !standsFor(p, subject, all))
}

// ── focus ───────────────────────────────────────────────────────────────────

export type FocusOption = { id: FocusId; title: string; help: string }

const FOCI: FocusOption[] = [
  { id: 'grades', title: 'Boost grades', help: 'Home leads with your gaps' },
  { id: 'exams', title: 'National exams', help: 'Home leads with exam practice' },
  { id: 'explore', title: 'Explore and learn', help: 'Home leads with new topics' },
]

/** National exams only where they are live (Nigeria: WAEC and JAMB). */
export const focusOptions = (country: string | null | undefined) => FOCI.filter((f) => f.id !== 'exams' || examPrepAvailable(normalizeCountry(country)))
