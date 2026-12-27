import { afterEach, describe, expect, it, vi } from 'vitest'
import { getSubscriptionStatus, initiateSubscription, verifyPayment } from './flutterwave-client'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('browser payment payloads', () => {
  it('opens a monthly checkout with the selected currency', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      Response.json({ checkoutUrl: 'https://pay', paymentReference: 'ref' }))
    vi.stubGlobal('fetch', fetchMock)
    await initiateSubscription({ userId: 'user-1' }, { currency: 'rwf', method: null })
    const [, init] = fetchMock.mock.calls[0]
    expect(JSON.parse(String(init?.body))).toEqual({
      user_id: 'user-1',
      currency: 'RWF',
    })
  })

  it('says a parent’s payment is for the link, never for a user id', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      Response.json({ checkoutUrl: 'https://pay', paymentReference: 'ref' }))
    vi.stubGlobal('fetch', fetchMock)
    await initiateSubscription({ payToken: 'tok' }, { currency: 'RWF', method: 'momo' })
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ pay_token: 'tok', currency: 'RWF', method: 'momo' })
  })

  it('includes an applied referral code in the checkout request', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      Response.json({ checkoutUrl: 'https://pay', paymentReference: 'ref' }))
    vi.stubGlobal('fetch', fetchMock)
    await initiateSubscription({ userId: 'user-1' }, { currency: 'RWF', method: null, referralCode: 'SAVE40' })
    const [, init] = fetchMock.mock.calls[0]
    expect(JSON.parse(String(init?.body))).toMatchObject({ referral_code: 'SAVE40' })
  })

  it('sends both redirect identifiers to server-side verification', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => Response.json({ active: true }))
    vi.stubGlobal('fetch', fetchMock)
    await verifyPayment({ userId: 'user-1' }, 'tx-ref', '99')
    const [, init] = fetchMock.mock.calls[0]
    expect(JSON.parse(String(init?.body))).toMatchObject({ user_id: 'user-1', reference: 'tx-ref', transaction_id: '99' })
  })

  it('reads the current status route response shape', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({
      data: { isSubscribed: true, expiresAt: '2030-01-01T00:00:00.000Z' },
    })))
    await expect(getSubscriptionStatus('user-1')).resolves.toEqual({
      active: true,
      expiresAt: '2030-01-01T00:00:00.000Z',
      lastPaymentId: undefined,
    })
  })
})
