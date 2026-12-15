import { NextRequest, NextResponse } from 'next/server'
import { artPathFor } from '@/lib/studylab/gap-art'

/**
 * The chapter pictures for a handful of chapters: GET ?ids=6,12 ->
 * { art: { "6": "/gap-art/life-plant-nutrition.v1.svg" } }. Chapters with no
 * picture are left out. Reads the picture map only, never the database, so
 * the results page can show each topic's chapter without shipping the map.
 */
export async function GET(request: NextRequest) {
  const ids = (request.nextUrl.searchParams.get('ids') ?? '')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 60)
  const art: Record<string, string> = {}
  for (const id of new Set(ids)) {
    const path = artPathFor(id)
    if (path) art[String(id)] = path
  }
  return NextResponse.json({ art }, { headers: { 'Cache-Control': 'public, max-age=3600' } })
}
