/**
 * One round of sending. Called every few minutes; it does what fits in the time
 * it is given and the next call carries on. A line goes in the log before each
 * email is handed over, so two rounds at once, or one that dies halfway, can
 * never send the same email twice.
 */
import { db as defaultDb, type Database } from '@/lib/db'
import { isMissingTable } from '@/lib/pg-errors'
import { loadPeople as loadPeopleFrom } from './load'
import { makeEmailToken } from './links'
import { postRecipients, type Post } from './posts'
import { canEmail, emailFor, GROUP, type EmailKind } from './rules'
import { write, type Email, type Written } from './templates'

export interface Outgoing extends Written { to: string; stop: string; /** One-click unsubscribe; none on emails about a payment. */ stopNow: string | null }

export interface RunOptions {
  now?: Date
  /** Really send. Otherwise it only counts who would get what. */
  send: boolean
  site: string
  /** The most emails in any 24 hours, everything counted. */
  dailyMax: number
  budgetMs?: number
  /** At once. Gmail closes accounts that open many connections. */
  lanes?: number
  deliver: (mail: Outgoing) => Promise<void>
  database?: Database
  clock?: () => number
}

export interface RunReport {
  sending: boolean
  looked: number
  counts: Partial<Record<EmailKind, number>>
  failed: number
  /** Why it stopped early, if it did. */
  stopped: 'time' | 'daily limit' | 'mail server' | null
}

/** The server said no to this address, rather than to us. */
const isBadAddress = (e: unknown) => {
  const { code, responseCode } = (e ?? {}) as { code?: string; responseCode?: number }
  return code === 'EENVELOPE' && !!responseCode && [501, 510, 511, 513, 550, 551, 553].includes(responseCode) && !/5\.4\.5|limit|quota/i.test(String((e as Error).message))
}

export function addressed(email: Email, userId: string, to: string, site: string): Outgoing {
  const base = site.replace(/\/$/, '')
  const token = makeEmailToken(userId)
  const stop = `${base}/email/${token}`
  return { ...write(email, { site: base, stop }), to, stop, stopNow: GROUP[email.kind] === 'account' ? null : `${base}/api/email/stop?t=${token}&g=${GROUP[email.kind]}` }
}

export async function runMailer(o: RunOptions): Promise<RunReport> {
  const database = o.database ?? defaultDb
  const clock = o.clock ?? Date.now
  const now = o.now ?? new Date()
  const until = clock() + (o.budgetMs ?? 20_000)
  const report: RunReport = { sending: o.send, looked: 0, counts: {}, failed: 0, stopped: null }

  let left = o.dailyMax
  if (o.send) {
    // Without its tables nothing could stop a second copy, so nothing is sent.
    const { rows } = await database.query(`SELECT COUNT(*)::int AS n FROM email_log WHERE sent_at > NOW() - INTERVAL '24 hours'`)
    left -= Number(rows[0]?.n) || 0
  }

  async function one(userId: string, to: string, email: Email, about: string): Promise<void> {
    if (report.stopped) return
    if (clock() > until) { report.stopped = 'time'; return }
    if (left <= 0) { report.stopped = 'daily limit'; return }
    if (o.send) {
      left--
      const { rows } = await database.query(
        'INSERT INTO email_log (user_id, kind, about) VALUES ($1, $2, $3) ON CONFLICT (user_id, kind, about) DO NOTHING RETURNING id',
        [userId, email.kind, about.slice(0, 80)],
      )
      if (!rows[0]) { left++; return }
      try {
        await o.deliver(addressed(email, userId, to, o.site))
      } catch (error) {
        report.failed++
        // A dead address keeps its line, so it isn't tried again. Anything else is ours: undo, stop, try next round.
        if (isBadAddress(error)) return
        await database.query('DELETE FROM email_log WHERE id = $1', [rows[0].id]).catch(() => {})
        report.stopped = 'mail server'
        console.error('Mailer: the mail server refused:', (error as Error)?.message ?? error)
        return
      }
    }
    report.counts[email.kind] = (report.counts[email.kind] ?? 0) + 1
  }

  async function all(jobs: (() => Promise<void>)[]): Promise<void> {
    let next = 0
    await Promise.all(Array.from({ length: Math.min(o.lanes ?? 3, jobs.length) }, async () => {
      while (next < jobs.length && !report.stopped) await jobs[next++]()
    }))
  }

  let after: string | null = null
  while (!report.stopped) {
    if (clock() > until) { report.stopped = 'time'; break }
    const people = await loadPeopleFrom(after, database)
    if (!people.length) break
    after = people[people.length - 1].id
    report.looked += people.length
    await all(people.flatMap((p) => {
      const d = emailFor(p, now)
      return d ? [() => one(p.id, p.email, d.email, d.about)] : []
    }))
  }

  // Articles after everyone's own emails, with whatever room is left today.
  if (!report.stopped) {
    let posts: Post[] = []
    try {
      posts = (await database.query(`SELECT id, subject, body, audience FROM email_posts WHERE status = 'sending' ORDER BY created_at`)).rows as Post[]
    } catch (error) {
      if (!isMissingTable(error)) throw error
    }
    for (const post of posts) {
      while (!report.stopped) {
        const next = await postRecipients(post, 100, database)
        if (!next.length) {
          if (o.send) await database.query(`UPDATE email_posts SET status = 'sent', finished_at = NOW() WHERE id = $1 AND status = 'sending'`, [post.id])
          break
        }
        await all(next.map((r) => async () => {
          if (!canEmail(r.email)) {
            // Marked as done, or the list would never empty.
            if (o.send) await database.query(`INSERT INTO email_log (user_id, kind, about) VALUES ($1, 'news', $2) ON CONFLICT DO NOTHING`, [r.id, post.id])
            return
          }
          await one(r.id, r.email, { kind: 'news', name: r.name.trim().split(/\s+/)[0] || 'there', subject: post.subject, body: post.body }, post.id)
        }))
        if (!o.send) break
        // Stopped by the admin while this round was running.
        const { rows } = await database.query('SELECT status FROM email_posts WHERE id = $1', [post.id])
        if (rows[0]?.status !== 'sending') break
      }
    }
  }
  return report
}

export const sendingOn = () => process.env.EMAIL_SEND_ON?.trim() === 'true'
export const dailyMax = () => {
  const n = Number(process.env.EMAIL_DAILY_MAX)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 400
}
export const siteUrl = () => (process.env.NEXT_PUBLIC_APP_URL?.trim() || 'https://www.studysquare.org').replace(/\/$/, '')
