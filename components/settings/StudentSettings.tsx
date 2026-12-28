'use client'

import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { Accessibility, Compass, GraduationCap, Lock, LogOut, Mail, Sparkles, Sun, Target, User, type LucideIcon } from 'lucide-react'
import { useAuth } from '@/components/AuthProvider'
import Avatar from '@/components/studio/Avatar'
import { Kana } from '@/components/studylab/kana/Kana'
import { calm } from '@/components/studylab/gapmap/motion'
import { useActiveClass } from '@/lib/hooks/useActiveClass'
import { classLabel } from '@/lib/student-class'
import { hasPassword, SIGN_OUT, visibleSections, type SectionKey } from './model'
import { Row } from './parts'
import ProfileSection from './ProfileSection'
import ClassSection from './ClassSection'
import StudySection from './StudySection'
import AppearanceSection from './AppearanceSection'
import AccessibilitySection from './AccessibilitySection'
import EmailSection from './EmailSection'
import HelpSection from './HelpSection'
import SubscriptionSection from './SubscriptionSection'
import PasswordSection from './PasswordSection'
import './settings.css'

const ICONS: Record<SectionKey, LucideIcon> = {
  profile: User, class: GraduationCap, study: Target, appearance: Sun, access: Accessibility, emails: Mail, help: Compass, plan: Sparkles, password: Lock,
}

/** The element that scrolls the page: the shell's main column, or the window. */
function scroller(el: HTMLElement | null): HTMLElement {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY
    if (o === 'auto' || o === 'scroll') return p
  }
  return document.scrollingElement as HTMLElement
}
const topOf = (sc: HTMLElement) => (sc === document.scrollingElement ? 0 : sc.getBoundingClientRect().top)

/**
 * The student's Settings: a list of sections beside one calm page of grouped rows
 * (on phones the sections stack under a row of chips). Taps save at once with a
 * quiet "Saved"; the name and the password have their own button.
 * Sections, in order: Profile, Class, Study, Appearance, Accessibility, Emails, Help,
 * Subscription, Password, Sign out. Only what the account has is shown.
 */
export default function StudentSettings() {
  const { user, logout } = useAuth()
  // Settings keeps its own one: it is a different page from Practice.
  const cls = useActiveClass()
  const rootRef = useRef<HTMLDivElement>(null)
  const chipsRef = useRef<HTMLElement>(null)
  const sections = visibleSections(user ?? {})
  const [current, setCurrent] = useState<SectionKey>('profile')
  const hold = useRef(0)

  // The section list follows the reading position.
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const sc = scroller(root)
    const target: HTMLElement | Window = sc === document.scrollingElement ? window : sc
    let raf = 0
    const mark = () => {
      if (Date.now() < hold.current) return
      const secs = Array.from(root.querySelectorAll<HTMLElement>('.st-sec[data-sec]'))
      if (!secs.length) return
      const line = topOf(sc) + (window.innerWidth <= 1100 ? 90 : 120)
      let cur = secs[0]
      for (const s of secs) if (s.getBoundingClientRect().top <= line) cur = s
      if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 4) cur = secs[secs.length - 1]
      setCurrent(cur.dataset.sec as SectionKey)
    }
    const onScroll = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(mark)
    }
    target.addEventListener('scroll', onScroll, { passive: true })
    mark()
    return () => {
      cancelAnimationFrame(raf)
      target.removeEventListener('scroll', onScroll)
    }
  }, [])

  // On phones the chip for the section being read stays in view.
  useEffect(() => {
    const row = chipsRef.current
    const chip = row?.querySelector<HTMLElement>(`[data-k="${current}"]`)
    if (!row || !chip || !row.offsetParent) return
    if (chip.offsetLeft < row.scrollLeft || chip.offsetLeft + chip.offsetWidth > row.scrollLeft + row.clientWidth) {
      row.scrollTo({ left: Math.max(0, chip.offsetLeft - 20), behavior: calm() ? 'auto' : 'smooth' })
    }
  }, [current])

  const go = (e: MouseEvent<HTMLAnchorElement>, k: SectionKey) => {
    e.preventDefault()
    const root = rootRef.current
    const s = document.getElementById(`st-${k}`)
    if (!root || !s) return
    const sc = scroller(root)
    const chips = chipsRef.current
    const off = 12 + (chips && chips.offsetParent ? chips.offsetHeight + 6 : 0)
    sc.scrollTo({ top: sc.scrollTop + s.getBoundingClientRect().top - topOf(sc) - off, behavior: calm() ? 'auto' : 'smooth' })
    // The list shows where you are going, not what scrolls past on the way.
    hold.current = Date.now() + 900
    setCurrent(k)
    // The keys carry on from the section's heading.
    s.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true })
  }

  if (!user) return null
  const uni = user.educationLevel === 'university'
  const label = uni ? user.class : classLabel(cls.saved)

  return (
    <div ref={rootRef} className="st">
      <div className="st-side">
        <div className="st-nav">
          <div className="st-acct">
            <Avatar userId={user.id} name={user.name} size={44} className="st-av" />
            <span>
              <b>{user.name}</b>
              <small title={label}>{label}</small>
            </span>
          </div>
          <nav aria-label="Settings sections">
            <ul>
              {sections.map(({ key, title }) => {
                const Icon = ICONS[key]
                return (
                  <li key={key}>
                    <a href={`#st-${key}`} aria-current={current === key ? 'true' : undefined} onClick={(e) => go(e, key)}>
                      <Icon aria-hidden="true" />
                      {title}
                      {key === 'class' && <em className="st-new">New</em>}
                    </a>
                  </li>
                )
              })}
            </ul>
          </nav>
          <button type="button" className="st-out" onClick={logout}>
            <LogOut aria-hidden="true" />
            {SIGN_OUT}
          </button>
        </div>
      </div>

      <div className="st-main">
        <header className="st-head">
          <h1 className="st-h1">Settings</h1>
          <div className="st-say">
            <span className="st-k" aria-hidden="true"><Kana pose="wave" size={60} /></span>
            <p className="st-bub">
              Taps save straight away.
              <span className="st-more-l"> <b>Name and password</b> have their own button.</span>
            </p>
          </div>
        </header>
        <nav ref={chipsRef} className="st-chips" aria-label="Settings sections">
          {sections.map(({ key, title }) => (
            <a key={key} data-k={key} href={`#st-${key}`} aria-current={current === key ? 'true' : undefined} onClick={(e) => go(e, key)}>
              {title}
            </a>
          ))}
        </nav>

        <ProfileSection />
        <ClassSection cls={cls} />
        <StudySection />
        <AppearanceSection />
        <AccessibilitySection />
        <EmailSection />
        <HelpSection />
        <SubscriptionSection />
        {hasPassword(user) && <PasswordSection />}
        <SignOutSection onSignOut={logout} />
      </div>
    </div>
  )
}

function SignOutSection({ onSignOut }: { onSignOut: () => void }) {
  return (
    <section className="st-sec st-end" aria-label={SIGN_OUT}>
      <div className="st-card">
        <Row label={SIGN_OUT} help="Signs you out on this device. Your work stays saved.">
          <button type="button" className="st-btn st-btn-s" onClick={onSignOut}>
            <LogOut aria-hidden="true" />
            {SIGN_OUT}
          </button>
        </Row>
      </div>
    </section>
  )
}
