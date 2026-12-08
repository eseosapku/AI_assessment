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

  // Task 6's deferred minor: on the new ways in, writing a quiz locks the inputs instead of dropping the run.
  it('locks the other ways in while a quiz is written', () => {
    const type = readFileSync('components/practice/TypeTopic.tsx', 'utf8')
    const notes = readFileSync('components/practice/NotesOrPdf.tsx', 'utf8')
    const work = readFileSync('components/practice/ClassWork.tsx', 'utf8')
    expect(builder).toContain("const busy = writer.phase === 'writing'")
    expect(builder).toContain('locked: busy')
    expect(builder).toMatch(/const openWay = \(k: Way\) => \{\s*if \(busy/)
    expect(type).toContain('readOnly={busy}')
    expect(notes).toContain('readOnly={busy}')
    expect(work).toContain('disabled={busy}')
  })

  // Fix round 1: what lands after Create can't change the paper, and a PDF still reading can't be created from.
  it('freezes the paper at Create and drops late lookups for what was sent', () => {
    const type = readFileSync('components/practice/TypeTopic.tsx', 'utf8')
    const notes = readFileSync('components/practice/NotesOrPdf.tsx', 'utf8')
    expect(builder).toContain('setSent({ view, payload })')
    expect(builder).toContain('view={paperShown(view, sent?.view ?? null, writer.phase)}')
    expect(builder).toContain("if (way === 'type') typed.freeze()")
    expect(builder).toContain("if (way === 'notes') notes.freeze()")
    expect(type).toContain('frozen.current !== typed) setServer(')
    expect(type).toContain('if (frozen.current === typed) return')
    expect(notes).toContain('frozen.current === key ||')
    expect(notes).toContain('const ok = !reading && (')
    expect(notes).toContain('if (!busyRef.current) edit.current()')
  })

  it('never takes an outline away without a ring in its place', () => {
    expect(css).not.toMatch(/outline:\s*none/)
    // the inputs that drop their own outline are inside a box that rings on focus
    expect(css).toMatch(/\.pb-ask:focus-within \{[^}]*var\(--ss-accent\)/)
    expect(css).toMatch(/\.pb-ta textarea:focus \{[^}]*var\(--ss-accent\)/)
    expect(css).toMatch(/\.pb-focus input:focus \{[^}]*var\(--ss-accent\)/)
    expect(css).toMatch(/\.pb-drop:focus-within \{[^}]*outline: 3px solid var\(--ss-accent\)/)
  })
})
