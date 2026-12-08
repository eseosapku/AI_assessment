import { describe, expect, it } from 'vitest'
import { createMoveTracker, navDirection } from './nav-direction'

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

// Back and Forward carry no transition type, and by the time the router hears of
// them the address bar already shows the page being gone to. The tracker keeps
// the page on screen so the move can still be worked out, and reversed.
describe('createMoveTracker', () => {
  it('reads a link from the address bar, then Back and Forward from what was on screen', () => {
    const move = createMoveTracker('/dashboard')
    expect(move('/practice?chapter=12&textbook=3', 'push', '/dashboard')).toBe('nav-down')
    expect(move('http://localhost:3000/dashboard', 'traverse', '/dashboard')).toBe('nav-up')
    expect(move('http://localhost:3000/practice?chapter=12&textbook=3', 'traverse', '/practice')).toBe('nav-down')
  })

  it('gives none for a replace on the same page', () => {
    const move = createMoveTracker('/practice')
    expect(move('/practice', 'replace', '/practice')).toBe('none')
  })

  it('follows pages outside the menu, so the next Back is still right', () => {
    const move = createMoveTracker('/studylab/gap-map')
    expect(move('/results/abc', 'push', '/studylab/gap-map')).toBe('none')
    expect(move('http://localhost:3000/studylab/gap-map', 'traverse', '/studylab/gap-map')).toBe('none')
    expect(move('/progress', 'push', '/studylab/gap-map')).toBe('nav-down')
    expect(move('http://localhost:3000/studylab/gap-map', 'traverse', '/studylab/gap-map')).toBe('nav-up')
  })
})

describe('createMoveTracker peekTraverse', () => {
  it('tells the Back move before the router starts it, without moving the tracker', () => {
    const move = createMoveTracker('/dashboard')
    move('/practice', 'push', '/dashboard')
    expect(move.peekTraverse('http://localhost:3000/dashboard')).toBe('nav-up')
    expect(move.peekTraverse('http://localhost:3000/dashboard')).toBe('nav-up')
    expect(move('http://localhost:3000/dashboard', 'traverse', '/dashboard')).toBe('nav-up')
    expect(move.peekTraverse('http://localhost:3000/practice')).toBe('nav-down')
  })
})
