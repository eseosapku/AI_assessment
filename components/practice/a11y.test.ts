import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

// Review fixes for Practice that a browser test would catch too late.
describe('practice accessibility', () => {
  const css = readFileSync('components/practice/practice.css', 'utf8')
  const paper = readFileSync('components/practice/Paper.tsx', 'utf8')
  const builder = readFileSync('components/practice/PracticeBuilder.tsx', 'utf8')

  it('stops every animation and transform transition when the OS asks for reduced motion', () => {
    const block = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'))
    expect(block.length).toBeGreaterThan(0)
    expect(block).toContain('.pb *, .pb *::before, .pb *::after, .pb-spick, .pb-spick *, .pb-flyer')
    expect(block).toContain('animation: none !important;')
    expect(block).toMatch(/transition-property: opacity, color, background-color, box-shadow !important;/)
  })

  it('shows which subject the arrow keys are on in the picker', () => {
    expect(css).toMatch(/\.pb-sp:focus-visible \{[^}]*outline: 2\.5px solid var\(--ss-accent\)/)
    expect(css).not.toMatch(/\.pb-sp:focus-visible[^{]*\{[^}]*outline: none/)
  })

  it('keeps the closed phone sheet out of the tab order, its foot reachable', () => {
    expect(paper).toContain('const shut = inert(p.phone && !p.open)')
    for (const part of ['pb-sh-top', 'pb-sh-body', 'pb-sh-opts']) expect(paper).toContain(`className="${part}" {...shut}`)
    expect(paper).not.toContain('className="pb-sh-foot" {...shut}')
  })

  it('opens on the way named in the address', () => {
    expect(builder).toContain("params.get('way')")
  })
})
