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

  // Task 8: the class picker is a dialog the focus goes into; its options are radio groups with a visible ring.
  it('keeps the class picker reachable and calm', () => {
    const picker = readFileSync('components/practice/ClassPicker.tsx', 'utf8')
    const pcss = readFileSync('components/practice/class-picker.css', 'utf8')
    expect(picker).toContain('role="dialog"')
    expect(picker).toContain('ref.current?.focus({ preventScroll: true })')
    expect(picker).toMatch(/e\.key !== 'Escape'\) return\s*\/\/[^\n]*\n\s*e\.stopPropagation\(\)\s*close\(true\)/)
    expect(picker.match(/role="radiogroup"/g)).toHaveLength(2)
    expect(picker).toContain("querySelectorAll<HTMLButtonElement>('[role=radio]:not(:disabled)')")
    expect(pcss).toMatch(/\.cz-cu:focus-visible, \.cz \.cz-g:focus-visible \{ outline: 2\.5px solid var\(--ss-accent\)/)
    expect(pcss).toMatch(/\.cz-btn:focus-visible \{ outline: 2\.5px solid/)
    expect(pcss).not.toMatch(/outline:\s*none/)
    // the popover's drop-in stops with the rest of Practice under the OS setting
    expect(css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'))).toContain('.cz-pop, .cz-pop *')
    // the note waits for the new books, and sits under the book's heading: never over the chips, Gaps first or Mix my gaps
    expect(builder).toContain('wait={catalog.loading}')
    expect(builder).toContain("panel?.querySelector<HTMLElement>('.pb-th') ?? panel?.querySelector<HTMLElement>('.pb-sbar')")
    // the class can't change under a quiz being written, and the note (with its Undo) goes when writing starts
    expect(builder).toContain('locked={busy}')
    expect(builder).toMatch(/useEffect\(\(\) => \{\s*if \(busy\) setClsNote\(null\)/)
    // a failed "Make it my class" stays in view: nothing closes the picker while it saves
    expect(builder).toMatch(/const closePicker = useCallback\(\(refocus: boolean\) => \{\s*if \(savingClass\.current\) return/)
    // Fix round 1: the head fits at 1690-1707: the badge is a number on a laptop (its words for screen readers),
    // and the class button shrinks before the head wraps
    const ways = readFileSync('components/practice/Ways.tsx', 'utf8')
    expect(ways).toContain('{badge.n}<span className="pb-badge-w"> {badge.words}</span>')
    expect(css).toMatch(/@media \(min-width: 901px\) \{[^}]*\}?\s*\.pb-badge-w \{ position: absolute; width: 1px; height: 1px;/)
    expect(css).toContain('.pb-cl { margin-left: auto; flex: 1 1 0; min-width: min-content; max-width: max-content; }')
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
