import { NextRequest, NextResponse } from 'next/server'
import { readEmailToken } from '@/lib/mailer/links'
import { loadPrefs, readPrefs, savePrefs } from '@/lib/mailer/load'

const GROUPS = ['reminders', 'weekly', 'news'] as const

/**
 * Turning emails off from an email, without signing in. Two callers: the mail
 * app's own Unsubscribe button (a form post with t and g in the address), and
 * the page at /email/<token>, which sends what each switch was moved to.
 * Only POST changes anything: mail scanners open every link they find.
 */
export async function POST(request: NextRequest) {
  const q = request.nextUrl.searchParams
  const json = (request.headers.get('content-type') ?? '').includes('json') ? await request.json().catch(() => null) : null
  const userId = readEmailToken(json?.token ?? q.get('t'))
  if (!userId) return NextResponse.json({ error: 'This link isn’t complete. Open it again from the email.' }, { status: 400 })
  const group = GROUPS.find((g) => g === q.get('g'))
  const change = json ? readPrefs(json.prefs) : group ? { [group]: false } : { reminders: false, weekly: false, news: false }
  try {
    if (!(await savePrefs(userId, change))) return NextResponse.json({ error: 'That didn’t save. Try again later.' }, { status: 503 })
    return NextResponse.json({ data: await loadPrefs(userId) })
  } catch (error) {
    console.error('Email stop error:', error)
    return NextResponse.json({ error: 'That didn’t save. Try again.' }, { status: 500 })
  }
}

/** Some mail apps open the address instead of posting to it: show the page, change nothing. */
export function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('t') ?? ''
  return new NextResponse(null, { status: 303, headers: { Location: `/email/${encodeURIComponent(token)}` } })
}
