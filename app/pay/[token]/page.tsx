import type { Metadata } from 'next'
import PayPage from '@/components/plan/PayPage'
import { db } from '@/lib/db'
import { readPayToken } from '@/lib/pay-link'
import { isSubscriptionActive, type SubscriptionUser } from '@/lib/subscription'

export const metadata: Metadata = { title: 'Pay for StudySquare', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

/**
 * The page a student sends to whoever pays (lib/pay-link.ts). It shows a first
 * name, the price and nothing else about the account: no id, email or results.
 */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const userId = readPayToken(token)
  if (!userId) return <PayPage token={null} name="" country={null} activeUntil={null} active={false} />
  const { rows } = await db.query<SubscriptionUser & { name: string | null; country: string | null }>(
    'SELECT id, role, name, country, subscription_status, subscription_expires_at FROM users WHERE id = $1 LIMIT 1',
    [userId],
  )
  const user = rows[0]
  if (!user) return <PayPage token={null} name="" country={null} activeUntil={null} active={false} />
  return (
    <PayPage
      token={token}
      name={String(user.name ?? '').trim().split(/\s+/)[0] ?? ''}
      country={user.country}
      active={isSubscriptionActive(user)}
      activeUntil={user.subscription_expires_at ? new Date(user.subscription_expires_at).toISOString() : null}
    />
  )
}
