import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

describe('issue-25-dashboard-text-layout', () => {
  it('does not truncate the chapter name and separates the label above it', () => {
    // Home (Task 11): the pick-up card's label is its own line, and the chapter's
    // name under it wraps rather than being cut off.
    const card = readFileSync('components/studio/home/ResumeCard.tsx', 'utf8')
    expect(card).toMatch(/<p className=\{`hm-rk[^>]*>[\s\S]*?\{item\.kicker\}\s*<\/p>\s*<h2 id="hm-rt" className="hm-rt">\{item\.title\}<\/h2>/)
    const css = readFileSync('components/studio/home/home.css', 'utf8')
    const rule = css.match(/\.hm-rt \{[^}]*\}/)?.[0] ?? ''
    expect(rule).toContain('overflow-wrap: anywhere')
    expect(rule).not.toContain('text-overflow')
    expect(rule).not.toContain('nowrap')
  })
})
