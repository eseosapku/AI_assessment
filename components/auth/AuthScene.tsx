'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useAuth } from '@/components/AuthProvider'
import { resolvePostAuthPath } from '@/lib/onboarding'
import SitePicture from '@/components/site/SitePicture'
import s from './auth.module.css'

function TopLink({ path }: { path: string }) {
  const { logout } = useAuth()
  if (path === '/login') {
    return (
      <>
        <span className={s.sideWords}>New here?</span>
        <Link className={s.pill} href="/signup">Start free</Link>
      </>
    )
  }
  if (path === '/signup') {
    return (
      <>
        <span className={s.sideWords}>Have an account?</span>
        <Link className={s.pill} href="/login">Log in</Link>
      </>
    )
  }
  if (path === '/complete-profile') {
    return <button type="button" className={s.pill} onClick={logout}>Log out</button>
  }
  return <Link className={s.pill} href="/login">Log in</Link>
}

// The sign-in pages share this frame: the website's opening picture behind (the sky
// and the wave of chapter tiles), a plain white card in front. Moving between the
// pages, the bar, the picture and the card stay put; only the card's contents change.
export default function AuthScene({ children }: { children: React.ReactNode }) {
  const path = usePathname() ?? '/login'
  const { user, isLoading } = useAuth()
  const router = useRouter()

  // Someone already signed in has no use for these two.
  useEffect(() => {
    if (isLoading || !user) return
    if (path === '/login' || path === '/signup') {
      resolvePostAuthPath(user).then((to) => router.replace(to))
    }
  }, [user, isLoading, path, router])

  // The card follows its contents' height, so a page change eases instead of jumping.
  const inner = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState<number>()
  useLayoutEffect(() => {
    const el = inner.current
    if (!el) return
    const watch = new ResizeObserver(() => setHeight(el.offsetHeight))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  return (
    <div className={s.page}>
      <SitePicture />

      <header className={s.bar}>
        {/* A full load: the home page is the website, outside the app. */}
        <a className={s.logo} href="/">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/home/a/studysquare-mark.svg" width={30} height={30} alt="" />
          StudySquare
        </a>
        <div className={s.side}>
          <TopLink path={path} />
        </div>
      </header>

      <main className={s.main}>
        <div className={s.card} style={{ height }}>
          <div ref={inner} className={s.inner}>
            <div key={path} className={s.fresh}>
              {children}
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
