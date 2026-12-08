import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { toCardView } from '@/lib/recall/card-view'
import { deckSources } from '@/lib/recall/sources'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function GET(request: NextRequest) {
  const userId = String(request.nextUrl.searchParams.get('user_id') ?? '').trim()
  const limit = Math.min(1000, Math.max(1, Number(request.nextUrl.searchParams.get('limit') ?? 1000)))

  if (!UUID_RE.test(userId)) {
    return NextResponse.json({ error: 'Valid user_id required' }, { status: 400 })
  }

  try {
    const columns = (withRating: boolean) => `id, deck_id, user_id, front, back, front_image_url, front_diagram_svg,
              hint, subject, ease_factor, interval_days, repetitions, due_at,
              last_reviewed_at, ${withRating ? 'last_rating, ' : ''}created_at`
    const run = (withRating: boolean) =>
      db.query(
        `SELECT ${columns(withRating)}
         FROM recall_cards
         WHERE user_id = $1 AND due_at <= NOW()
         ORDER BY due_at ASC
         LIMIT $2`,
        [userId, limit],
      )
    let result
    try {
      result = await run(true)
    } catch (error) {
      // 42703: recall_cards.last_rating is missing on an older database.
      if ((error as { code?: string })?.code !== '42703') throw error
      result = await run(false)
    }
    const sources = await deckSources(userId, result.rows.map((r: { deck_id: string }) => r.deck_id))
    const data = result.rows.map((r: any) => toCardView(r, sources[String(r.deck_id)]))
    return NextResponse.json({ data, cards: data, storage: 'database' })
  } catch (error: any) {
    if (String(error?.message ?? '').includes('recall_')) {
      return NextResponse.json({ fallback: true }, { status: 503 })
    }
    console.error('Recall due error:', error)
    return NextResponse.json({ error: 'Failed to load due cards' }, { status: 500 })
  }
}
