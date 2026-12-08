import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

describe('issue-23-mobile-nav-labels', () => {
  const source = readFileSync('components/studio/SideNav.tsx', 'utf8')

  it('gives every mobile destination its own bounded grid cell', () => {
    // Seven destinations since Recall joined the menu (owner, 2026-12-08).
    expect(source).toContain('grid grid-cols-7')
    expect(source).toContain('w-full truncate text-center')
    // At 390px a cell is 55px: LearnSpace and Gap Maps don't fit at 12px, so the phone says Learn and Gaps.
    expect(source).toContain("label: 'LearnSpace', short: 'Learn'")
    expect(source).toContain("label: 'Gap Maps', short: 'Gaps'")
    expect(source).toContain('{item.short ?? item.label}')
    // Under 380px (a 360 phone) not even those fit: icons only, the label kept for screen readers.
    expect(source).toContain('w-full truncate text-center max-[379px]:sr-only')
  })

  it('lists Recall between Gap Maps and Progress, as its own item', () => {
    const order = ["href: '/studylab/gap-map'", "href: '/recall'", "href: '/progress'"].map((s) => source.indexOf(s))
    expect(order.every((i) => i > 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
    // Practice no longer lights up on /recall: Recall does.
    const practice = source.slice(source.indexOf("href: '/practice'"), source.indexOf("href: '/studylab'"))
    expect(practice).not.toContain('/recall')
  })
})
