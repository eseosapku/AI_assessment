import { NextResponse, type NextRequest } from 'next/server'
import { requirePlatformAdmin } from '@/lib/auth/admin'
import { db } from '@/lib/db'
import { emailFromAddress, isEmailConfigured, sendEmail } from '@/lib/email'
import { AUDIENCES, codeMatches, countAudience, readDraft, sendCode, type Audience } from '@/lib/mailer/posts'
import { addressed, dailyMax, runMailer, sendingOn, siteUrl } from '@/lib/mailer/run'
import { canEmail } from '@/lib/mailer/rules'
import { isMissingTable } from '@/lib/pg-errors'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status })
const orNull = async <T,>(run: () => Promise<T>): Promise<T | null> => {
  try {
    return await run()
  } catch (error) {
    if (isMissingTable(error)) return null
    throw error
  }
}

/** What is set up, what has gone out, and who each announcement would reach. */
export async function GET(request: NextRequest) {
  const auth = await requirePlatformAdmin(request)
  if (!auth.ok) return auth.response
  try {
    // ?waiting=1: who would get what this minute, sent to nobody.
    if (request.nextUrl.searchParams.get('waiting') === '1') {
      return NextResponse.json({ data: await runMailer({ send: false, site: siteUrl(), dailyMax: dailyMax(), deliver: async () => {}, budgetMs: 15_000 }) })
    }
    const [sent, posts, ...audiences] = await Promise.all([
      orNull(async () => (await db.query(`SELECT kind, COUNT(*) FILTER (WHERE sent_at > NOW() - INTERVAL '24 hours')::int AS today, COUNT(*) FILTER (WHERE sent_at > NOW() - INTERVAL '7 days')::int AS week, COUNT(*)::int AS ever FROM email_log GROUP BY kind`)).rows),
      orNull(async () => (await db.query(
        `SELECT p.id, p.subject, p.audience, p.status, p.created_at, (SELECT COUNT(*)::int FROM email_log l WHERE l.kind = 'news' AND l.about = p.id::text) AS sent
           FROM email_posts p ORDER BY p.created_at DESC LIMIT 20`)).rows),
      ...(Object.keys(AUDIENCES) as Audience[]).map((a) => orNull(async () => ({ key: a, label: AUDIENCES[a].label, people: await countAudience(a) }))),
    ])
    return NextResponse.json({
      data: {
        setup: { account: isEmailConfigured(), tables: sent !== null, scheduler: (process.env.EMAIL_CRON_SECRET?.trim().length ?? 0) >= 16, on: sendingOn() },
        from: emailFromAddress(), dailyMax: dailyMax(), you: auth.admin.email,
        sent: sent ?? [], posts: posts ?? [], audiences: audiences.filter(Boolean),
      },
    })
  } catch (error) {
    console.error('Admin emails error:', error)
    return fail('Could not load the emails.', 500)
  }
}

export async function POST(request: NextRequest) {
  const auth = await requirePlatformAdmin(request)
  if (!auth.ok) return auth.response
  const { admin } = auth
  const body = await request.json().catch(() => null)

  try {
    if (body?.action === 'stop') {
      const { rows } = await db.query(`UPDATE email_posts SET status = 'stopped', finished_at = NOW() WHERE id::text = $1 AND status = 'sending' RETURNING id`, [String(body?.id ?? '')])
      return rows[0] ? NextResponse.json({ ok: true }) : fail('That one has already finished.')
    }

    const draft = readDraft(body)
    if ('error' in draft) return fail(draft.error)

    if (body?.action === 'test') {
      if (!checkRateLimit('admin-email-test', admin.userId).allowed) return fail('That’s a lot of tests. Wait a few minutes.', 429)
      if (!isEmailConfigured()) return fail('There’s no email account set up yet, so nothing can be sent.', 503)
      if (!canEmail(admin.email)) return fail('Your account has no email address to send a test to.')
      const code = sendCode(draft, admin.userId)
      const mail = addressed({ kind: 'news', name: admin.name?.trim().split(/\s+/)[0] || 'there', subject: draft.subject, body: `Your code to send this: ${code.slice(0, 4)} ${code.slice(4)}. This line is only in your copy.\n\n${draft.body}` }, admin.userId, admin.email, siteUrl())
      await sendEmail({ ...mail, subject: `Test: ${mail.subject}` })
      return NextResponse.json({ ok: true, to: admin.email })
    }

    if (body?.action === 'send') {
      if (!checkRateLimit('admin-email-send', admin.userId).allowed) return fail('Too many tries. Wait a few minutes.', 429)
      if (!codeMatches(body?.code, draft, admin.userId)) return fail('That code doesn’t match this email. If you changed anything, send yourself a new test.')
      const { rows } = await db.query('INSERT INTO email_posts (subject, body, audience, created_by) VALUES ($1, $2, $3, $4) RETURNING id', [draft.subject, draft.body, draft.audience, admin.userId])
      return NextResponse.json({ ok: true, id: rows[0].id, people: await countAudience(draft.audience) })
    }
    return fail('Unknown action')
  } catch (error) {
    if (isMissingTable(error)) return fail('Emails aren’t switched on in the database yet.', 503)
    console.error('Admin email action error:', error)
    return fail(body?.action === 'test' ? 'The mail server refused it. Check the account and its app password.' : 'That didn’t work. Try again.', 502)
  }
}
