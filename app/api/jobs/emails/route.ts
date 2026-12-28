import { createHash, timingSafeEqual } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { isEmailConfigured, sendEmail } from '@/lib/email'
import { dailyMax, runMailer, sendingOn, siteUrl } from '@/lib/mailer/run'
import { isMissingTable } from '@/lib/pg-errors'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

const same = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest())

/**
 * One round of emails (lib/mailer/run.ts). A scheduler calls it every 15
 * minutes with the header "Authorization: Bearer <EMAIL_CRON_SECRET>". Nothing
 * is sent until EMAIL_SEND_ON is "true": before that, and with ?dry=1, it
 * answers how many of each email would go.
 */
async function round(request: NextRequest) {
  const secret = process.env.EMAIL_CRON_SECRET?.trim() ?? ''
  if (secret.length < 16) return NextResponse.json({ error: 'EMAIL_CRON_SECRET is not set.' }, { status: 503 })
  const given = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  if (!same(given, secret)) return NextResponse.json({ error: 'Not allowed.' }, { status: 401 })
  const send = sendingOn() && request.nextUrl.searchParams.get('dry') !== '1'
  if (send && !isEmailConfigured()) return NextResponse.json({ error: 'SMTP_PASS is not set.' }, { status: 503 })
  try {
    return NextResponse.json({ data: await runMailer({ send, site: siteUrl(), dailyMax: dailyMax(), deliver: sendEmail, budgetMs: 20_000 }) })
  } catch (error) {
    if (isMissingTable(error)) return NextResponse.json({ error: 'Run migrations/add-notes-and-emails.sql first.' }, { status: 503 })
    console.error('Email round error:', error)
    return NextResponse.json({ error: 'The round failed.' }, { status: 500 })
  }
}

export const GET = round
export const POST = round
