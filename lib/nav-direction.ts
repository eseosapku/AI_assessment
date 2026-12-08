/**
 * Which way a page move goes, by where the two pages sit in the student menu.
 *
 * The page content slides a few pixels the way the menu was travelled: down
 * the menu (Home to Practice) and the new page rises into place; up the menu
 * and it settles down into place. Back and Forward are a plain swap.
 *
 * The values double as the view-transition classes in app/globals.css and the
 * transition types every navigation gets (instrumentation-client.ts).
 */
export type NavDirection = 'nav-down' | 'nav-up' | 'none'

/**
 * The menu, top to bottom: Home, Practice, LearnSpace, Gap Maps, Recall,
 * Progress, Classes, Settings. Each entry lists the route prefixes the item
 * owns. Exam prep and the report card are lit as Practice in the menu, so they
 * count as Practice here.
 */
const MENU: readonly (readonly string[])[] = [
  ['/dashboard'],
  ['/practice', '/exam-prep', '/report-card'],
  ['/studylab'],
  ['/studylab/gap-map'],
  ['/recall'],
  ['/progress'],
  ['/classrooms'],
  ['/settings'],
]

const PREFIXES: { prefix: string; index: number }[] = MENU.flatMap((prefixes, index) => prefixes.map((prefix) => ({ prefix, index })))
  // Longest first, so /studylab/gap-map is found before /studylab.
  .sort((a, b) => b.prefix.length - a.prefix.length)

/** The menu position of a path, or -1 when the menu has no item for it. */
export function menuIndex(path: string): number {
  const bare = path.split(/[?#]/, 1)[0].replace(/\/+$/, '') || '/'
  const hit = PREFIXES.find(({ prefix }) => bare === prefix || bare.startsWith(`${prefix}/`))
  return hit ? hit.index : -1
}

export function navDirection(from: string, to: string): NavDirection {
  const a = menuIndex(from)
  const b = menuIndex(to)
  if (a < 0 || b < 0 || a === b) return 'none'
  return b > a ? 'nav-down' : 'nav-up'
}

export type RouterMove = 'push' | 'replace' | 'traverse'

/**
 * The move a router navigation makes, asked once as it starts (instrumentation-client.ts adds it as the
 * transition type). A link or router.push starts while the address bar still shows the page on screen,
 * so that is `from`. Back and Forward (`traverse`) stay a plain swap: React renders them synchronously
 * and never animates them, and they are given no type in case one ever renders as a transition.
 */
export function routerMove(url: string, move: RouterMove, addressBarPath: string): NavDirection {
  if (move === 'traverse') return 'none'
  try {
    return navDirection(addressBarPath, new URL(url, 'http://ss.local').pathname)
  } catch {
    // An address that can't be read gets no move; the navigation itself is the router's business.
    return 'none'
  }
}
