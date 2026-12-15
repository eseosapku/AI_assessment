import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// The home page is a plain page in public/home. "/" is rewritten (next.config.js)
// to app/website/route.ts, which sends the same page from the server's own code,
// so it never depends on the host keeping public/ next to the server.
// These read the files as they will be deployed.
const root = process.cwd()
const html = readFileSync(join(root, 'public/home/index.html'), 'utf8')

describe('home page', () => {
  it('is what a browser gets at "/", while moves inside the app still reach app/page.tsx', async () => {
    const config = require(join(root, 'next.config.js'))
    const { beforeFiles } = await config.rewrites()
    expect(beforeFiles).toContainEqual({
      source: '/',
      destination: '/website',
      missing: [{ type: 'header', key: 'rsc' }],
    })
  })

  it('is sent by app/website/route.ts exactly as it sits in public/home', async () => {
    const { GET } = await import('@/app/website/route')
    const res = GET()
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8')
    expect(res.headers.get('cache-control')).toBe('public, max-age=0, must-revalidate')
    expect(await res.text()).toBe(html)
  })

  it('has every file it asks for', () => {
    const asked = [...html.matchAll(/["' ,](\/home\/[\w./-]+)/g)].map((m) => m[1])
    expect(asked.length).toBeGreaterThan(10)
    for (const u of asked) expect(existsSync(join(root, 'public', u)), u).toBe(true)
    for (const f of ['clips.js', 'j/live.js', 'share.jpg', 'd/poster-1500.webp', 'd/poster-2400.avif']) {
      expect(existsSync(join(root, 'public/home', f)), f).toBe(true)
    }
  })

  it('logs in and signs up on this site, with Log in in the bar on every screen', () => {
    expect(html).toMatch(/<header>[\s\S]*href="\/login"[\s\S]*href="\/signup"[\s\S]*<\/header>/)
    expect(html).not.toContain('https://www.studysquare.org/login')
    const css = readFileSync(join(root, 'public/home/site.css'), 'utf8')
    expect(css).not.toMatch(/\.login\{[^}]*display:\s*none/)
  })

  it('sends old sign-in links and old section links to their new places', () => {
    expect(html).toContain("/[?&]auth=(login|signup)(&|$)/")
    for (const [from, to] of [['#pricing', '#price'], ['#studylab', '#learn'], ['#exam-prep', '#price']]) {
      expect(html).toContain(`'${from}':'${to}'`)
    }
  })

  it('sends someone already signed in to their own page, the way app/page.tsx does', () => {
    expect(html).toContain("localStorage.getItem('user')")
    expect(html).toContain("'/complete-profile'")
    expect(html).toContain("'/dashboard'")
    expect(html).toContain("'/welcome'")
  })

  it('claims no exam the app does not prepare for', () => {
    expect(html).not.toMatch(/\bSAT\b/)
  })
})
