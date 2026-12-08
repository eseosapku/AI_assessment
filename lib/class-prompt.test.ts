import { describe, it, expect, vi } from 'vitest'
import {
  CLASS_PROMPT_SNOOZE_KEY,
  CLASS_PROMPT_SNOOZE_MS,
  classPromptAllowedOn,
  holdTours,
  parseSnooze,
  readSnooze,
  shouldPromptForClass,
  snoozeUntil,
  subscribeClassPrompt,
  tourIsOpen,
  tourOpened,
  toursHeld,
  writeSnooze,
} from './class-prompt'

const NOW = Date.UTC(2026, 11, 8, 20, 0, 0)
const student = { role: 'student', curriculum: null }

describe('shouldPromptForClass', () => {
  it('asks a student whose curriculum was never chosen', () => {
    expect(shouldPromptForClass(student, null, NOW)).toBe(true)
    // A session saved before the field existed has no curriculum at all: still never chosen.
    expect(shouldPromptForClass({ role: 'student' }, null, NOW)).toBe(true)
    expect(shouldPromptForClass({ role: 'student', curriculum: undefined }, null, NOW)).toBe(true)
  })

  it('never asks a teacher', () => {
    expect(shouldPromptForClass({ role: 'teacher', curriculum: null }, null, NOW)).toBe(false)
    expect(shouldPromptForClass({ role: 'teacher' }, null, NOW)).toBe(false)
  })

  it('never asks once the curriculum is set', () => {
    // 0 is REB: a real choice, not "nothing".
    for (const curriculum of [0, 1, 2]) {
      expect(shouldPromptForClass({ role: 'student', curriculum }, null, NOW)).toBe(false)
    }
  })

  it('is quiet while snoozed, and asks again once the snooze runs out', () => {
    expect(shouldPromptForClass(student, NOW + 1, NOW)).toBe(false)
    expect(shouldPromptForClass(student, NOW + CLASS_PROMPT_SNOOZE_MS, NOW)).toBe(false)
    expect(shouldPromptForClass(student, NOW, NOW)).toBe(true)
    expect(shouldPromptForClass(student, NOW - 1, NOW)).toBe(true)
  })

  it('asks nobody who is signed out', () => {
    expect(shouldPromptForClass(null, null, NOW)).toBe(false)
  })

  it('never asks a university student: they have a course and a year, not a school class', () => {
    expect(shouldPromptForClass({ role: 'student', curriculum: null, educationLevel: 'university' }, null, NOW)).toBe(false)
    expect(shouldPromptForClass({ role: 'student', curriculum: null, educationLevel: 'school' }, null, NOW)).toBe(true)
  })
})

describe('classPromptAllowedOn', () => {
  it('shows on the student pages in the shell', () => {
    for (const p of ['/dashboard', '/practice', '/studylab', '/studylab/gap-map', '/progress', '/recall', '/results/abc', '/classrooms']) {
      expect(classPromptAllowedOn(p), p).toBe(true)
    }
  })

  it('never over a quiz, and never over Settings, which has the Class section itself', () => {
    for (const p of ['/assessment', '/assessment/123', '/settings', '/settings/', '/settings?k=class']) {
      expect(classPromptAllowedOn(p), p).toBe(false)
    }
  })

  it('matches whole segments only', () => {
    expect(classPromptAllowedOn('/settings-old')).toBe(true)
    expect(classPromptAllowedOn('/assessments')).toBe(true)
  })
})

describe('the snooze', () => {
  it('lasts the session, or half a day in a tab that stays open', () => {
    expect(CLASS_PROMPT_SNOOZE_MS).toBe(12 * 60 * 60 * 1000)
    expect(snoozeUntil(NOW)).toBe(NOW + CLASS_PROMPT_SNOOZE_MS)
    expect(shouldPromptForClass(student, snoozeUntil(NOW), NOW + 60_000)).toBe(false)
    expect(shouldPromptForClass(student, snoozeUntil(NOW), NOW + CLASS_PROMPT_SNOOZE_MS)).toBe(true)
  })

  it('reads only a real time back', () => {
    expect(parseSnooze(String(NOW))).toBe(NOW)
    for (const raw of [null, '', 'soon', '-5', '0', 'NaN', 'Infinity']) expect(parseSnooze(raw), String(raw)).toBe(null)
  })

  it('is kept in sessionStorage, and storage that throws is treated as no snooze', () => {
    const box = new Map<string, string>()
    const store = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) }
    writeSnooze(NOW + 5, store)
    expect(box.get(CLASS_PROMPT_SNOOZE_KEY)).toBe(String(NOW + 5))
    expect(readSnooze(store)).toBe(NOW + 5)

    const broken = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
    expect(readSnooze(broken)).toBe(null)
    expect(() => writeSnooze(NOW, broken)).not.toThrow()
    // No window (the server): nothing to read.
    expect(readSnooze()).toBe(null)
  })
})

describe('holding the tours back', () => {
  it('holds every tour while the prompt is waiting, and tells whoever listens', () => {
    const heard = vi.fn()
    const stop = subscribeClassPrompt(heard)
    expect(toursHeld()).toBe(false)
    holdTours(true)
    expect(toursHeld()).toBe(true)
    holdTours(true) // no change, no noise
    expect(heard).toHaveBeenCalledTimes(1)
    holdTours(false)
    expect(toursHeld()).toBe(false)
    expect(heard).toHaveBeenCalledTimes(2)
    stop()
    holdTours(true)
    expect(heard).toHaveBeenCalledTimes(2)
    holdTours(false)
  })

  it('knows a tour is open, so the prompt never lands on top of one', () => {
    const heard = vi.fn()
    const stop = subscribeClassPrompt(heard)
    expect(tourIsOpen()).toBe(false)
    const a = tourOpened()
    const b = tourOpened()
    expect(tourIsOpen()).toBe(true)
    a()
    a() // a second close of the same tour changes nothing
    expect(tourIsOpen()).toBe(true)
    b()
    expect(tourIsOpen()).toBe(false)
    expect(heard).toHaveBeenCalledTimes(2)
    stop()
  })
})
