/**
 * Client instrumentation (node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/instrumentation-client.md).
 *
 * One job: page moves, so the content of the app frame slides the way the menu
 * was travelled (components/studio/AppShell.tsx, app/globals.css).
 *
 * This is the one place a navigation gets its move, as a transition type. Links
 * alone could send it (`transitionTypes`), but only the links that remember to:
 * Home's suggestions and Create, links inside pages, and router.push would
 * carry none. `onRouterTransitionStart` runs inside every navigation's
 * transition, which is where React's `addTransitionType` has to be called.
 * Back and Forward get none and stay a plain swap (lib/nav-direction.ts).
 */
import { addTransitionType } from 'react'
import { routerMove, type RouterMove } from './lib/nav-direction'

export function onRouterTransitionStart(url: string, navigationType: RouterMove) {
  // Runs inside the router's navigation: whatever goes wrong here costs the move, never the navigation.
  try {
    const dir = routerMove(url, navigationType, location.pathname)
    if (dir !== 'none') addTransitionType(dir)
  } catch {
    // No move.
  }
}
