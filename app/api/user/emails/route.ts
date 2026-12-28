import { NextRequest, NextResponse } from 'next/server'
import { loadPrefs, readPrefs, savePrefs } from '@/lib/mailer/load'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/** Which emails this person gets, for Settings. */
export async function GET(request: NextRequest) {
  const userId = String(request.nextUrl.searchParams.get('user_id') ?? '').trim()
  if (!UUID_RE.test(userId)) return NextResponse.json({ error: 'A valid user_id is required' }, { status: 400 })
  try {
    return NextResponse.json({ data: await loadPrefs(userId) })
  } catch (error) {
    console.error('Email settings read error:', error)
    return NextResponse.json({ error: 'Could not load your email settings.' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  const body = await request.json().catch(() => null)
  const userId = String(body?.user_id ?? '').trim()
  if (!UUID_RE.test(userId)) return NextResponse.json({ error: 'A valid user_id is required' }, { status: 400 })
  try {
    if (!(await savePrefs(userId, readPrefs(body?.prefs)))) return NextResponse.json({ error: 'That didn’t save. Try again later.' }, { status: 503 })
    return NextResponse.json({ data: await loadPrefs(userId) })
  } catch (error) {
    console.error('Email settings save error:', error)
    return NextResponse.json({ error: 'That didn’t save. Try again.' }, { status: 500 })
  }
}
