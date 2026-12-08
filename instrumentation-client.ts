/**
 * Client instrumentation (node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/instrumentation-client.md).
 *
 * One job: page moves, so the content of the app frame slides the way the menu
 * was travelled (components/studio/AppShell.tsx, app/globals.css).
 *
 * 1. Every router navigation gets its move as a transition type. The menu's own
 *    links send it with `transitionTypes` (components/studio/SideNav.tsx), but
 *    links inside a page and router.push carry none. `onRouterTransitionStart`
 *    runs inside the navigation's transition, which is where React's
 *    `addTransitionType` has to be called.
 * 2. Back and Forward carry no type either (the Next view-transitions guide),
 *    and React will not animate them at all, so lib/studio/history-moves.ts
 *    plays their move. Its popstate listener has to be added before the
 *    router's, and this file runs before hydration.
 */
import { addTransitionType } from 'react'
import { createMoveTracker, type RouterMove } from './lib/nav-direction'
import { installHistoryMoves } from './lib/studio/history-moves'

const move = createMoveTracker(typeof location === 'undefined' ? '/' : location.pathname)

installHistoryMoves(move.peekTraverse)

export function onRouterTransitionStart(url: string, navigationType: RouterMove) {
  const dir = move(url, navigationType, location.pathname)
  if (dir !== 'none') addTransitionType(dir)
}
