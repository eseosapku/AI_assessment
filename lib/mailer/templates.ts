/**
 * What each email says. Pure: a kind and its facts in, a subject, HTML and
 * plain text out. Tables and inline styles, because that is what mail apps draw.
 */
import { longDay, weekdayName, whenWord } from '@/lib/study-days'

export type Email =
  | { kind: 'welcome'; name: string; hasPlan: boolean; tried: boolean }
  | { kind: 'first'; name: string }
  | { kind: 'session'; name: string; streak: number; daysToExam: number | null; cardsDue: number; paid: boolean }
  | { kind: 'homework'; name: string; id: string; title: string; today: boolean }
  | { kind: 'weekly'; name: string; days: number; quizzes: number; average: number | null; best: { subject: string; pct: number } | null; cardsDue: number; tip: number }
  | { kind: 'ending'; name: string; until: string; today: string }
  | { kind: 'ended'; name: string; until: string; today: string }
  | { kind: 'news'; name: string; subject: string; body: string }

export interface Written { subject: string; html: string; text: string }

const n = (k: number, word: string) => `${k} ${word}${k === 1 ? '' : 's'}`
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Ways of studying that hold up when they are tested, said so they can be used tonight. */
export const TIPS: { title: string; body: string }[] = [
  { title: 'Close the book, then write', body: 'Read a page, close the book, and write down everything you remember. Then check. Pulling it out of your head is what makes it stay there; reading it again mostly makes it look familiar.' },
  { title: 'Leave a gap, then come back', body: 'Twenty minutes today and twenty on Thursday beats forty tonight. A little forgetting in between is the useful part: it makes the second go count.' },
  { title: 'Mix the topics up', body: 'Ten questions on one topic tell you how to do that topic. Ten questions from three topics make you work out which method to use, and that is what an exam asks.' },
  { title: 'Explain it to someone', body: 'Pick one idea and explain it out loud to a friend, a brother or a wall. Where you get stuck is exactly what to study next.' },
  { title: 'Start with what you got wrong', body: 'Going over what you already know feels good and teaches you little. Open your last quiz and begin with the questions you missed.' },
  { title: 'Put the phone in another room', body: 'Face down on the desk still pulls at you. Twenty-five minutes with it out of the room, then five with it back, gets more done than an hour with it beside you.' },
  { title: 'Ask why, not just what', body: 'After every fact, ask “why is that true?” and answer in one sentence. Facts tied to a reason are much harder to lose.' },
  { title: 'Sleep on it', body: 'Sleep is when the day’s work settles in. An hour of sleep the night before a test is worth more than an hour of reading at midnight.' },
]
export const tipOf = (i: number) => TIPS[((i % TIPS.length) + TIPS.length) % TIPS.length]

type Block = { p: string } | { h: string } | { list: string[] } | { stats: { n: string; label: string }[] } | { card: { title: string; body: string } }
interface Letter { subject: string; preview: string; title: string; blocks: Block[]; button?: { label: string; path: string }; kana?: boolean; why: string }

function letter(e: Email): Letter {
  switch (e.kind) {
    case 'welcome': {
      const step = !e.tried
        ? { say: 'Start with one short quiz on something you’re studying now. It takes about ten minutes, and it shows you which parts to work on.', button: { label: 'Take your first quiz', path: '/practice' } }
        : !e.hasPlan
          ? { say: 'You’ve taken your first quiz. Next, give us your exam date and the days you study, and every chapter gets a day.', button: { label: 'Make your study plan', path: '/plan' } }
          : { say: 'You’ve taken a quiz and made your study plan. Today’s session is on your home page.', button: { label: 'Open StudySquare', path: '/dashboard' } }
      return {
        subject: `Welcome to StudySquare, ${e.name}`, preview: step.say, title: `Hi ${e.name}, I’m Kana.`, kana: true,
        blocks: [
          { p: 'I’ll help you find what you don’t know yet, and teach it to you.' },
          { p: step.say },
          { list: ['A quiz finds your gaps.', 'A lesson with me closes one.', 'Your study plan puts the rest on a calendar.'] },
        ],
        button: step.button, why: 'You’re getting this because you just made a StudySquare account.',
      }
    }
    case 'first':
      return {
        subject: 'Ten minutes to find your gaps', preview: 'Pick one chapter. Ten questions. You’ll see what to work on.', title: `One short quiz, ${e.name}`, kana: true,
        blocks: [
          { p: 'You’ve got an account but no quiz yet, so there’s nothing for me to go on.' },
          { p: 'Pick a chapter you’re doing in class. Ten questions later you’ll know which parts are solid and which need work. It’s free.' },
        ],
        button: { label: 'Pick a chapter', path: '/practice' }, why: 'You’re getting this once, because you haven’t taken a quiz yet.',
      }
    case 'session': {
      const exam = e.daysToExam !== null && e.daysToExam > 0 && e.daysToExam <= 60 ? `${n(e.daysToExam, 'day')} to your exams. ` : ''
      return {
        subject: e.streak >= 3 ? `Keep your ${e.streak}-day streak going` : 'Today’s session is ready',
        preview: `${exam}About 15 minutes, and today is done.`,
        title: 'Today’s session is ready',
        blocks: [
          { p: `${exam}Today is one of your study days, and your plan has a chapter waiting. It takes about 15 minutes.` },
          ...(e.cardsDue > 0 ? [{ p: `${n(e.cardsDue, 'Recall card')} ${e.cardsDue === 1 ? 'is' : 'are'} due too.` }] : []),
          ...(e.streak >= 3 ? [{ p: `You’ve studied ${e.streak} days in a row. Today makes ${e.streak + 1}.` }] : []),
        ],
        button: { label: 'Start today’s session', path: '/plan' }, why: 'You’re getting this because today is a study day on your plan.',
      }
    }
    case 'homework':
      return {
        subject: `Due ${e.today ? 'today' : 'tomorrow'}: ${e.title}`, preview: 'Your teacher is waiting for this one.', title: `${e.title} is due ${e.today ? 'today' : 'tomorrow'}`,
        blocks: [{ p: `Hi ${e.name}, your teacher set this and you haven’t handed it in yet.` }],
        button: { label: 'Open the homework', path: `/assessment?assignment=${encodeURIComponent(e.id)}` }, why: 'You’re getting this because a teacher set you work with a due date.',
      }
    case 'weekly': {
      const tip = tipOf(e.tip)
      return {
        subject: e.days > 0 ? `Your week: ${n(e.days, 'day')} studied` : 'A fresh week starts tomorrow',
        preview: e.days > 0 ? `And one thing to try next week: ${tip.title.toLowerCase()}.` : `One thing to try: ${tip.title.toLowerCase()}.`,
        title: e.days > 0 ? `Your week, ${e.name}` : 'A fresh week starts tomorrow',
        blocks: [
          ...(e.days > 0
            ? [{ stats: [{ n: String(e.days), label: e.days === 1 ? 'day studied' : 'days studied' }, { n: String(e.quizzes), label: e.quizzes === 1 ? 'quiz' : 'quizzes' }, ...(e.average !== null ? [{ n: `${e.average}%`, label: 'average' }] : [])] }]
            : [{ p: 'This week got away from you. It happens. One short quiz is enough to start again.' }]),
          ...(e.best && e.best.pct >= 60 ? [{ p: `Your best was ${e.best.pct}% in ${e.best.subject}.` }] : []),
          ...(e.cardsDue > 0 ? [{ p: `${n(e.cardsDue, 'Recall card')} ${e.cardsDue === 1 ? 'is' : 'are'} ready to review.` }] : []),
          { card: { title: `Try this: ${tip.title.charAt(0).toLowerCase()}${tip.title.slice(1)}`, body: tip.body } },
        ],
        button: { label: 'See next week', path: '/plan' }, why: 'You’re getting this every Sunday while you’re using StudySquare.',
      }
    }
    case 'ending': {
      const when = whenWord(e.until, e.today)
      const on = when === 'today' || when === 'tomorrow' ? when : `on ${weekdayName(e.until)}`
      return {
        subject: `Your subscription ends ${on}`, preview: 'It doesn’t renew by itself. Here’s how to keep going.', title: `Your subscription ends ${on}`,
        blocks: [
          { p: `Hi ${e.name}, your 30 days run to ${longDay(e.until)}. Nothing is taken from you automatically: if you want another 30 days, you pay again.` },
          { p: 'If someone else pays for you, open the page and send them the link from there.' },
        ],
        button: { label: 'Keep going for 30 days', path: '/subscription' }, why: 'You’re getting this because you have a StudySquare subscription.',
      }
    }
    case 'ended':
      return {
        subject: 'Your subscription has ended', preview: 'Everything you made is still here.', title: 'Your subscription has ended',
        blocks: [
          { p: `Hi ${e.name}, your 30 days ran out on ${longDay(e.until)}. Your quizzes, lessons, Gap Maps and study plan are all still there.` },
          { p: 'Making new quizzes and lessons needs another 30 days.' },
        ],
        button: { label: 'Carry on', path: '/subscription' }, why: 'You’re getting this because your StudySquare subscription ended.',
      }
    case 'news': {
      const blocks = readBody(e.body.replace(/\{name\}/g, e.name))
      const first = blocks.find((b): b is { p: string } => 'p' in b)
      return { subject: e.subject, preview: first ? plain(first.p).slice(0, 110) : '', title: e.subject, blocks, why: 'You’re getting this because you have a StudySquare account.' }
    }
  }
}

/** An article as typed in admin: blank lines between paragraphs, "# " for a heading, "- " for a list, [words](https://link). */
export function readBody(body: string): Block[] {
  return body.replace(/\r/g, '').split(/\n{2,}/).map((s) => s.trim()).filter(Boolean).map((part): Block => {
    if (part.startsWith('# ')) return { h: part.slice(2).trim() }
    const lines = part.split('\n')
    if (lines.every((l) => /^[-*] /.test(l.trim()))) return { list: lines.map((l) => l.trim().slice(2)) }
    return { p: part }
  })
}

const LINK = /\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)]{1,500})\)/g
const plain = (s: string) => s.replace(LINK, '$1 ($2)')
const rich = (s: string) => esc(s).replace(/\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)]{1,500})\)/g, '<a href="$2" style="color:#0C6FAE;font-weight:700">$1</a>').replace(/\n/g, '<br>')

const FONT = "font-family:'Plus Jakarta Sans','Segoe UI',Helvetica,Arial,sans-serif"
const P = `margin:0 0 16px;${FONT};font-size:16px;line-height:1.55;color:#3D4A56`

function draw(b: Block): string {
  if ('p' in b) return `<p style="${P}">${rich(b.p)}</p>`
  if ('h' in b) return `<h2 style="margin:26px 0 10px;${FONT};font-size:19px;line-height:1.3;font-weight:800;color:#16202A">${esc(b.h)}</h2>`
  if ('list' in b) return `<ul style="margin:0 0 18px;padding:0 0 0 22px">${b.list.map((l) => `<li style="${P};margin:0 0 6px">${rich(l)}</li>`).join('')}</ul>`
  if ('card' in b)
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 22px"><tr><td style="padding:18px 20px;border-radius:16px;background:#EAF5FC"><p style="margin:0 0 6px;${FONT};font-size:16px;font-weight:800;color:#16202A">${esc(b.card.title)}</p><p style="${P};margin:0;font-size:15px">${esc(b.card.body)}</p></td></tr></table>`
  const w = Math.floor(100 / b.stats.length)
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px"><tr>${b.stats.map((s) => `<td width="${w}%" style="padding:0 8px 0 0;vertical-align:top"><p style="margin:0;${FONT};font-size:34px;line-height:1.1;font-weight:800;color:#0C6FAE">${esc(s.n)}</p><p style="margin:2px 0 0;${FONT};font-size:14px;font-weight:600;color:#5B6873">${esc(s.label)}</p></td>`).join('')}</tr></table>`
}

export function write(e: Email, o: { site: string; stop: string }): Written {
  const l = letter(e)
  const site = o.site.replace(/\/$/, '')
  const url = l.button ? `${site}${l.button.path}` : ''
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><title>${esc(l.subject)}</title></head>
<body style="margin:0;padding:0;background:#EDF2F6">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(l.preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EDF2F6"><tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:0 6px 16px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td><img src="${site}/email/mark.png" width="32" height="32" alt="" style="display:block;border-radius:8px"></td><td style="padding-left:10px;${FONT};font-size:19px;font-weight:800;color:#16202A">Study<span style="color:#0C6FAE">Square</span></td></tr></table></td></tr>
<tr><td style="padding:32px 30px 30px;border-radius:24px;background:#FFFFFF">
${l.kana ? `<img src="${site}/email/kana-wave.png" width="92" height="92" alt="Kana the owl, waving" style="display:block;margin:0 0 14px">` : ''}<h1 style="margin:0 0 14px;${FONT};font-size:26px;line-height:1.2;font-weight:800;letter-spacing:-0.02em;color:#16202A">${esc(l.title)}</h1>
${l.blocks.map(draw).join('\n')}
${l.button ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:8px"><tr><td style="border-radius:999px;background:#0C6FAE"><a href="${esc(url)}" style="display:inline-block;padding:15px 28px;${FONT};font-size:16px;font-weight:800;color:#FFFFFF;text-decoration:none">${esc(l.button.label)}</a></td></tr></table>` : ''}
</td></tr>
<tr><td style="padding:18px 8px 0"><p style="margin:0;${FONT};font-size:13px;line-height:1.5;color:#5B6873">${esc(l.why)} <a href="${esc(o.stop)}" style="color:#5B6873">Choose which emails you get</a>.</p></td></tr>
</table></td></tr></table></body></html>`
  const text = [
    l.title, '',
    ...l.blocks.flatMap((b) => ('p' in b ? [plain(b.p), ''] : 'h' in b ? [b.h, ''] : 'list' in b ? [...b.list.map((x) => `- ${plain(x)}`), ''] : 'card' in b ? [b.card.title, b.card.body, ''] : [b.stats.map((s) => `${s.n} ${s.label}`).join(', '), ''])),
    ...(l.button ? [`${l.button.label}: ${url}`, ''] : []),
    `${l.why} Choose which emails you get: ${o.stop}`,
  ].join('\n')
  return { subject: l.subject, html, text }
}
