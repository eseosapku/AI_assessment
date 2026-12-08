/**
 * Asking each student once for their class and curriculum (owner, 2026-12-08).
 *
 * Practice, Settings and Gap Maps now follow the saved class and curriculum,
 * and every existing account has `users.curriculum = NULL`. Without a question
 * the pages would quietly guess, and a student would not know why their books
 * changed. So the shell asks, once, in Kana's voice, with the likely class
 * already chosen: confirming is one tap.
 *
 * This file is the plain logic and a tiny shared store, with no React in it:
 * - `shouldPromptForClass`: who is asked, and when;
 * - `classPromptAllowedOn`: where it may appear;
 * - the snooze, kept in sessionStorage ("Not now" lasts the session);
 * - the hold on the product tours: the prompt comes before any tour, and never
 *   lands on top of one that is already open.
 */

/** sessionStorage key for "Not now". */
export const CLASS_PROMPT_SNOOZE_KEY = 'ss-class-prompt-snoozed'

/**
 * "Not now" lasts until the next session. sessionStorage ends with the tab; a
 * phone keeps a tab alive for days, so a snooze also ends after half a day.
 */
export const CLASS_PROMPT_SNOOZE_MS = 12 * 60 * 60 * 1000

type PromptUser = { role?: string; curriculum?: number | null; educationLevel?: string } | null

/**
 * True for a student whose curriculum has never been chosen (null, or absent on a
 * session saved before the field existed) and who hasn't said "Not now" in this
 * session. Never a teacher, never once a curriculum is set (0, REB, counts), and
 * never a university student, whose Settings has a course and a year instead.
 */
export function shouldPromptForClass(user: PromptUser, snoozedUntil: number | null, now: number): boolean {
  if (!user || user.role !== 'student') return false
  if (user.educationLevel === 'university') return false
  if (user.curriculum != null) return false
  if (snoozedUntil != null && now < snoozedUntil) return false
  return true
}

/** Pages it never covers: a quiz being sat, and Settings, which has the Class section itself. */
const NEVER_ON = ['/assessment', '/settings']

/** Whether the prompt may appear on this page. Whole path segments only; query and hash are ignored. */
export function classPromptAllowedOn(pathname: string): boolean {
  const path = String(pathname ?? '').split(/[?#]/)[0]
  return !NEVER_ON.some((p) => path === p || path.startsWith(`${p}/`))
}

/** When a "Not now" given at `now` runs out. */
export function snoozeUntil(now: number): number {
  return now + CLASS_PROMPT_SNOOZE_MS
}

/** A stored snooze: a real, positive time, or nothing. */
export function parseSnooze(raw: string | null): number | null {
  if (raw == null || raw.trim() === '') return null
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 ? n : null
}

type ReadStore = Pick<Storage, 'getItem'>
type WriteStore = Pick<Storage, 'setItem'>

function session(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage
  } catch {
    return null
  }
}

/** The snooze in this tab's session, if any. Storage that is blocked counts as no snooze. */
export function readSnooze(store: ReadStore | null = session()): number | null {
  if (!store) return null
  try {
    return parseSnooze(store.getItem(CLASS_PROMPT_SNOOZE_KEY))
  } catch {
    return null
  }
}

/** Keep "Not now" for the session. Blocked storage only means the snooze lasts this page. */
export function writeSnooze(until: number, store: WriteStore | null = session()): void {
  if (!store) return
  try {
    store.setItem(CLASS_PROMPT_SNOOZE_KEY, String(until))
  } catch {
    /* the component still remembers it for as long as it is mounted */
  }
}

// ── the hold on the product tours ─────────────────────────────────────────
//
// One shared flag each way, read through useSyncExternalStore:
// - the prompt holds the tours while it waits to be answered, and while its
//   confirmation shows. A tour that would open waits, and opens once released.
// - a tour says when it is open. The prompt waits for it to close, so it never
//   lands on top of one.

let held = false
let openTours = 0
const listeners = new Set<() => void>()

function tell() {
  for (const fn of Array.from(listeners)) fn()
}

/** Listen for either flag changing. Returns the way to stop listening. */
export function subscribeClassPrompt(fn: () => void): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

/** The prompt holds the tours (true) or lets them go (false). */
export function holdTours(on: boolean): void {
  if (held === on) return
  held = on
  tell()
}

/** Whether a tour must wait for the prompt. */
export function toursHeld(): boolean {
  return held
}

/** A tour has opened. Call what this returns when it closes; calling it twice is harmless. */
export function tourOpened(): () => void {
  openTours += 1
  if (openTours === 1) tell()
  let closed = false
  return () => {
    if (closed) return
    closed = true
    openTours = Math.max(0, openTours - 1)
    if (openTours === 0) tell()
  }
}

/** Whether a tour is on screen. */
export function tourIsOpen(): boolean {
  return openTours > 0
}
