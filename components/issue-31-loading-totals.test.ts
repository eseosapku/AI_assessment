import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

describe('issue-31-loading-totals', () => {
  it('renders placeholders instead of zero and empty states while loading', () => {
    // Home's blocks (Task 11): each says it is loading, and draws its counts or
    // its empty state only once it has finished.
    const recent = readFileSync('components/studio/home/RecentQuizzes.tsx', 'utf8')
    const waiting = readFileSync('components/studio/home/WaitingFor.tsx', 'utf8')
    const resume = readFileSync('components/studio/home/ResumeCard.tsx', 'utf8')
    expect(recent).toContain('Loading recent quizzes')
    expect(waiting).toContain('Loading what is waiting for you')
    expect(resume).toContain('Loading where you left off')
    expect(recent.indexOf('Loading recent quizzes')).toBeLessThan(recent.indexOf('Your quizzes show here'))
    expect(waiting.indexOf('Loading what is waiting for you')).toBeLessThan(waiting.indexOf('{c.n}'))
    const home = readFileSync('components/studio/StudioHome.tsx', 'utf8')
    expect(home).toContain('loading={!h.waitingReady}')
    expect(home).toContain('loading={!h.recentReady}')
    const classroom = readFileSync('app/(studio)/classrooms/[id]/page.tsx', 'utf8')
    expect(classroom).toContain("isLoadingAssignments ? '—' : grouped.upcoming.length")
  })
})
