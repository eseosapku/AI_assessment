'use client'

import Link from 'next/link'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { Gift } from 'lucide-react'
import Avatar from '@/components/studio/Avatar'

/**
 * The account controls, now that the shell has no top bar (owner, 2026-12-08:
 * "remove this top with welcome back that shows everywhere"). The avatar opens
 * Settings, which holds Profile, Subscription and Sign out; there is no profile
 * panel any more. The sidebar's foot carries them on a computer
 * (components/studio/SideNav.tsx), a slim row above the page on a phone
 * (components/studio/TopBar.tsx).
 */

const WIDE = '(min-width: 1024px)'

/** True at the width where the sidebar shows (Tailwind's lg). */
export function useWide(): boolean {
  return useSyncExternalStore(
    (on) => {
      const mq = window.matchMedia(WIDE)
      mq.addEventListener('change', on)
      return () => mq.removeEventListener('change', on)
    },
    () => window.matchMedia(WIDE).matches,
    () => true,
  )
}

/** Whether this student has a referral running, checked every minute and on focus. */
export function useActiveReferral(userId: string | undefined): boolean {
  const [active, setActive] = useState(false)
  useEffect(() => {
    if (!userId) {
      setActive(false)
      return
    }
    let cancelled = false
    const load = async () => {
      try {
        const response = await fetch(`/api/referrals/status?user_id=${encodeURIComponent(userId)}`, { cache: 'no-store' })
        const body = await response.json()
        if (!cancelled) setActive(response.ok && body?.active === true)
      } catch {
        if (!cancelled) setActive(false)
      }
    }
    void load()
    const timer = window.setInterval(load, 60_000)
    window.addEventListener('focus', load)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      window.removeEventListener('focus', load)
    }
  }, [userId])
  return active
}

/** The avatar, and the first name beside it when there is room, opening Settings. */
export function AccountLink({ userId, name, firstName, withName }: { userId?: string; name?: string; firstName: string; withName: boolean }) {
  return (
    <Link
      href="/settings"
      // One name in both forms; it starts with the visible first name.
      aria-label={`${firstName}: your account and settings`}
      className={
        withName
          ? 'flex min-w-0 flex-1 items-center gap-2.5 rounded-[13px] py-1 pl-1 pr-2 text-[14.5px] font-bold text-ss-ink transition-colors hover:bg-ss-chip'
          : 'grid h-[42px] w-[42px] shrink-0 place-items-center rounded-full'
      }
    >
      <Avatar userId={userId} name={name} size={34} className="shrink-0 ring-2 ring-[color:var(--ss-accent)]/40" />
      {withName && <span className="min-w-0 truncate">{firstName}</span>}
    </Link>
  )
}

/** Shown only while a referral is running. */
export function ReferralLink({ withLabel }: { withLabel: boolean }) {
  return (
    <Link
      href="/referrals"
      aria-label={withLabel ? undefined : 'Referral'}
      className={
        withLabel
          ? 'flex items-center gap-3 rounded-[13px] bg-ss-accent px-3 py-[11px] text-[14.5px] font-bold text-white'
          : 'grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[13px] bg-ss-accent text-white'
      }
    >
      <Gift className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
      {withLabel && 'Referral'}
    </Link>
  )
}
