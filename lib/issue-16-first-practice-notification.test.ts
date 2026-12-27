import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { buildNotifications } from './studio/notifications'

describe('issue-16-first-practice-notification', () => {
  it('does not call an experienced learner a first-time learner', () => {
    const items = buildNotifications({ recentAssessments: [{ id: '1', subject: 'Biology', date: new Date().toISOString(), grade: 'A', score: 90 }] })
    expect(items.some((item) => item.title === 'Start your first quiz')).toBe(false)
    expect(buildNotifications({ recentAssessments: [] }).some((item) => item.title === 'Start your first quiz')).toBe(true)
    expect(readFileSync('lib/hooks/useNotifications.ts', 'utf8')).toContain('loading ? []')
  })

  it('names a streak only when there is a real one that today would keep going', () => {
    const titles = (streak: { days: number; today: boolean } | null) => buildNotifications({ streak }).map((i) => i.title)
    expect(titles({ days: 4, today: false })).toContain('Your streak is 4 days')
    expect(titles({ days: 4, today: true }).join()).not.toContain('streak')
    expect(titles({ days: 1, today: false }).join()).not.toContain('streak')
    expect(JSON.stringify(buildNotifications({}))).not.toMatch(/keep your streak/i)
  })

  it('says a paid plan is ending only in its last three days', () => {
    const plan = (days: number, isSubscribed = true) =>
      buildNotifications({ subscription: { isSubscribed, expiresAt: new Date(Date.now() + days * 864e5).toISOString() } }).find((i) => i.kind === 'plan')?.title
    expect(plan(2.5)).toBe('Your subscription ends in 3 days')
    expect(plan(0.4)).toBe('Your subscription ends within a day')
    expect(plan(6)).toBeUndefined()
    expect(plan(-1)).toBeUndefined()
    expect(plan(2, false)).toBeUndefined()
  })
})
