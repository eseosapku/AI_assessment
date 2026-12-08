import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

// Issue 22: on a phone the way to make a quiz has to show above the fold. Practice
// is now the on-page builder: the chapters fill the page and the paper becomes a
// bar along the bottom (Create always in reach) that opens into the whole sheet.
describe('issue-22-practice-mobile-fold', () => {
  const builder = readFileSync('components/practice/PracticeBuilder.tsx', 'utf8')
  const paper = readFileSync('components/practice/Paper.tsx', 'utf8')
  const css = readFileSync('components/practice/practice.css', 'utf8')
  const phone = css.slice(css.indexOf('@media (max-width: 900px)'))

  it('renders the paper as the phone paper bar', () => {
    expect(builder).toContain('pb-paperbar')
  })

  it('pins the bar to the bottom, above the app bar, showing only its foot until opened', () => {
    expect(phone).toMatch(/\.pb-paperbar \{ position: fixed;[^}]*bottom: var\(--pb-nav\)/)
    expect(phone).toContain('transform: translateY(calc(100% - 86px))')
    expect(phone).toContain('.pb-paper.pb-open { transform: none; }')
    // The foot, with Create, is the bar's first row.
    expect(phone).toContain('.pb-sh-foot { order: -1;')
  })

  it('opens the sheet from the bar with a real button', () => {
    expect(paper).toContain('aria-expanded={p.open}')
    expect(paper).toContain("aria-label={p.open ? 'Hide your paper' : 'Show your paper'}")
  })
})
