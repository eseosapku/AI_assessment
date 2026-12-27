import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makePayToken, PAY_LINK_DAYS, readPayToken } from './pay-link'

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
beforeEach(() => {
  vi.unstubAllEnvs()
  vi.stubEnv('PAY_LINK_SECRET', 'one')
})

describe('payment links', () => {
  it('name the student to the server and to nobody else', () => {
    const t = makePayToken(A)
    expect(readPayToken(t)).toBe(A)
    expect(t).not.toContain('aaaa')
    expect(Buffer.from(t, 'base64url').toString('hex')).not.toContain(A.replace(/-/g, ''))
  })
  it('stop working after a fortnight', () => {
    const t = makePayToken(A, 0)
    expect(readPayToken(t, (PAY_LINK_DAYS - 1) * 864e5)).toBe(A)
    expect(readPayToken(t, (PAY_LINK_DAYS + 1) * 864e5)).toBeNull()
  })
  it('refuse anything altered, made elsewhere, or not a token', () => {
    const t = makePayToken(A)
    expect(readPayToken((t[20] === 'A' ? 'B' : 'A') + t.slice(1))).toBeNull()
    expect(readPayToken(t.slice(0, 30) + (t[30] === 'A' ? 'B' : 'A') + t.slice(31))).toBeNull()
    expect(readPayToken(A)).toBeNull()
    expect(readPayToken(undefined)).toBeNull()
    vi.stubEnv('PAY_LINK_SECRET', 'two')
    expect(readPayToken(t)).toBeNull()
  })
})
