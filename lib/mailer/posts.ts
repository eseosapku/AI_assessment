/** Articles and announcements: written in admin, sent once to everyone they are for. */
import { createHmac, timingSafeEqual } from 'crypto'
import { db as defaultDb, type Database } from '@/lib/db'

export const AUDIENCES = {
  students: { label: 'All students', where: `u.role = 'student'` },
  subscribed: { label: 'Students with a subscription', where: `u.role = 'student' AND u.subscription_status = 'active' AND u.subscription_expires_at > NOW()` },
  free: { label: 'Students without a subscription', where: `u.role = 'student' AND NOT (COALESCE(u.subscription_status, '') = 'active' AND COALESCE(u.subscription_expires_at, 'epoch') > NOW())` },
  teachers: { label: 'Teachers', where: `u.role = 'teacher'` },
} as const
export type Audience = keyof typeof AUDIENCES

export interface Post { id: string; subject: string; body: string; audience: Audience }
export type Draft = Omit<Post, 'id'>

export function readDraft(raw: unknown): Draft | { error: string } {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  // One line: a line break in a subject would start a new header.
  const subject = String(o.subject ?? '').replace(/\s+/g, ' ').trim()
  const body = String(o.body ?? '').replace(/\r/g, '').trim()
  const audience = String(o.audience ?? '')
  if (!subject || subject.length > 120) return { error: 'Write a subject of up to 120 characters.' }
  if (body.length < 20) return { error: 'Write the email first.' }
  if (body.length > 20_000) return { error: 'That’s too long for one email.' }
  if (!Object.hasOwn(AUDIENCES, audience)) return { error: 'Choose who it’s for.' }
  return { subject, body, audience: audience as Audience }
}

const HOUR = 36e5

function codeAt(draft: Draft, adminId: string, hour: number): string {
  const secret = (process.env.EMAIL_LINK_SECRET ?? process.env.JWT_SECRET ?? process.env.FLW_SECRET_KEY ?? '').trim()
  if (!secret) throw new Error('Sending needs EMAIL_LINK_SECRET or JWT_SECRET.')
  const mac = createHmac('sha256', `studysquare-email-send:${secret}`).update(JSON.stringify([adminId, hour, draft.subject, draft.body, draft.audience])).digest()
  return String(mac.readUIntBE(0, 6) % 1e8).padStart(8, '0')
}

/**
 * The code that lets an announcement go out. It arrives only in the test email,
 * so whoever sends has the admin's inbox and has seen this very email: one
 * changed word needs a new test. Good for one to two hours.
 */
export const sendCode = (draft: Draft, adminId: string, now = Date.now()) => codeAt(draft, adminId, Math.floor(now / HOUR))

export function codeMatches(given: unknown, draft: Draft, adminId: string, now = Date.now()): boolean {
  const text = String(given ?? '').replace(/\D/g, '')
  if (text.length !== 8) return false
  const hour = Math.floor(now / HOUR)
  return [hour, hour - 1].some((h) => timingSafeEqual(Buffer.from(text), Buffer.from(codeAt(draft, adminId, h))))
}

const WANTS = `u.email LIKE '%@%' AND COALESCE((SELECT s.news FROM email_settings s WHERE s.user_id = u.id), TRUE)`

export async function countAudience(audience: Audience, database: Database = defaultDb): Promise<number> {
  const { rows } = await database.query(`SELECT COUNT(*)::int AS n FROM users u WHERE ${AUDIENCES[audience].where} AND ${WANTS}`)
  return Number(rows[0]?.n) || 0
}

/** Who still has to get this post. */
export async function postRecipients(post: Post, limit: number, database: Database = defaultDb): Promise<{ id: string; name: string; email: string }[]> {
  const { rows } = await database.query(
    `SELECT u.id, u.name, u.email FROM users u
      WHERE ${AUDIENCES[post.audience].where} AND ${WANTS}
        AND NOT EXISTS (SELECT 1 FROM email_log l WHERE l.user_id = u.id AND l.kind = 'news' AND l.about = $1)
      ORDER BY u.id LIMIT $2`,
    [post.id, limit],
  )
  return rows.map((r) => ({ id: String(r.id), name: String(r.name ?? ''), email: String(r.email).trim() }))
}
