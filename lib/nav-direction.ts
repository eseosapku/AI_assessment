/**
 * Which way a page move goes, by where the two pages sit in the student menu.
 *
 * The page content slides a few pixels the way the menu was travelled: down
 * the menu (Home to Practice) and the new page rises into place; up the menu
 * and it settles down into place. Back and Forward ask the same question with
 * the ends swapped, so they replay the move in reverse.
 *
 * The values double as the view-transition classes in app/globals.css and the
 * `transitionTypes` the menu links send (components/studio/SideNav.tsx).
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
 * The direction of every router navigation as it starts, for the router's
 * transition hook (instrumentation-client.ts).
 *
 * A link or router.push starts while the address bar still shows the page on
 * screen, so `from` is read there. Back and Forward (`traverse`) start after the
 * browser has already moved the address bar, so `from` is the page this tracker
 * last saw go up. That is what makes Back replay a move in reverse.
 */
export function createMoveTracker(initialPath: string) {
  let shown = initialPath
  const pathOf = (url: string) => new URL(url, 'http://ss.local').pathname
  const tracker = (url: string, move: RouterMove, addressBarPath: string): NavDirection => {
    const to = pathOf(url)
    const from = move === 'traverse' ? shown : addressBarPath
    shown = to
    return navDirection(from, to)
  }
  /** The move Back or Forward to `url` will make, without recording it. */
  tracker.peekTraverse = (url: string): NavDirection => navDirection(shown, pathOf(url))
  return tracker
}
