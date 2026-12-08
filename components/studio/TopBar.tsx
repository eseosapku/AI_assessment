'use client'

import Link from 'next/link'
import { SquareMark } from '@/components/Brand'
import NotificationBell from '@/components/studio/NotificationBell'
import { AccountLink, ReferralLink } from '@/components/studio/Account'

/**
 * The phone's slim top row: the logo, then the bell and the avatar (which opens
 * Settings). Phones only: on a computer the sidebar's foot carries the bell and
 * the account, and every page starts at the top of the content area. No
 * greeting (owner, 2026-12-08). Theme and Subscribe live in Settings.
 *
 * A banner landmark, so a screen-reader user can still jump to the account
 * controls on a phone.
 */
export function TopBar({ userId, name, firstName, referral, bell }: {
  userId?: string
  name?: string
  firstName: string
  referral: boolean
  /** False on a computer, where the sidebar has the bell: one bell, one notifications fetch. */
  bell: boolean
}) {
  return (
    <header className="flex items-center gap-2 px-5 pb-2 pt-4 sm:px-6 lg:hidden">
      <Link href="/dashboard" className="mr-auto flex items-center gap-2 text-[17px] font-extrabold text-ss-ink">
        <SquareMark className="h-7 w-7" />
        <span>
          Study<span className="text-ss-accent">Square</span>
        </span>
      </Link>
      {referral && <ReferralLink withLabel={false} />}
      {bell && <NotificationBell />}
      <AccountLink userId={userId} name={name} firstName={firstName} withName={false} />
    </header>
  )
}
