import { describe, expect, it } from 'vitest'
import { buildSubscriptionSnapshot } from '@/lib/subscription'
import {
  SECTIONS, SIGN_OUT, visibleSections, emailMode, hasPassword, passwordCheck, planLine, yearName, classInCountry,
  isChosen, toggleSubject, focusOptions, profileUndo, chainUndo, countryStep,
} from './model'

describe('sections', () => {
  it('are the approved ones, in order', () => {
    expect([...SECTIONS.map((s) => s.title), SIGN_OUT]).toEqual(['Profile', 'Class', 'Study', 'Appearance', 'Accessibility', 'Emails', 'Help', 'Subscription', 'Password', 'Sign out'])
  })
  it('show only what the account has: no Password for a Google-only account', () => {
    expect(visibleSections({ authProvider: 'google' }).map((s) => s.key)).not.toContain('password')
    expect(visibleSections({ authProvider: 'both' }).map((s) => s.key)).toContain('password')
    expect(visibleSections({}).map((s) => s.key)).toContain('password')
  })
})

describe('email', () => {
  it('is shown when there is one', () => expect(emailMode({ email: 'a@b.co' })).toBe('show'))
  it('can be added when there is none and the account has a password', () => {
    expect(emailMode({ email: null })).toBe('add')
    expect(emailMode({ email: '' })).toBe('add')
  })
  it('is managed by Google for Google accounts, with or without one', () => {
    expect(emailMode({ email: 'a@b.co', authProvider: 'google' })).toBe('google')
    expect(emailMode({ email: null, authProvider: 'google' })).toBe('google')
  })
  it('a linked account (both) still has a password', () => {
    expect(hasPassword({ authProvider: 'both' })).toBe(true)
    expect(hasPassword({ authProvider: 'google' })).toBe(false)
    expect(hasPassword({})).toBe(true)
  })
})

describe('password', () => {
  it('is ready with the current one, 6+ characters, and a match', () => {
    expect(passwordCheck({ cur: 'x', nw: 'abcdef', cf: 'abcdef' })).toEqual({ ready: true, hint: 'Ready to change.' })
  })
  it('says what is missing', () => {
    expect(passwordCheck({ cur: '', nw: '', cf: '' })).toEqual({ ready: false, hint: '' })
    expect(passwordCheck({ cur: 'x', nw: 'abc', cf: '' }).hint).toBe('At least 6 characters.')
    expect(passwordCheck({ cur: 'x', nw: 'abcdef', cf: 'abcdeg' }).hint).toBe('The new passwords don’t match yet.')
    expect(passwordCheck({ cur: '', nw: 'abcdef', cf: 'abcdef' }).ready).toBe(false)
  })
})

describe('subscription', () => {
  it('says how many free quizzes are left, with Subscribe', () => {
    const s = buildSubscriptionSnapshot({ id: 'u', role: 'student', free_assessments_used: 1 })
    expect(planLine(s, false)).toEqual({ title: 'No subscription yet', help: 'You still have one quiz and a full lesson free. A subscription opens every quiz and every lesson for 30 days.', state: 'free' })
    const none = buildSubscriptionSnapshot({ id: 'u', role: 'student', free_assessments_used: 2, lessons_started: 1 })
    expect(planLine(none, false).help).toBe('You’ve used the free quizzes and lesson. A subscription opens every one of them for 30 days.')
  })
  it('says when an active one runs until', () => {
    const s = buildSubscriptionSnapshot({ id: 'u', role: 'student', subscription_status: 'active', subscription_expires_at: '2027-01-12T10:00:00Z' })
    expect(planLine(s, false)).toEqual({ title: 'StudySquare', help: 'Every quiz and lesson is open until 12 Jan 2027.', state: 'active' })
  })
  it('says when it ended', () => {
    const s = buildSubscriptionSnapshot({ id: 'u', role: 'student', subscription_status: 'expired', subscription_expires_at: '2026-11-02T10:00:00Z', free_assessments_used: 2 })
    expect(planLine(s, false)).toEqual({ title: 'Your subscription ended', help: 'It ended on 2 Nov 2026. Everything you made is still here.', state: 'ended' })
  })
  it('waits while it is being checked', () => {
    expect(planLine(buildSubscriptionSnapshot(null), true).state).toBe('checking')
  })
})

describe('a new country keeps the school year', () => {
  it('names the year the way the country does', () => {
    expect(yearName('NG', 4)).toBe('P4')
    expect(yearName('NG', 8)).toBe('JSS2')
    expect(yearName('NG', 10)).toBe('SS1')
    expect(yearName('RW', 10)).toBe('Grade 10')
    expect(yearName('KE', 3)).toBe('Grade 3')
  })
  it('moves SS1 to Grade 10 in Rwanda, on the country’s own curriculum', () => {
    expect(classInCountry('SS1', 'RW', null)).toEqual({ className: 'Grade 10', curriculum: 0 })
    expect(classInCountry('Grade 7', 'NG', null)).toEqual({ className: 'JSS1', curriculum: 2 })
    expect(classInCountry('Grade 9', 'KE', null)).toEqual({ className: 'Grade 9', curriculum: 1 })
  })
  it('falls back to the nearest grade with books', () => {
    const list = [
      { id: 1, name: 'Grade 9', year: 9, books: [{ id: 1, name: 'Maths', curriculum: 0 }] },
      { id: 2, name: 'Grade 10', year: 10, books: [] },
    ]
    expect(classInCountry('SS1', 'RW', list)).toEqual({ className: 'Grade 9', curriculum: 0 })
  })
})

describe('subjects', () => {
  it('match the profile loosely, as Practice does', () => {
    expect(isChosen('Mathematics', ['mathematics'])).toBe(true)
    expect(isChosen('Further Mathematics', ['Mathematics'])).toBe(true)
    expect(isChosen('Physics', ['Biology'])).toBe(false)
  })
  it('come off with every profile entry that matches, and go on at the end', () => {
    expect(toggleSubject(['Biology', 'Physics', 'physics'], 'Physics')).toEqual(['Biology'])
    expect(toggleSubject(['Biology'], 'Chemistry')).toEqual(['Biology', 'Chemistry'])
  })
  it('keep an exact name to its own subject: Mathematics is not Further Mathematics', () => {
    const all = ['Mathematics', 'Further Mathematics', 'English']
    expect(isChosen('Further Mathematics', ['Mathematics'], all)).toBe(false)
    expect(isChosen('Mathematics', ['Mathematics'], all)).toBe(true)
    expect(isChosen('English', ['English Studies'], all)).toBe(true)
    expect(toggleSubject(['Mathematics', 'Further Mathematics'], 'Further Mathematics', all)).toEqual(['Mathematics'])
  })
})

describe('focus', () => {
  it('offers national exams only where they are live', () => {
    expect(focusOptions('NG').map((f) => f.id)).toEqual(['grades', 'exams', 'explore'])
    expect(focusOptions('RW').map((f) => f.id)).toEqual(['grades', 'explore'])
  })
})

describe('Undo goes back to where the changes started', () => {
  const start = { class: 'SS1', curriculum: null, country: 'NG' }
  it('keeps the first state over several country hops', () => {
    const first = chainUndo(null, start, true)
    expect(first).toEqual({ className: 'SS1', curriculum: null, country: 'NG' })
    // NG -> RW -> KE: the second hop starts from Rwanda, but Undo still goes back to Nigeria.
    const second = chainUndo(first, { class: 'Grade 10', curriculum: 0, country: 'RW' }, true)
    expect(second).toEqual({ className: 'SS1', curriculum: null, country: 'NG' })
  })
  it('keeps the first class over several class changes', () => {
    const first = chainUndo(null, start, false)
    expect(chainUndo(first, { class: 'SS2', curriculum: 2, country: 'NG' }, false)).toEqual({ className: 'SS1', curriculum: null })
  })
  it('adds the starting country when a class change is followed by a country hop', () => {
    const first = chainUndo(null, start, false)
    expect(chainUndo(first, { class: 'SS2', curriculum: 2, country: 'NG' }, true)).toEqual({ className: 'SS1', curriculum: null, country: 'NG' })
  })
  it('starts afresh once the last Undo has gone', () => {
    expect(chainUndo(null, { class: 'Grade 10', curriculum: 0, country: 'RW' }, true)).toEqual({ className: 'Grade 10', curriculum: 0, country: 'RW' })
  })
})

describe('the country list: keys move, only a choice saves', () => {
  const opts = [{ code: 'INT', name: 'International / Other' }, { code: 'NG', name: 'Nigeria' }, { code: 'KE', name: 'Kenya' }, { code: 'RW', name: 'Rwanda' }]
  it('arrows, Home and End only move', () => {
    expect(countryStep(opts, 'NG', 'ArrowDown')).toBe('KE')
    expect(countryStep(opts, 'NG', 'ArrowUp')).toBe('INT')
    expect(countryStep(opts, 'INT', 'ArrowUp')).toBe('RW')
    expect(countryStep(opts, 'KE', 'Home')).toBe('INT')
    expect(countryStep(opts, 'KE', 'End')).toBe('RW')
  })
  it('a letter moves to the next name starting with it', () => {
    expect(countryStep(opts, 'INT', 'r')).toBe('RW')
    expect(countryStep(opts, 'NG', 'k')).toBe('KE')
    expect(countryStep(opts, 'NG', 'z')).toBe(null)
  })
  it('Enter and Space are not moves (they choose, in the list itself)', () => {
    expect(countryStep(opts, 'NG', 'Enter')).toBe(null)
    expect(countryStep(opts, 'NG', ' ')).toBe(null)
  })
})

describe('Undo puts the profile back exactly', () => {
  it('sends the stored class and a null curriculum back as they were', () => {
    expect(profileUndo({ class: 'SS1', curriculum: null, country: 'NG' })).toEqual({ className: 'SS1', curriculum: null })
    expect(profileUndo({ class: 'Grade 10', curriculum: 1, country: 'RW' }, true)).toEqual({ className: 'Grade 10', curriculum: 1, country: 'RW' })
  })
  it('leaves out an empty class, which the server refuses', () => {
    expect(profileUndo({ class: '', curriculum: null, country: 'RW' })).toEqual({ curriculum: null })
  })
})
