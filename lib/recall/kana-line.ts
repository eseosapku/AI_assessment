import { scheduleReview } from './sm2'
import type { RecallCardView } from './types'

export type KanaMoment = 'hub' | 'question' | 'answer' | 'rated' | 'done' | 'clear' | 'busy' | 'new'

export type KanaContext = {
  moment: KanaMoment
  card?: RecallCardView
  rating?: number
  /** keptTotal counts this card when landed is 'kept'. After a rating: 'kept' if the card is now kept for good, otherwise the button's "when" text (e.g. "Tomorrow"). */
  landed?: string
  due: number
  keptTotal: number
  first: boolean
  lastKind?: string
  now: Date
  /** Rated: whole days until the card returns (0 = later today), and the day it returns. Used for every landed line except 'kept'. */
  landedDays?: number
  landedDay?: Date
  /** Question: this card was forgotten earlier in the session. */
  again?: boolean
  /** Question: cards left after this one. */
  remaining?: number
  /** Question: other cards still to come from this card's chapter. */
  chapterLeft?: number
  /** Hub: the chapter with most due cards, how many, and whether it is a gap. */
  topChapter?: string
  topCount?: number
  topGap?: boolean
  /** Hub: the student is picking up a session they started. */
  resumed?: boolean
  /** Done: how many cards came back tomorrow / how many were kept this session. */
  tomorrow?: number
  keptNow?: number
}

export type KanaLine = { text: string; kind: string }

const ORD = ['', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth']
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function span(d: number): string {
  if (d <= 1) return 'a day'
  if (d < 7) return `${d} days`
  if (d < 30) { const w = Math.round(d / 7); return w === 1 ? 'a week' : `${w} weeks` }
  const m = Math.round(d / 30)
  return m === 1 ? 'a month' : `${m} months`
}

/** "Mechanics quiz" is "Mechanics", so a line can say "your Mechanics quiz" once. The review card uses it too. */
export const stripQuiz = (s: string) => s.replace(/\s+quiz\s*$/i, '').trim()

function parseDay(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(s)
  return Number.isNaN(d.getTime()) ? null : d
}

/** "yesterday", "on Saturday", "last Saturday", "on 3 Nov", from local calendar days. Null when unknown. */
function ago(sourceDate: string | null, now: Date): string | null {
  if (!sourceDate) return null
  const d = parseDay(sourceDate)
  if (!d) return null
  const off = Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) -
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000)
  if (off >= 0) return 'today'
  if (off === -1) return 'yesterday'
  if (off >= -4) return `on ${DAYS[d.getDay()]}`
  if (off >= -13) return `last ${DAYS[d.getDay()]}`
  return `on ${d.getDate()} ${MONTHS[d.getMonth()]}`
}

const cards = (n: number) => (n === 1 ? '1 card' : `${n} cards`)
type Candidate = [kind: string, text: string]

function pick(list: Candidate[], lastKind?: string): KanaLine {
  const c = list.find(x => x[0] !== lastKind) ?? list[0]
  return { kind: c[0], text: c[1] }
}

function questionLines(ctx: KanaContext): Candidate[] {
  const c = ctx.card
  const L: Candidate[] = []
  if (ctx.first) L.push(['honest', 'Be honest\u2026 answer it in your head first, then check.'])
  if (!c) { L.push(['plain', 'Answer it in your head, then check.'], ['plain-b', 'Say it before you look.']); return L }
  const seen = c.timesSeen
  const gets = scheduleReview(c, 3, ctx.now).interval_days
  const chapter = c.chapter ?? (c.sourceQuiz ? stripQuiz(c.sourceQuiz) : null)
  if (ctx.again) L.push(['again', "Here's the one you forgot. Second go."])
  if (ctx.remaining === 0) L.push(['last', "Last card, then you're done for today."])
  if (Number(c.repetitions) > 0 && gets >= 21) L.push(['kept', `Right ${Number(c.repetitions)} ${Number(c.repetitions) === 1 ? 'time' : 'times'} in a row. Get it again and it's kept for good.`])
  if (c.lastRating === 2) L.push(['almost', "Last time you said Almost. Let's see."])
  if (chapter && ctx.chapterLeft === 0) L.push(['chapter', `That's the last ${chapter} card for today.`])
  if (seen >= 2) L.push(['streak', `${ORD[seen + 1] ?? 'Another'} time this one's back. Get it and it waits ${span(gets)}.`])
  if (c.lastRating === 1) L.push(['forgot-last', 'You forgot this one last time. Here it is again.'])
  if (seen === 1 && c.lastRating != null && c.lastRating >= 3) {
    const reviewed = c.last_reviewed_at ? parseDay(c.last_reviewed_at) : null
    const d = reviewed ? Math.round((Date.UTC(ctx.now.getFullYear(), ctx.now.getMonth(), ctx.now.getDate()) -
      Date.UTC(reviewed.getFullYear(), reviewed.getMonth(), reviewed.getDate())) / 86400000) : 0
    L.push(['seen', d === 1 ? 'You got this yesterday. Still there?' : d > 1 ? `You got this ${span(d)} ago. Still there?` : 'You got this one last time. Still there?'])
  }
  if (c.sourceQuiz) {
    const when = ago(c.sourceDate, ctx.now)
    L.push(['missed', `You missed this in your ${stripQuiz(c.sourceQuiz)} quiz${when ? ` ${when}` : ''}.`])
  }
  L.push(['plain', 'Answer it in your head, then check.'], ['plain-b', 'Say it before you look.'])
  return L
}

export function kanaLine(ctx: KanaContext): KanaLine {
  const { moment, due, keptTotal, lastKind } = ctx
  switch (moment) {
    case 'question':
      return pick(questionLines(ctx), lastKind)
    case 'answer':
      return pick([['answer', 'Did you have it? Be fair with yourself.'], ['answer-plain', 'How close was it?']], lastKind)
    case 'rated': {
      if (ctx.rating === 1) {
        return pick([
          ['forgot', "No worries, it'll come back before you finish."],
          ['forgot-end', "Back of the pile. You'll see it again soon."],
        ], lastKind)
      }
      if (ctx.landed === 'kept') return pick([['kept-now', `Kept for good. That's ${keptTotal}.`]], lastKind)
      const days = ctx.landedDays ?? (ctx.landed === 'Tomorrow' ? 1 : ctx.landed === 'Later today' ? 0 : undefined)
      const badDay = ctx.landedDay !== undefined && !(ctx.landedDay instanceof Date && !Number.isNaN(ctx.landedDay.getTime()))
      if (days === undefined || !Number.isInteger(days) || badDay) return pick([['landed', 'Back soon.']], lastKind)
      if (days <= 0) return pick([['today', 'Back later today.']], lastKind)
      if (days === 1) return pick([['tomorrow', 'Back tomorrow.'], ['tomorrow-b', 'Tomorrow, then.']], lastKind)
      if (days < 7) {
        const wd = ctx.landedDay ? DAYS[ctx.landedDay.getDay()] : DAYS[(ctx.now.getDay() + days) % 7]
        return pick([['landed', `Back on ${wd}.`], ['landed-b', `See you ${wd}.`]], lastKind)
      }
      const t = span(days)
      return pick([['landed', `Back in about ${t.replace(/^a /, '1 ')}.`], ['landed-b', `That one waits ${t}.`]], lastKind)
    }
    case 'done': {
      const k = ctx.keptNow ?? (ctx.landed === 'kept' ? 1 : 0)
      if (k > 0) return pick([['done-kept', `Done! ${k === 1 ? 'One more' : `${k} more`} kept for good, ${keptTotal} in all.`]], lastKind)
      const t = ctx.tomorrow ?? 0
      return pick([['done', t ? `Done! ${cards(t)} come${t === 1 ? 's' : ''} back tomorrow.` : 'Done! Nothing comes back tomorrow.']], lastKind)
    }
    case 'busy':
      return pick([['busy', `${due} is a lot. 20 now is still worth it.`]], lastKind)
    case 'clear':
      return pick([['clear', 'Nothing due today. Come back tomorrow.']], lastKind)
    case 'new':
      return pick([['new', "Get a question wrong in a quiz and I'll turn it into a card."]], lastKind)
    case 'hub':
    default: {
      if (!due) return pick([['clear', 'Nothing due today.']], lastKind)
      if (due >= 40) return pick([['busy', `${due} is a lot. 20 now is still worth it.`]], lastKind)
      if (ctx.resumed) return pick([['resumed', `${cards(due)} still due. Pick up where you stopped.`]], lastKind)
      if (ctx.topChapter && ctx.topCount) {
        const gap = ctx.topGap ? ', still a gap for you' : ''
        const head = due === 1 ? '1 card is due' : `${due} cards are due`
        const from = due === 1 ? `It's from ${ctx.topChapter}`
          : ctx.topCount >= due ? `All of them are from ${ctx.topChapter}`
          : ctx.topCount === 1 ? `One is from ${ctx.topChapter}`
          : `${ctx.topCount} are from ${ctx.topChapter}`
        return pick([['hub', `${head}. ${from}${gap}.`]], lastKind)
      }
      return pick([['hub-plain', `${due} ${due === 1 ? 'card is' : 'cards are'} due today.`]], lastKind)
    }
  }
}
