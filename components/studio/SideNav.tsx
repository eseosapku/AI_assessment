'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { BarChart3, CalendarDays, FlaskConical, Home, Mail, Map, Settings, Target, Users } from 'lucide-react'
import { SquareMark } from '@/components/Brand'
import ThemeToggle from '@/components/ThemeToggle'
import { useSubscription } from '@/components/SubscriptionProvider'
import { useAuth } from '@/components/AuthProvider'
import { freeLeft } from '@/lib/plan-sheet'
import NotificationBell from '@/components/studio/NotificationBell'
import { AccountLink, ReferralLink } from '@/components/studio/Account'

type NavItem = {
  href: string
  label: string
  /** The phone menu's label, where seven share 390px: each cell is 55px and its label may not go under 12px. */
  short?: string
  /** In the sidebar only. */
  wideOnly?: boolean
  icon: typeof Home
  match: (p: string) => boolean
}

// Ported from the previous ProductShell, plus Recall (owner, 2026-12-08: "it has
// to be added to the sidebar as well"). Its cards used to light up Practice.
export const studentNav: NavItem[] = [
  { href: '/dashboard', label: 'Home', icon: Home, match: (p) => p === '/dashboard' },
  // Not in the phone's menu, where seven already share the width: Home's week leads to it there.
  { href: '/plan', label: 'Study plan', wideOnly: true, icon: CalendarDays, match: (p) => p.startsWith('/plan') },
  {
    href: '/practice',
    label: 'Practice',
    icon: Target,
    match: (p) => p.startsWith('/practice') || p === '/exam-prep' || p === '/report-card',
  },
  // "StudyLab" named a container, not a thing students do. Split into the two
  // distinct jobs it actually held: learning a topic, and seeing where the gaps
  // are. The gap map keeps its /studylab/gap-map route so existing links and
  // deep links from a finished quiz still resolve.
  { href: '/studylab', label: 'LearnSpace', short: 'Learn', icon: FlaskConical, match: (p) => p === '/studylab' || /^\/studylab\/(?!gap-map)/.test(p) },
  { href: '/studylab/gap-map', label: 'Gap Maps', short: 'Gaps', icon: Map, match: (p) => p.startsWith('/studylab/gap-map') },
  // The envelope is the mockups' Recall icon: cards that come back to you.
  { href: '/recall', label: 'Recall', icon: Mail, match: (p) => p.startsWith('/recall') },
  { href: '/progress', label: 'Progress', icon: BarChart3, match: (p) => p.startsWith('/progress') },
  { href: '/classrooms', label: 'Classes', icon: Users, match: (p) => p.startsWith('/classrooms') },
]

export function SideNav({ referral, bell }: {
  referral: boolean
  /** True on a computer; on a phone the top row has the bell (one bell, one notifications fetch). */
  bell: boolean
}) {
  const pathname = usePathname()
  const { openPaywall, snapshot, ready: planReady } = useSubscription()
  const { user } = useAuth()
  const firstName = user?.name?.split(' ')[0] ?? 'You'
  const unpaid = planReady && !snapshot.isSubscribed
  const left = freeLeft(snapshot)

  return (
    // A plain div, not <aside>. The <nav> inside is the landmark that matters;
    // wrapping it in an unlabelled complementary region added a second, vaguer
    // landmark over the same links and diluted the rail's, which is the one
    // place "complementary" is actually true.
    <div className="hidden flex-col gap-6 overflow-y-auto border-r border-ss-line p-[26px_16px] lg:flex">
      <Link href="/dashboard" className="flex items-center gap-2.5 px-2 py-1 text-[18px] font-extrabold text-ss-ink">
        <SquareMark className="h-8 w-8" />
        <span>
          Study<span className="text-ss-accent">Square</span>
        </span>
      </Link>

      <nav aria-label="Main" className="flex flex-col gap-1">
        <span className="px-3 pb-1 pt-2.5 text-[12px] font-bold uppercase tracking-[0.16em] text-[color:var(--ss-slate)]/70">Menu</span>
        {studentNav.filter((item) => item.href !== '/plan' || user?.educationLevel !== 'university').map((item) => {
          const active = item.match(pathname)
          const Icon = item.icon
          return (
            <Link
              key={item.href}
              href={item.href}
              // Explicit tour anchor. Matching on the wrapper element instead
              // meant a purely structural change elsewhere silently unhooked
              // every coach mark, which is exactly what happened.
              data-tour={item.href}
              className={`flex items-center gap-3 rounded-[13px] px-3 py-[11px] text-[14.5px] font-semibold transition-colors ${
                active ? 'bg-ss-accent text-white shadow-[0_12px_26px_-12px_rgba(14,143,209,.85)]' : 'text-ss-slate hover:bg-ss-chip hover:text-ss-ink'
              }`}
            >
              <Icon className="h-5 w-5" strokeWidth={1.9} />
              {item.label}
            </Link>
          )
        })}
      </nav>

      <div className="mt-auto flex flex-col gap-2">
        {/* Before paying: what is still free, said plainly. It only asks once that is used up. */}
        {unpaid && (
          <button
            type="button"
            onClick={() => openPaywall('plan')}
            className="mb-1 rounded-[16px] bg-ss-accent-soft px-3.5 py-3 text-left transition-shadow hover:shadow-[inset_0_0_0_1.5px_var(--ss-accent)]"
          >
            <span className="block text-[13.5px] font-extrabold leading-snug text-ss-ink">{left ? `You have ${left} free` : 'Your free part is used up'}</span>
            <span className="mt-0.5 block text-[13px] font-bold text-ss-accent">{left ? 'See what a subscription adds' : 'Carry on with a subscription'}</span>
          </button>
        )}
        {referral && <ReferralLink withLabel />}
        <Link
          href="/settings"
          className={`flex items-center gap-3 rounded-[13px] px-3 py-[11px] text-[14.5px] font-semibold transition-colors ${
            pathname === '/settings' ? 'bg-ss-chip text-ss-ink' : 'text-ss-slate hover:bg-ss-chip'
          }`}
        >
          <Settings className="h-5 w-5" strokeWidth={1.9} />
          Settings
        </Link>
        <div className="flex items-center justify-between rounded-[13px] bg-ss-chip px-3 py-2">
          <ThemeToggle />
        </div>
        {/* The account, where the top bar used to have it: the avatar and name open
            Settings (Profile, Subscription, Sign out), the bell beside them. */}
        <div className="mt-1 flex items-center gap-2 border-t border-ss-line pt-3">
          <AccountLink userId={user?.id} name={user?.name} firstName={firstName} withName />
          {bell && <NotificationBell />}
        </div>
      </div>
    </div>
  )
}

export function MobileNav() {
  const pathname = usePathname()
  return (
    // Named for page moves, so it stays on top of the moving content and never blinks (app/globals.css):
    // the content column runs underneath this bar on a phone.
    <nav aria-label="Main, compact" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-7 items-stretch [view-transition-name:ss-phone-nav] border-t border-ss-line bg-[color:var(--ss-panel)]/95 px-1 py-2 backdrop-blur-xl lg:hidden">
      {studentNav.filter((item) => !item.wideOnly).map((item) => {
        const active = item.match(pathname)
        const Icon = item.icon
        return (
          <Link key={item.href} href={item.href} className={`flex min-w-0 flex-col items-center gap-0.5 rounded-xl px-0 py-2 text-[12px] font-bold leading-tight max-[379px]:min-h-[69px] max-[379px]:justify-center ${active ? 'text-ss-accent' : 'text-ss-slate'}`}>
            <span className={`grid h-9 w-9 place-items-center rounded-2xl ${active ? 'bg-ss-accent text-white' : ''}`}>
              <Icon className="h-5 w-5" strokeWidth={1.9} />
            </span>
            {/* Under 380px seven labels don't fit at 12px: icons only, the label kept as the link's name
                (and the bar kept at its height, which Practice's paper bar sits on: --pb-nav). */}
            <span className="block w-full truncate text-center max-[379px]:sr-only">{item.short ?? item.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
