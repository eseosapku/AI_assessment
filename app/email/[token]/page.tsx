import type { Metadata } from 'next'
import EmailChoices from '@/components/email/EmailChoices'
import { readEmailToken } from '@/lib/mailer/links'
import { loadPrefs } from '@/lib/mailer/load'

export const metadata: Metadata = { title: 'Your emails from StudySquare', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

/** Where the link at the foot of every email leads. No sign-in, and nothing about the account is shown. */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const userId = readEmailToken(token)
  return <EmailChoices token={userId ? token : null} start={userId ? await loadPrefs(userId) : null} />
}
