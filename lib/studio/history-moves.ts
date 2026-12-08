import type { NavDirection } from '@/lib/nav-direction'

/**
 * Back and Forward play the page move too, in reverse.
 *
 * Links and router.push move through React: AppShell's <ViewTransition> and the
 * quiz paper's own. Back and Forward can't: React renders a transition started
 * in a popstate event synchronously (for the browser's scroll restoration), and
 * a synchronous render never starts a view transition, so the router's Back
 * swaps the page with no move. So for a Back or Forward that moves through the
 * menu, this takes the popstate event before the router does, starts the view
 * transition itself, and hands the router the same event inside it. The router
 * draws the page there, synchronously as always, between the two snapshots.
 * The names and classes React would have set go on by hand: the content column
 * gets the move class (app/globals.css), and the quiz paper keeps its name when
 * it is on both pages (wider than a phone, as Paper.tsx does).
 *
 * Must be installed before the router's own popstate listener: window listeners
 * run in the order they were added (instrumentation-client.ts runs before
 * hydration). Anything else (no move, no shell, no View Transitions) is left
 * to the router untouched.
 */
const PAGE = 'ss-page'
const PAPER = 'quiz-paper'
/** Pages with the quiz paper on them: Home's Create card and Practice. */
const PAPER_PAGES = /^\/(dashboard|practice)\/?$/
/** Practice's phone layout, where its paper is a bar and is not carried (components/practice/Paper.tsx). */
const PAPER_BAR = '(max-width: 900px)'

function paperIn(root: HTMLElement): HTMLElement | null {
  const all = root.querySelectorAll<HTMLElement>('.pb-paper')
  return all.length === 1 ? all[0] : null
}

/** Resolves once the column's content has changed, or after a short wait if the router did not draw at once. */
function drawn(main: HTMLElement, before: Element | null): Promise<void> {
  if (main.firstElementChild !== before) return Promise.resolve()
  return new Promise((resolve) => {
    const done = () => { mo.disconnect(); clearTimeout(t); resolve() }
    const mo = new MutationObserver(() => { if (main.firstElementChild !== before) done() })
    mo.observe(main, { childList: true })
    const t = setTimeout(done, 400)
  })
}

export function installHistoryMoves(peek: (url: string) => NavDirection): void {
  if (typeof window === 'undefined' || typeof document.startViewTransition !== 'function') return
  let handingOver = false
  window.addEventListener('popstate', (e) => {
    if (handingOver) return
    const state = e.state as { __NA?: boolean } | null
    // Only the app router's own entries: it reloads the page for anything else.
    if (!state?.__NA) return
    const main = document.getElementById('main-content')
    const dir = peek(location.href)
    if (!main || dir === 'none') return
    e.stopImmediatePropagation()

    const named: HTMLElement[] = []
    const name = (el: HTMLElement, n: string, cls: string) => {
      el.style.setProperty('view-transition-name', n)
      el.style.setProperty('view-transition-class', cls)
      named.push(el)
    }
    name(main, PAGE, dir)
    const paper = PAPER_PAGES.test(location.pathname) && !window.matchMedia(PAPER_BAR).matches ? paperIn(main) : null
    if (paper) name(paper, PAPER, PAPER)
    const before = main.firstElementChild

    const vt = document.startViewTransition(() => {
      handingOver = true
      try {
        window.dispatchEvent(new PopStateEvent('popstate', { state }))
      } finally {
        handingOver = false
      }
      return drawn(main, before).then(() => {
        if (!paper) return
        const next = paperIn(main)
        if (next && next !== paper && !paper.isConnected) name(next, PAPER, PAPER)
        else paper.style.removeProperty('view-transition-name')
      })
    })
    vt.finished.finally(() => {
      for (const el of named) {
        el.style.removeProperty('view-transition-name')
        el.style.removeProperty('view-transition-class')
      }
    })
  })
}
