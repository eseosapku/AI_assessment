/**
 * The link at the foot of every email, to turn emails off without signing in.
 * It carries the person's id sealed with a key only the server has, because the
 * routes here trust a user id and one must never sit in an email in the clear.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function key(): Buffer {
  const secret = (process.env.EMAIL_LINK_SECRET ?? process.env.JWT_SECRET ?? process.env.FLW_SECRET_KEY ?? '').trim()
  if (!secret) throw new Error('Email links need EMAIL_LINK_SECRET or JWT_SECRET.')
  return createHash('sha256').update(`studysquare-email-link:${secret}`).digest()
}

export function makeEmailToken(userId: string): string {
  if (!UUID_RE.test(userId)) throw new Error('A valid user id is required')
  const iv = randomBytes(12)
  const seal = createCipheriv('aes-256-gcm', key(), iv)
  const sealed = Buffer.concat([seal.update(Buffer.from(userId.replace(/-/g, ''), 'hex')), seal.final()])
  return Buffer.concat([iv, sealed, seal.getAuthTag()]).toString('base64url')
}

/** Whose link it is, or null. It never runs out: an old email must still be able to stop the next one. */
export function readEmailToken(token: unknown): string | null {
  const text = typeof token === 'string' ? token.trim() : ''
  if (!/^[A-Za-z0-9_-]{59}$/.test(text)) return null
  try {
    const raw = Buffer.from(text, 'base64url')
    const open = createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12))
    open.setAuthTag(raw.subarray(28))
    const hex = Buffer.concat([open.update(raw.subarray(12, 28)), open.final()]).toString('hex')
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  } catch {
    return null
  }
}
