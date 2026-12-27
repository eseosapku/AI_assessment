/**
 * The link a student sends to whoever pays: /pay/<token>.
 *
 * The routes here trust a user id, so one must never appear in something meant
 * to be passed around. The token is the id and an end date, sealed with a key
 * only the server has: whoever holds the link can pay for that student and
 * nothing else.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DAY_S = 86_400
export const PAY_LINK_DAYS = 14

function key(): Buffer {
  const secret = (process.env.PAY_LINK_SECRET ?? process.env.FLW_SECRET_KEY ?? '').trim()
  if (!secret) throw new Error('Payment links need PAY_LINK_SECRET or FLW_SECRET_KEY.')
  return createHash('sha256').update(`studysquare-pay-link:${secret}`).digest()
}

export function makePayToken(userId: string, now = Date.now()): string {
  if (!UUID_RE.test(userId)) throw new Error('A valid user id is required')
  const body = Buffer.alloc(20)
  Buffer.from(userId.replace(/-/g, ''), 'hex').copy(body)
  body.writeUInt32BE(Math.floor(now / 1000) + PAY_LINK_DAYS * DAY_S, 16)
  const iv = randomBytes(12)
  const seal = createCipheriv('aes-256-gcm', key(), iv)
  const sealed = Buffer.concat([seal.update(body), seal.final()])
  return Buffer.concat([iv, sealed, seal.getAuthTag()]).toString('base64url')
}

/** Whose link this is; null when it is not one of ours, was altered, or has run out. */
export function readPayToken(token: unknown, now = Date.now()): string | null {
  const text = typeof token === 'string' ? token.trim() : ''
  if (!/^[A-Za-z0-9_-]{64}$/.test(text)) return null
  try {
    const raw = Buffer.from(text, 'base64url')
    const open = createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12))
    open.setAuthTag(raw.subarray(32))
    const body = Buffer.concat([open.update(raw.subarray(12, 32)), open.final()])
    if (body.readUInt32BE(16) * 1000 < now) return null
    const hex = body.subarray(0, 16).toString('hex')
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  } catch {
    return null
  }
}
