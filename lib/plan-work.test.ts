import { describe, expect, it } from 'vitest'
import { planWork } from './plan-work'
import type { HomeWork } from './home/next-up'

const MON = '2026-12-28'
const w = (over: Partial<HomeWork>): HomeWork => ({ id: 'a', title: 'Cells worksheet', dueAt: '2027-01-01T17:00:00', ...over })
const on = (over: Partial<HomeWork>, days: number[]) => planWork([w(over)], { days }, MON)[0]
const EVERY = [0, 1, 2, 3, 4, 5, 6]

describe('homework on the plan', () => {
  it('goes on the last study day before it is due', () => {
    expect(on({}, EVERY).day).toBe('2026-12-31')
    expect(on({}, [1, 2]).day).toBe('2026-12-29')
  })
  it('due today, tomorrow or late is for today, and says so', () => {
    expect(on({ dueAt: '2026-12-28T20:00:00' }, EVERY)).toMatchObject({ day: MON, due: 'Due today', urgent: true })
    expect(on({ dueAt: '2026-12-29T20:00:00' }, [0])).toMatchObject({ day: MON, due: 'Due tomorrow', urgent: true })
    expect(on({ dueAt: '2026-12-20T20:00:00' }, EVERY)).toMatchObject({ day: MON, urgent: true })
  })
  it('with no study day before it is due, the day before still gets it', () => {
    expect(on({}, [6]).day).toBe('2026-12-31')
  })
  it('with no date it goes on the next study day', () => {
    expect(on({ dueAt: null }, [3])).toMatchObject({ day: '2026-12-30', due: 'No due date', urgent: false })
  })
  it('opens the work itself, soonest day first', () => {
    const list = planWork([w({ id: 'late' }), w({ id: 'b 1', dueAt: '2026-12-29T09:00:00' })], { days: EVERY }, MON)
    expect(list.map((x) => x.id)).toEqual(['b 1', 'late'])
    expect(list[0].href).toBe('/assessment?assignment=b%201')
  })
})
