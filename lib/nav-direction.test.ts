import { describe, expect, it } from 'vitest'
import { navDirection, routerMove } from './nav-direction'

describe('navDirection', () => {
  it('goes down the menu from Home to Practice', () => {
    expect(navDirection('/dashboard', '/practice')).toBe('nav-down')
  })

  it('goes up the menu from Progress to Home', () => {
    expect(navDirection('/progress', '/dashboard')).toBe('nav-up')
  })

  it('gives none for a route that is not in the menu', () => {
    expect(navDirection('/dashboard', '/results/abc')).toBe('none')
    expect(navDirection('/results/abc', '/dashboard')).toBe('none')
    expect(navDirection('/nowhere', '/elsewhere')).toBe('none')
  })

  it('gives none when both ends are the same menu item', () => {
    expect(navDirection('/practice', '/practice')).toBe('none')
    expect(navDirection('/classrooms', '/classrooms/abc')).toBe('none')
  })

  it('matches the longest prefix, so Gap Maps is not LearnSpace', () => {
    expect(navDirection('/studylab', '/studylab/gap-map')).toBe('nav-down')
    expect(navDirection('/studylab/gap-map', '/studylab')).toBe('nav-up')
    expect(navDirection('/studylab/gap-map/biology', '/studylab/42')).toBe('nav-up')
  })

  it('matches whole path segments only', () => {
    expect(navDirection('/dashboard', '/studylab-old')).toBe('none')
    expect(navDirection('/dashboard', '/practiced')).toBe('none')
  })

  it('puts Recall between Gap Maps and Progress', () => {
    expect(navDirection('/studylab/gap-map', '/recall')).toBe('nav-down')
    expect(navDirection('/recall', '/progress')).toBe('nav-down')
    expect(navDirection('/progress', '/recall/review')).toBe('nav-up')
  })

  it('puts Classes then Settings last', () => {
    expect(navDirection('/progress', '/classrooms')).toBe('nav-down')
    expect(navDirection('/classrooms', '/settings')).toBe('nav-down')
    expect(navDirection('/settings', '/dashboard')).toBe('nav-up')
  })

  it('ignores the query string and hash', () => {
    expect(navDirection('/dashboard', '/practice?chapter=12&textbook=3')).toBe('nav-down')
    expect(navDirection('/practice?mix=Biology', '/studylab/gap-map#tray')).toBe('nav-down')
  })

  it('counts the pages Practice owns in the menu as Practice', () => {
    expect(navDirection('/dashboard', '/exam-prep')).toBe('nav-down')
    expect(navDirection('/report-card', '/practice')).toBe('none')
  })
})

// Every router navigation asks for its move once, as it starts (instrumentation-client.ts).
describe('routerMove', () => {
  it('reads a link or router.push from the address bar, which still shows the page on screen', () => {
    expect(routerMove('/practice?chapter=12&textbook=3', 'push', '/dashboard')).toBe('nav-down')
    expect(routerMove('http://localhost:3000/dashboard', 'push', '/progress')).toBe('nav-up')
  })

  it('gives none for a replace on the same page', () => {
    expect(routerMove('/practice', 'replace', '/practice')).toBe('none')
  })

  it('gives none, never an error, for an address it cannot read', () => {
    expect(() => routerMove('http://[bad', 'push', '/dashboard')).not.toThrow()
    expect(routerMove('http://[bad', 'push', '/dashboard')).toBe('none')
    expect(routerMove('//:99999', 'push', '/dashboard')).toBe('none')
  })

  it('leaves Back and Forward a plain swap', () => {
    expect(routerMove('http://localhost:3000/dashboard', 'traverse', '/dashboard')).toBe('none')
    expect(routerMove('http://localhost:3000/practice', 'traverse', '/practice')).toBe('none')
  })
})
