import { randomUUID } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { isMissingTable } from '@/lib/pg-errors'
import { jsonbParam } from '@/lib/pg-json'
import { checkRateLimit, identify } from '@/lib/rate-limit'
import { fetchSubscriptionUser } from '@/lib/subscription-server'
import { buildSubscriptionSnapshot, isTeacherExempt } from '@/lib/subscription'
import { hasBedrockCredentials } from '@/lib/bedrock'
import { outlineDocument } from '@/lib/studylab/documents/describe'
import { cleanBookmarks, cleanPages, MIN_TOTAL_CHARS, plainSections, sectionsFromBookmarks, totalChars } from '@/lib/studylab/documents/outline'
import { SUMMARY_COLUMNS, summaryOf } from '@/lib/studylab/documents/server'
import { titleFromFile } from '@/lib/studylab/documents/titles'
import type { DocOutline, DocumentKind, PageWord } from '@/lib/studylab/documents/types'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const KINDS: readonly DocumentKind[] = ['pdf', 'slides', 'word', 'text', 'photos']
const WORDS: readonly PageWord[] = ['page', 'slide', 'part']
/** Files kept before paying: enough to see their own notes outlined and take the free lesson on one. */
const FREE_DOCUMENTS = 3
const MAX_DOCUMENTS = 100
/** A book's words, sent as text. The file itself never leaves the browser. */
const MAX_BODY_BYTES = 5_500_000
/** Amplify ends a request at 30 s; past this the file is outlined without the reader. */
const OUTLINE_MS = 22_000

const NOT_READY = () =>
  NextResponse.json({ error: 'Learning from your own notes is not switched on yet.' }, { status: 503 })

// GET /api/studylab/documents?user_id= → the student's files, with how many parts of each are finished
export async function GET(request: NextRequest) {
  const userId = request.nextUrl.searchParams.get('user_id')?.trim() ?? ''
  if (!UUID_RE.test(userId)) return NextResponse.json({ data: [] })
  try {
    const { rows } = await db.query(
      `SELECT ${SUMMARY_COLUMNS},
              (SELECT COUNT(DISTINCT l.document_section)::int FROM learnspaces l
                WHERE l.document_id = d.id AND (l.status = 'completed' OR l.lesson_run->>'phase' = 'done')) AS done
         FROM study_documents d WHERE user_id = $1 ORDER BY created_at DESC LIMIT ${MAX_DOCUMENTS}`,
      [userId],
    )
    return NextResponse.json({ data: rows.map((r: Record<string, unknown>) => ({ ...summaryOf(r), done: Number(r.done) || 0 })) })
  } catch (error) {
    if (isMissingTable(error)) return NextResponse.json({ data: [] })
    console.error('Document list error:', error)
    return NextResponse.json({ error: 'Could not load your notes.' }, { status: 500 })
  }
}

// POST /api/studylab/documents → keep a file's words and outline them
export async function POST(request: NextRequest) {
  const deadline = Date.now() + OUTLINE_MS
  try {
    if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'That file has too much in it to read in one go. Try one chapter.' }, { status: 413 })
    }
    const body = await request.json().catch(() => null)
    const userId = String(body?.user_id ?? '').trim()
    if (!UUID_RE.test(userId)) return NextResponse.json({ error: 'Sign in to add your notes.' }, { status: 401 })

    const limit = checkRateLimit('studylab-document', identify(userId, request.headers))
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'That is a lot of files very quickly. Give it a few minutes.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } },
      )
    }

    const pages = cleanPages(body?.pages)
    if (totalChars(pages) < MIN_TOTAL_CHARS) {
      return NextResponse.json({ error: 'There are not enough words in that to teach from.' }, { status: 422 })
    }
    const kind = KINDS.find((k) => k === body?.kind) ?? 'text'
    const word = WORDS.find((w) => w === body?.word) ?? 'page'
    const title = titleFromFile(String(body?.name ?? '').slice(0, 200))
    const bookmarks = cleanBookmarks(body?.bookmarks)
    const lastPage = pages[pages.length - 1].n
    const pageCount = Math.max(lastPage, Math.min(100_000, Math.round(Number(body?.pageCount)) || 0))

    const user = await fetchSubscriptionUser(userId)
    if (!user) return NextResponse.json({ error: 'Sign in to add your notes.' }, { status: 401 })
    const snapshot = buildSubscriptionSnapshot(user)
    const { rows: held } = await db.query('SELECT COUNT(*)::int AS n FROM study_documents WHERE user_id = $1', [userId])
    const kept = Number(held[0]?.n) || 0
    if (!snapshot.isSubscribed && !isTeacherExempt(user) && kept >= FREE_DOCUMENTS) {
      return NextResponse.json(
        { error: `You can keep ${FREE_DOCUMENTS} files before subscribing. Remove one, or subscribe to add more.`, code: 'PAYMENT_REQUIRED', reason: 'study', subscription: snapshot },
        { status: 402 },
      )
    }
    if (kept >= MAX_DOCUMENTS) {
      return NextResponse.json({ error: `You have ${MAX_DOCUMENTS} files here. Remove one to add another.` }, { status: 409 })
    }

    const asItIs = (): DocOutline => {
      const own = sectionsFromBookmarks(bookmarks, lastPage)
      return { subject: '', sections: own.length ? own : plainSections(pages, word) }
    }
    const outline = hasBedrockCredentials()
      ? await outlineDocument({
          title, word, pages, bookmarks,
          signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
          usage: { requestId: randomUUID(), userId },
        })
      : asItIs()

    const { rows } = await db.query(
      `INSERT INTO study_documents (user_id, title, kind, page_word, subject, page_count, pages_read, sections, pages)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb)
       RETURNING ${SUMMARY_COLUMNS}`,
      [userId, title, kind, word, outline.subject || null, pageCount, pages.length, jsonbParam(outline.sections), jsonbParam(pages)],
    )
    return NextResponse.json({ data: summaryOf(rows[0]) })
  } catch (error) {
    if (isMissingTable(error)) return NOT_READY()
    console.error('Document create error:', error)
    return NextResponse.json({ error: 'Could not save that just now. Try again.' }, { status: 500 })
  }
}
