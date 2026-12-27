import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { isMissingColumn } from '@/lib/pg-errors'
import { jsonbParam } from '@/lib/pg-json'
import { readPlan } from '@/lib/study-plan'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/**
 * The student's study plan settings (exam date, study days, subjects). The days
 * themselves are worked out in the browser (lib/study-plan.ts).
 *
 * `stored: false` means this database has no place for it yet
 * (migrations/add-study-plan.sql): the browser keeps its own copy until then.
 */
export async function GET(request: NextRequest) {
  const userId = String(request.nextUrl.searchParams.get('user_id') ?? '').trim()
  if (!UUID_RE.test(userId)) return NextResponse.json({ error: 'A valid user_id is required' }, { status: 400 })
  try {
    const { rows } = await db.query<{ study_plan: unknown }>('SELECT study_plan FROM users WHERE id = $1 LIMIT 1', [userId])
    if (!rows[0]) return NextResponse.json({ error: 'User not found' }, { status: 404 })
    return NextResponse.json({ data: readPlan(rows[0].study_plan), stored: true })
  } catch (error) {
    if (isMissingColumn(error)) return NextResponse.json({ data: null, stored: false })
    console.error('Study plan read error:', error)
    return NextResponse.json({ error: 'Could not load your plan.' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  const body = await request.json().catch(() => null)
  const userId = String(body?.user_id ?? '').trim()
  if (!UUID_RE.test(userId)) return NextResponse.json({ error: 'A valid user_id is required' }, { status: 400 })
  const plan = body?.plan === null ? null : readPlan(body?.plan)
  if (body?.plan !== null && !plan) return NextResponse.json({ error: 'Pick at least one study day and one subject.' }, { status: 400 })
  try {
    const { rows } = await db.query('UPDATE users SET study_plan = $2::jsonb, updated_at = NOW() WHERE id = $1 RETURNING id', [userId, plan ? jsonbParam(plan) : null])
    if (!rows[0]) return NextResponse.json({ error: 'User not found' }, { status: 404 })
    return NextResponse.json({ data: plan, stored: true })
  } catch (error) {
    if (isMissingColumn(error)) return NextResponse.json({ data: plan, stored: false })
    console.error('Study plan save error:', error)
    return NextResponse.json({ error: 'Your plan wasn’t saved. Try again.' }, { status: 500 })
  }
}
