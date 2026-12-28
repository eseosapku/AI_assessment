import { NextResponse, type NextRequest } from 'next/server'
import { loadNewStudents } from '@/lib/admin/new-students'
import { requirePlatformAdmin } from '@/lib/auth/admin'

export const dynamic = 'force-dynamic'

/** ?days=28|56|182: the students who signed up in that time, and how far each has got since. */
export async function GET(request: NextRequest) {
  const auth = await requirePlatformAdmin(request)
  if (!auth.ok) return auth.response
  const asked = Number(request.nextUrl.searchParams.get('days'))
  try {
    return NextResponse.json({ data: await loadNewStudents([28, 56, 182].includes(asked) ? asked : 56) })
  } catch (error) {
    console.error('New students error:', error)
    return NextResponse.json({ error: 'Could not load the new students.' }, { status: 500 })
  }
}
