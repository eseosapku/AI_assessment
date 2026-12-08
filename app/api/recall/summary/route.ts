import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { bucketForecast } from '@/lib/recall/forecast'
import { NO_SOURCE } from '@/lib/recall/card-view'
import { deckSources } from '@/lib/recall/sources'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function GET(request: NextRequest) {
  const userId = String(request.nextUrl.searchParams.get('user_id') ?? '').trim()
  if (!UUID_RE.test(userId)) {
    return NextResponse.json({ error: 'Valid user_id required' }, { status: 400 })
  }

  const rawOffset = Number(request.nextUrl.searchParams.get('tz_offset'))
  const offsetMin = Number.isFinite(rawOffset) ? Math.round(Math.min(840, Math.max(-840, rawOffset))) : 0

  try {
    // One read of the cards and one clock, so due_today, the forecast and each
    // deck's due_count can never disagree.
    const cardsRes = await db.query(
      `SELECT deck_id, due_at, interval_days FROM recall_cards WHERE user_id = $1`,
      [userId],
    )
    const decksRes = await db.query(
      `SELECT id, user_id, title, subject, created_at
       FROM recall_decks
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [userId],
    )
    const now = new Date()
    const forecast = bucketForecast(cardsRes.rows, now, offsetMin)
    const perDeck = new Map<string, { cards: number; due: number }>()
    for (const c of cardsRes.rows as { deck_id: string; due_at: string | Date }[]) {
      const t = perDeck.get(String(c.deck_id)) ?? { cards: 0, due: 0 }
      t.cards += 1
      if (new Date(c.due_at).getTime() <= now.getTime()) t.due += 1
      perDeck.set(String(c.deck_id), t)
    }

    const sources = await deckSources(userId, decksRes.rows.map((d: { id: string }) => d.id))
    const decks = decksRes.rows.map((d: any) => ({ ...d, card_count: perDeck.get(String(d.id))?.cards ?? 0, due_count: perDeck.get(String(d.id))?.due ?? 0, ...(sources[String(d.id)] ?? NO_SOURCE) }))

    return NextResponse.json({
      due_today: forecast.today,
      total_cards: cardsRes.rows.length,
      decks,
      forecast,
      storage: 'database',
    })
  } catch (error: any) {
    if (String(error?.message ?? '').includes('recall_')) {
      return NextResponse.json({ fallback: true, error: 'Recall tables not migrated' }, { status: 503 })
    }
    console.error('Recall summary error:', error)
    return NextResponse.json({ error: 'Failed to load recall summary' }, { status: 500 })
  }
}
