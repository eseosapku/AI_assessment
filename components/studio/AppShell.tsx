'use client'

import { ViewTransition, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { useAuth } from '@/components/AuthProvider'
import ProductTour from './ProductTour'
import ClassPrompt from './ClassPrompt'
import { SideNav, MobileNav } from './SideNav'
import { TopBar } from './TopBar'
import { useActiveReferral, useWide } from './Account'
import { showHomeTour } from '@/lib/product-tour'

/**
 * Page moves. Only the page content moves: the frame (sidebar, the phone's top
 * row and menu) sits outside this boundary and never moves. A navigation typed
 * 'nav-down' or 'nav-up' (lib/nav-direction.ts; instrumentation-client.ts adds
 * the type to every link and router.push) crossfades the content with a small
 * slide that way, styled in app/globals.css. Everything else, including every
 * in-page transition, and Back and Forward, is 'none': nothing animates and
 * nothing waits.
 *
 * The boundary sits in the layout, which persists across navigations, so the
 * page swap reaches it as an update, not as an enter and an exit (the Next
 * view-transitions guide). It wraps <main> itself, the scrolling column, so the
 * snapshot is one viewport-sized picture however long the page is.
 */
const PAGE_MOVE = { 'nav-down': 'nav-down', 'nav-up': 'nav-up', default: 'none' }

export default function AppShell({ children, rail }: { children: ReactNode; rail?: ReactNode }) {
  const { user } = useAuth()
  const pathname = usePathname()
  const firstName = user?.name?.split(' ')[0] ?? 'You'
  const wide = useWide()
  const referral = useActiveReferral(user?.id)

  return (
    // Fixed-height frame: the shell never scrolls; only the main column does, so
    // the sidebar (and the phone's top row) stay put.
    <div className="relative h-[100dvh] overflow-hidden bg-ss-canvas p-3 sm:p-6">
      {/* First stop for a keyboard user, so the sidebar is not re-traversed on
          every page. */}
      <a href="#main-content" className="skip-link">Skip to main content</a>
      {/* The cap is 1880 so that a 1920-wide laptop frames the same way a 1512
          or 1680 one does — 24px on every side. At 1660 it did not: the panel
          stopped growing there, `mx-auto` put the leftover 260px into the sides,
          and the top stayed at 24 — a 130px letterbox against a 24px top edge,
          on the commonest laptop width there is. A cap is still wanted above
          that, so a 1440p or ultrawide monitor gets a centred card instead of
          progress rows running three thousand pixels wide. */}
      <div
        className={`mx-auto grid h-full max-w-[1880px] grid-cols-1 overflow-hidden rounded-[30px] bg-ss-panel shadow-ss-panel lg:grid-cols-[248px_1fr] ${
          rail ? 'xl:grid-cols-[248px_1fr_320px]' : ''
        }`}
      >
        <SideNav referral={referral} bell={wide} />
        {/* The column is a plain div, not <main>. A <header> nested inside
            <main> is not a banner landmark — the implicit role is scoped away —
            so the phone's top row sits beside <main>, not in it. On a computer
            there is no top bar (owner, 2026-12-08): the page starts at the top,
            and the account and the bell are in the sidebar's foot. */}
        <div className="flex min-w-0 flex-col overflow-hidden">
          <TopBar userId={user?.id} name={user?.name} firstName={firstName} referral={referral} bell={!wide} />
          {/* Named, so app/globals.css can reach it by name where a browser knows no classes. */}
          <ViewTransition name="ss-page" update={PAGE_MOVE} default="none">
            <main id="main-content" tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto px-5 pb-24 pt-2 outline-none sm:px-6 sm:pb-8 lg:pb-6 lg:pt-6">{children}</main>
          </ViewTransition>
        </div>
        {rail && <aside aria-label="Related information" className="hidden overflow-y-auto border-l border-ss-line bg-[color:var(--ss-canvas)]/40 p-5 xl:block">{rail}</aside>}
      </div>
      <MobileNav />
      {/* Asks a student once for their class and curriculum. It comes before
          any tour, which waits for it (lib/class-prompt.ts). Never for a teacher. */}
      {user?.role === 'student' && <ClassPrompt />}
      {/* Runs once, and only inside the signed-in shell where the sidebar it
          points at actually exists. */}
      {showHomeTour(pathname) && <ProductTour />}
    </div>
  )
}
