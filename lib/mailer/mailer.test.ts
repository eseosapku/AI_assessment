import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ALL_ON, canEmail, emailFor, localTime, zoneOf, type Person } from './rules'
import { makeEmailToken, readEmailToken } from './links'
import { codeMatches, readDraft, sendCode, type Draft } from './posts'
import { runMailer, type Outgoing } from './run'
import { readBody, TIPS, write, type Email } from './templates'

const ID = '0b5c1f0e-6a53-4a57-9d57-2f1b9f3c7a11'
const plan = { v: 1, examDate: '2027-02-20', days: [1, 2, 3, 4, 5], subjects: ['biology'], startedOn: '2027-01-01' }
// Thursday 7 January 2027. Kigali is two hours ahead of UTC.
const at = (hour: number, day = '2027-01-07') => new Date(Date.parse(`${day}T00:00:00Z`) + (hour - 2) * 36e5)
const person = (over: Partial<Person> = {}): Person => ({
  id: ID, name: 'Aline Uwase', email: 'aline@school.rw', country: 'RW', createdAt: new Date('2026-12-01T10:00:00Z'),
  subscription: { status: 'free', expiresAt: null }, plan, prefs: ALL_ON, quizzes: 3,
  did: [{ at: at(17, '2027-01-06'), pct: 70, subject: 'Biology' }], cardsDue: 0, homework: [], sent: [], ...over,
})
const kind = (p: Person, now: Date) => emailFor(p, now)?.email.kind ?? null

beforeEach(() => vi.stubEnv('JWT_SECRET', 'a-secret-for-tests'))
afterEach(() => vi.unstubAllEnvs())

describe('who gets which email', () => {
  it('reads the clock where the student is', () => {
    expect(localTime(new Date('2027-01-07T22:30:00Z'), zoneOf('RW'))).toEqual({ day: '2027-01-08', hour: 0 })
    expect(localTime(new Date('2027-01-07T22:30:00Z'), zoneOf('NG'))).toEqual({ day: '2027-01-07', hour: 23 })
  })

  it('reminds on a study day, after school, unless they already studied', () => {
    expect(kind(person(), at(17))).toBe('session')
    expect(kind(person(), at(10))).toBeNull()
    expect(kind(person(), at(22))).toBeNull()
    expect(kind(person({ did: [{ at: at(15), pct: 50 }] }), at(17))).toBeNull()
    expect(kind(person(), at(17, '2027-01-09'))).toBeNull() // a Saturday, not one of their days
    expect(kind(person({ plan: null }), at(17))).toBeNull()
  })

  it('stops reminding someone who has been away a fortnight, or whose exams are over', () => {
    expect(kind(person({ did: [{ at: at(17, '2026-12-20') }] }), at(17))).toBeNull()
    expect(kind(person({ plan: { ...plan, examDate: '2027-01-05' } }), at(17))).toBeNull()
  })

  it('sends one email a day at most, news aside', () => {
    expect(kind(person({ sent: [{ kind: 'homework', about: 'x', at: at(16) }] }), at(17))).toBeNull()
    expect(kind(person({ sent: [{ kind: 'news', about: 'x', at: at(16) }] }), at(17))).toBe('session')
  })

  it('welcomes a new student once, and nudges once if no quiz followed', () => {
    const fresh = person({ createdAt: at(9), plan: null, quizzes: 0, did: [] })
    expect(kind(fresh, at(11))).toBe('welcome')
    expect(kind({ ...fresh, sent: [{ kind: 'welcome', about: 'once', at: at(11) }] }, at(17, '2027-01-08'))).toBeNull()
    const later = { ...fresh, sent: [{ kind: 'welcome', about: 'once', at: at(11) }] }
    expect(kind(later, at(17, '2027-01-10'))).toBe('first')
    expect(kind({ ...later, sent: [...later.sent, { kind: 'first', about: 'once', at: at(17, '2027-01-10') }] }, at(17, '2027-01-11'))).toBeNull()
    expect(kind({ ...later, quizzes: 1 }, at(17, '2027-01-10'))).toBeNull()
  })

  it('does not welcome accounts made long before the emails began', () => {
    expect(kind(person({ plan: null, quizzes: 0, did: [] }), at(17))).toBeNull()
  })

  it('says a subscription is ending, then that it ended, each once and whatever is turned off', () => {
    const off = { reminders: false, weekly: false, news: false }
    const ends = (d: string, extra: Partial<Person> = {}) => person({ prefs: off, subscription: { status: 'active', expiresAt: at(12, d) }, ...extra })
    expect(kind(ends('2027-01-10'), at(9))).toBe('ending')
    expect(kind(ends('2027-01-12'), at(9))).toBeNull()
    expect(kind(ends('2027-01-10', { sent: [{ kind: 'ending', about: '2027-01-10', at: at(9, '2027-01-07') }] }), at(9, '2027-01-08'))).toBeNull()
    expect(kind(ends('2027-01-06'), at(9))).toBe('ended')
    expect(kind(ends('2026-12-20'), at(9))).toBeNull()
  })

  it('puts homework due tomorrow ahead of the session', () => {
    const homework = [{ id: 'hw1', title: 'Cells', dueAt: at(23, '2027-01-08') }]
    expect(emailFor(person({ homework }), at(17))).toMatchObject({ about: 'hw1', email: { kind: 'homework', today: false } })
    expect(kind(person({ homework, sent: [{ kind: 'homework', about: 'hw1', at: at(17, '2027-01-06') }] }), at(17))).toBe('session')
    expect(kind(person({ homework: [{ id: 'hw1', title: 'Cells', dueAt: at(23, '2027-01-10') }] }), at(17))).toBe('session')
  })

  it('sums up the week on Sunday', () => {
    const did = [{ at: at(17, '2027-01-04'), pct: 80, subject: 'Biology' }, { at: at(17, '2027-01-06'), pct: 60, subject: 'Physics' }, { at: at(18, '2027-01-06') }, { at: at(17, '2027-01-02'), pct: 10, subject: 'Old' }]
    expect(emailFor(person({ did }), at(17, '2027-01-10'))?.email).toMatchObject({ kind: 'weekly', days: 2, quizzes: 2, average: 70, best: { subject: 'Biology', pct: 80 } })
    expect(kind(person({ did, prefs: { ...ALL_ON, weekly: false } }), at(17, '2027-01-10'))).toBeNull()
  })

  it('respects what is turned off and skips addresses that cannot receive', () => {
    expect(kind(person({ prefs: { ...ALL_ON, reminders: false } }), at(17))).toBeNull()
    expect(kind(person({ email: 'aline@example.com' }), at(17))).toBeNull()
    expect(canEmail('no-at-sign')).toBe(false)
    expect(canEmail('a@b.test')).toBe(false)
    expect(canEmail('testimony@gmail.com')).toBe(true)
  })
})

const EVERY: Email[] = [
  { kind: 'welcome', name: 'Aline', hasPlan: false, tried: false },
  { kind: 'first', name: 'Aline' },
  { kind: 'session', name: 'Aline', streak: 4, daysToExam: 44, cardsDue: 1, paid: true },
  { kind: 'homework', name: 'Aline', id: 'a b', title: 'Cells & <b>tissues</b>', today: false },
  { kind: 'weekly', name: 'Aline', days: 1, quizzes: 1, average: 70, best: { subject: 'Biology', pct: 80 }, cardsDue: 3, tip: 2 },
  { kind: 'weekly', name: 'Aline', days: 0, quizzes: 0, average: null, best: null, cardsDue: 0, tip: -1 },
  { kind: 'ending', name: 'Aline', until: '2027-01-10', today: '2027-01-07' },
  { kind: 'ended', name: 'Aline', until: '2027-01-06', today: '2027-01-07' },
  { kind: 'news', name: 'Aline', subject: 'New this month', body: 'Hi {name}\n\n# A heading\n\n- one\n- two\n\nRead [this](https://studysquare.org/x?a=1&b=2) <script>' },
]

describe('what the emails say', () => {
  const o = { site: 'https://www.studysquare.org/', stop: 'https://www.studysquare.org/email/T' }
  it.each(EVERY.map((e) => [e.kind, e] as const))('%s: has a subject, a plain copy and a way to stop', (_, e) => {
    const w = write(e, o)
    expect(w.subject.length).toBeGreaterThan(5)
    expect(w.subject.length).toBeLessThan(70)
    for (const part of [w.html, w.text]) {
      expect(part).toContain(o.stop)
      expect(part).not.toMatch(/undefined|null|NaN|\bplan ends\b/)
      expect(part).not.toContain('studysquare.org//')
    }
  })
  it('never lets typed words become HTML', () => {
    expect(write(EVERY[3], o).html).toContain('Cells &amp; &lt;b&gt;tissues&lt;/b&gt;')
    const news = write(EVERY[8], o)
    expect(news.html).not.toContain('<script>')
    expect(news.html).toContain('href="https://studysquare.org/x?a=1&amp;b=2"')
    expect(news.text).toContain('this (https://studysquare.org/x?a=1&b=2)')
    expect(news.html).toContain('Hi Aline')
  })
  it('reads headings, lists and paragraphs', () => {
    expect(readBody('# T\n\none\ntwo\n\n- a\n- b')).toEqual([{ h: 'T' }, { p: 'one\ntwo' }, { list: ['a', 'b'] }])
  })
  it('says singular things in the singular', () => {
    expect(write({ kind: 'session', name: 'A', streak: 0, daysToExam: 1, cardsDue: 1, paid: false }, o).text).toMatch(/1 day to your exams[\s\S]*1 Recall card is due/)
    expect(TIPS.length).toBeGreaterThan(5)
  })
})

describe('links and codes', () => {
  it('opens only its own links', () => {
    const t = makeEmailToken(ID)
    expect(t).toMatch(/^[A-Za-z0-9_-]{59}$/)
    expect(readEmailToken(t)).toBe(ID)
    expect(readEmailToken(`${t.slice(0, 30)}${t[30] === 'A' ? 'B' : 'A'}${t.slice(31)}`)).toBeNull()
    expect(readEmailToken(ID)).toBeNull()
  })
  it('a send code fits one draft, one admin and the next hour', () => {
    const d: Draft = { subject: 'S', body: 'Some words for everyone', audience: 'students' }
    const now = 1_800_000_000_000
    const code = sendCode(d, ID, now)
    expect(code).toMatch(/^\d{8}$/)
    expect(codeMatches(`${code.slice(0, 4)} ${code.slice(4)}`, d, ID, now + 36e5)).toBe(true)
    expect(codeMatches(code, d, ID, now + 3 * 36e5)).toBe(false)
    expect(codeMatches(code, { ...d, body: 'Some words for everyone!' }, ID, now)).toBe(false)
    expect(codeMatches(code, d, 'someone-else', now)).toBe(false)
    expect(codeMatches('', d, ID, now)).toBe(false)
  })
  it('refuses half-written drafts and unknown audiences', () => {
    expect(readDraft({ subject: 'Hi\nBcc: x', body: 'Long enough to be sent.', audience: 'free' })).toMatchObject({ subject: 'Hi Bcc: x' })
    expect(readDraft({ subject: 'Hi', body: 'Long enough to be sent.', audience: 'constructor' })).toHaveProperty('error')
    expect(readDraft({ subject: '', body: 'Long enough to be sent.', audience: 'free' })).toHaveProperty('error')
  })
})

/** A database that knows two students and keeps a log. */
function fake(opts: { posts?: { id: string; subject: string; body: string; audience: string }[]; already?: number } = {}) {
  const users = ['1', '2', '3'].map((n) => ({
    id: ID.replace(/1$/, n), name: `Student ${n}`, email: n === '3' ? 'broken' : `s${n}@school.rw`, country: 'RW', created_at: at(9), subscription_status: 'free', subscription_expires_at: null, study_plan: null,
  }))
  const log: { id: number; user: string; kind: string; about: string }[] = []
  const posts = (opts.posts ?? []).map((p) => ({ ...p, status: 'sending' }))
  const query = async (sql: string, v: unknown[] = []) => {
    if (/FROM users\s+WHERE role = 'student'/.test(sql)) return { rows: v[0] ? [] : users }
    if (/COUNT\(\*\)::int AS n FROM email_log/.test(sql)) return { rows: [{ n: opts.already ?? 0 }] }
    if (/^INSERT INTO email_log/.test(sql)) {
      const [user, kind, about] = v.length === 3 ? (v as string[]) : [v[0] as string, 'news', v[1] as string]
      if (log.some((l) => l.user === user && l.kind === kind && l.about === about)) return { rows: [] }
      log.push({ id: log.length + 1, user, kind, about })
      return { rows: [{ id: log.length }] }
    }
    if (/^DELETE FROM email_log/.test(sql)) { log.splice(log.findIndex((l) => l.id === v[0]), 1); return { rows: [] } }
    if (/FROM email_posts WHERE status/.test(sql)) return { rows: posts.filter((p) => p.status === 'sending') }
    if (/^UPDATE email_posts/.test(sql)) { posts.find((p) => p.id === v[0])!.status = 'sent'; return { rows: [] } }
    if (/SELECT status FROM email_posts/.test(sql)) return { rows: posts.filter((p) => p.id === v[0]) }
    if (/kind = 'news' AND l\.about/.test(sql)) return { rows: users.filter((u) => !log.some((l) => l.user === u.id && l.kind === 'news' && l.about === v[0])) }
    return { rows: [] }
  }
  return { db: { query } as never, log, posts }
}

describe('a round of sending', () => {
  const base = { now: at(11), site: 'https://www.studysquare.org', dailyMax: 100 }
  it('sends each email once, however often it runs', async () => {
    const f = fake()
    const out: Outgoing[] = []
    const deliver = async (m: Outgoing) => { out.push(m) }
    expect(await runMailer({ ...base, send: true, deliver, database: f.db })).toMatchObject({ counts: { welcome: 2 }, stopped: null })
    await runMailer({ ...base, send: true, deliver, database: f.db })
    expect(out.map((m) => m.to).sort()).toEqual(['s1@school.rw', 's2@school.rw'])
    expect(out[0].stopNow).toContain('&g=reminders')
  })
  it('only counts when sending is off', async () => {
    const f = fake()
    const deliver = vi.fn()
    expect(await runMailer({ ...base, send: false, deliver, database: f.db })).toMatchObject({ sending: false, counts: { welcome: 2 } })
    expect(deliver).not.toHaveBeenCalled()
    expect(f.log).toEqual([])
  })
  it('stops at the daily limit', async () => {
    const f = fake({ already: 99 })
    const deliver = vi.fn(async () => {})
    expect(await runMailer({ ...base, send: true, deliver, database: f.db, lanes: 1 })).toMatchObject({ stopped: 'daily limit', counts: { welcome: 1 } })
    expect(deliver).toHaveBeenCalledTimes(1)
  })
  it('gives an email back when the server refuses us, and keeps it when the address is dead', async () => {
    const f = fake()
    const auth = Object.assign(new Error('Invalid login'), { code: 'EAUTH', responseCode: 535 })
    expect(await runMailer({ ...base, send: true, deliver: async () => { throw auth }, database: f.db, lanes: 1 })).toMatchObject({ stopped: 'mail server', failed: 1 })
    expect(f.log).toEqual([])
    const dead = Object.assign(new Error('No such user'), { code: 'EENVELOPE', responseCode: 550 })
    expect(await runMailer({ ...base, send: true, deliver: async () => { throw dead }, database: f.db, lanes: 1 })).toMatchObject({ stopped: null, failed: 2 })
    expect(f.log).toHaveLength(2)
    const full = Object.assign(new Error('550 5.4.5 Daily user sending limit exceeded'), { code: 'EENVELOPE', responseCode: 550 })
    const g = fake()
    expect(await runMailer({ ...base, send: true, deliver: async () => { throw full }, database: g.db, lanes: 1 })).toMatchObject({ stopped: 'mail server' })
    expect(g.log).toEqual([])
  })
  it('sends an article to everyone once and then marks it sent', async () => {
    const f = fake({ posts: [{ id: 'p1', subject: 'News', body: 'Hi {name}, words.', audience: 'students' }] })
    const out: Outgoing[] = []
    await runMailer({ ...base, now: at(22), send: true, deliver: async (m) => { out.push(m) }, database: f.db })
    expect(out.map((m) => m.to).sort()).toEqual(['s1@school.rw', 's2@school.rw'])
    expect(f.posts[0].status).toBe('sent')
  })
})
