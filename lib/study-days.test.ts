import { describe, expect, it } from 'vitest'
import { addDays, daysBetween, isDay, longDay, mondayOf, streakOf, weekdayOf, whenWord } from './study-days'

// 2026-12-28 is a Monday.
const MON = '2026-12-28'
const run = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i))

describe('days', () => {
  it('counts across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(daysBetween('2026-12-28', '2027-01-04')).toBe(7)
    expect(weekdayOf(MON)).toBe(1)
    expect(mondayOf('2027-01-03')).toBe(MON)
  })
  it('knows a real date', () => {
    expect(isDay('2027-02-29')).toBe(false)
    expect(isDay('2028-02-29')).toBe(true)
    expect(isDay('tomorrow')).toBe(false)
  })
  it('says when in words', () => {
    expect(whenWord(MON, MON)).toBe('today')
    expect(whenWord(addDays(MON, 1), MON)).toBe('tomorrow')
    expect(whenWord(addDays(MON, 3), MON)).toBe('Thursday')
    expect(longDay('2027-03-12', MON)).toBe('12 March 2027')
  })
})

describe('the streak', () => {
  it('counts to today, or to yesterday while today is still open', () => {
    expect(streakOf(run(MON, 4), addDays(MON, 3))).toEqual({ days: 4, today: true, saved: false })
    expect(streakOf(run(MON, 4), addDays(MON, 4))).toMatchObject({ days: 4, today: false })
  })
  it('is nothing with nothing done', () => {
    expect(streakOf([], MON)).toEqual({ days: 0, today: false, saved: false })
  })
  it('lets one missed day off in seven, and not two together', () => {
    const missed = [...run(MON, 7), ...run(addDays(MON, 8), 2)]
    expect(streakOf(missed, addDays(MON, 9))).toEqual({ days: 9, today: true, saved: true })
    expect(streakOf([...run(MON, 3), addDays(MON, 5)], addDays(MON, 5)).days).toBe(1)
    // A second miss inside the same seven ends it.
    expect(streakOf([MON, addDays(MON, 2), addDays(MON, 4)], addDays(MON, 4)).days).toBe(2)
  })
  it('does not count a day off as saved when the run ends there', () => {
    expect(streakOf([MON], MON)).toEqual({ days: 1, today: true, saved: false })
  })
  it('never breaks on a day the plan leaves free', () => {
    // Monday, Wednesday and Friday only.
    const days = [MON, addDays(MON, 2), addDays(MON, 4), addDays(MON, 7)]
    expect(streakOf(days, addDays(MON, 7), [1, 3, 5])).toEqual({ days: 4, today: true, saved: false })
  })
})
