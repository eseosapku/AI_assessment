import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { makePayToken } from '@/lib/pay-link'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/** POST /api/pay-link {user_id} → the path of a page anyone can pay this student's plan from. */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null)
  const userId = String(body?.user_id ?? '').trim()
  if (!UUID_RE.test(userId)) return NextResponse.json({ error: 'A valid user_id is required' }, { status: 400 })
  try {
    const { rows } = await db.query('SELECT id FROM users WHERE id = $1 LIMIT 1', [userId])
    if (!rows[0]) return NextResponse.json({ error: 'User not found' }, { status: 404 })
    return NextResponse.json({ path: `/pay/${makePayToken(userId)}` })
  } catch (error) {
    console.error('Pay link error:', error)
    return NextResponse.json({ error: 'Couldn’t make the link. Try again.' }, { status: 500 })
  }
}
