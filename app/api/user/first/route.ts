import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const STEPS = new Set(['paywall'])

/** The first time a student reaches a step that leaves no row of its own (lib/admin/new-students.ts). Never in anyone's way. */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null)
  const userId = String(body?.user_id ?? '')
  const step = String(body?.step ?? '')
  if (!UUID_RE.test(userId) || !STEPS.has(step)) return NextResponse.json({ error: 'Unknown step' }, { status: 400 })
  try {
    await db.query('INSERT INTO user_firsts (user_id, step) SELECT id, $2 FROM users WHERE id = $1 ON CONFLICT DO NOTHING', [userId, step])
  } catch {
    // Not switched on yet, or a passing fault: a missed count is not the student's problem.
  }
  return NextResponse.json({ ok: true })
}
