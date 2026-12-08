import { describe, it, expect } from 'vitest'
import { kanaLine } from './kana-line'
import type { RecallCardView } from './types'

const now = new Date(2026, 11, 8, 12, 0, 0)
const day = (back: number) => {
  const d = new Date(2026, 11, 8 - back, 9, 0, 0)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function card(over: Partial<RecallCardView> = {}): RecallCardView {
  return {
    id: 'c1', deck_id: 'd1', user_id: 'u1', front: 'Q', back: 'A',
    ease_factor: 2.5, interval_days: 0, repetitions: 0, due_at: now.toISOString(), created_at: now.toISOString(),
    art: null, chapter: 'Plant nutrition', sourceQuiz: null, sourceDate: null, lastRating: null, timesSeen: 0,
    ...over,
  }
}
const base = { due: 7, keptTotal: 24, first: false, now }

describe('kanaLine', () => {
  it('names the quiz and the day', () => {
    const l = kanaLine({ ...base, moment: 'question', card: card({ sourceQuiz: 'Plant nutrition', sourceDate: day(1) }) })
    expect(l.text).toBe('You missed this in your Plant nutrition quiz yesterday.')
    expect(l.kind).toBe('missed')
  })

  it('says the weekday for a few days ago', () => {
    const l = kanaLine({ ...base, moment: 'question', card: card({ sourceQuiz: 'Plant nutrition', sourceDate: day(3) }) })
    expect(l.text).toBe('You missed this in your Plant nutrition quiz on Saturday.')
  })

  it('never repeats the kind just used', () => {
    const c = card({ sourceQuiz: 'Plant nutrition', sourceDate: day(1) })
    const a = kanaLine({ ...base, moment: 'question', card: c })
    const b = kanaLine({ ...base, moment: 'question', card: c, lastKind: a.kind })
    expect(b.kind).not.toBe(a.kind)
  })

  it('never mentions a date without sourceDate', () => {
    const l = kanaLine({ ...base, moment: 'question', card: card({ sourceQuiz: 'Plant nutrition', sourceDate: null }) })
    expect(l.text).toBe('You missed this in your Plant nutrition quiz.')
    expect(l.text).not.toMatch(/yesterday|today|last |on [A-Z0-9]|ago/)
  })

  it('says Be honest only on the first card of a session', () => {
    const c = card({ sourceQuiz: 'Plant nutrition', sourceDate: day(1) })
    expect(kanaLine({ ...base, moment: 'question', card: c, first: true }).text).toMatch(/^Be honest\u2026/)
    for (const lk of [undefined, 'missed', 'plain', 'streak']) {
      expect(kanaLine({ ...base, moment: 'question', card: c, first: false, lastKind: lk }).text).not.toMatch(/Be honest/)
    }
  })

  it('talks about streaks, almost and seen', () => {
    const streak = kanaLine({ ...base, moment: 'question', card: card({ timesSeen: 2, repetitions: 2, interval_days: 6 }) })
    expect(streak.text).toMatch(/^Third time this one's back\. Get it and it waits 2 weeks\.$/)
    const almost = kanaLine({ ...base, moment: 'question', card: card({ lastRating: 2 }) })
    expect(almost.text).toBe("Last time you said Almost. Let's see.")
    const seen = kanaLine({ ...base, moment: 'question', card: card({ timesSeen: 1, repetitions: 1, interval_days: 3, lastRating: 3 }) })
    expect(seen.text).toBe('You got this one last time. Still there?')
  })

  it('handles rated, done, hub, busy, clear and new moments', () => {
    expect(kanaLine({ ...base, moment: 'rated', rating: 3, landed: 'kept', keptTotal: 25 }).text).toBe("Kept for good. That's 25.")
    expect(kanaLine({ ...base, moment: 'rated', rating: 3, landed: 'Tomorrow' }).text).toBe('Back tomorrow.')
    expect(kanaLine({ ...base, moment: 'rated', rating: 1, landed: 'Later today' }).kind).toBe('forgot')
    expect(kanaLine({ ...base, moment: 'done', keptTotal: 25, landed: 'kept' }).text).toBe('Done! One more kept for good, 25 in all.')
    expect(kanaLine({ ...base, moment: 'busy', due: 60 }).text).toBe("60 is a lot. 20 now is still worth it.")
    expect(kanaLine({ ...base, moment: 'hub', topChapter: 'Plant nutrition', topCount: 2, topGap: true }).text)
      .toBe('7 cards are due. 2 are from Plant nutrition, still a gap for you.')
    expect(kanaLine({ ...base, moment: 'clear', due: 0 }).kind).toBe('clear')
    expect(kanaLine({ ...base, moment: 'new', due: 0 }).kind).toBe('new')
  })

  it('does not say quiz twice, and the chapter line uses the chapter', () => {
    const c = card({ chapter: 'Biology', sourceQuiz: 'Biology quiz', sourceDate: day(1) })
    expect(kanaLine({ ...base, moment: 'question', card: c }).text).toBe('You missed this in your Biology quiz yesterday.')
    const l = kanaLine({ ...base, moment: 'question', card: c, chapterLeft: 0, lastKind: 'missed' })
    expect(l.text).not.toMatch(/quiz/)
    expect(kanaLine({ ...base, moment: 'question', card: card({ sourceQuiz: 'Biology Quiz' }) }).text).toBe('You missed this in your Biology quiz.')
  })

  it('a forgotten card is not called "got"', () => {
    const c = card({ timesSeen: 1, repetitions: 0, lastRating: 1, interval_days: 0 })
    const l = kanaLine({ ...base, moment: 'question', card: c })
    expect(l.kind).toBe('forgot-last')
    expect(l.text).toBe('You forgot this one last time. Here it is again.')
    const seen = kanaLine({ ...base, moment: 'question', card: card({ timesSeen: 1, lastRating: 3, last_reviewed_at: new Date(2026, 11, 5, 9).toISOString() }) })
    expect(seen.text).toBe('You got this 3 days ago. Still there?')
    const noDate = kanaLine({ ...base, moment: 'question', card: card({ timesSeen: 1, lastRating: 3 }) })
    expect(noDate.text).toBe('You got this one last time. Still there?')
  })

  it('names the return day in full', () => {
    const fri = new Date(2026, 11, 11, 12)
    const a = kanaLine({ ...base, moment: 'rated', rating: 3, landedDays: 3, landedDay: fri })
    expect(a.text).toBe('Back on Friday.')
    const b = kanaLine({ ...base, moment: 'rated', rating: 3, landedDays: 3, landedDay: fri, lastKind: a.kind })
    expect(b.text).toBe('See you Friday.')
    expect(kanaLine({ ...base, moment: 'rated', rating: 3, landedDays: 21 }).text).toBe('Back in about 3 weeks.')
    expect(kanaLine({ ...base, moment: 'rated', rating: 3, landedDays: 7 }).text).toBe('Back in about 1 week.')
    expect(kanaLine({ ...base, moment: 'rated', rating: 2, landedDays: 1 }).text).toBe('Back tomorrow.')
    expect(kanaLine({ ...base, moment: 'rated', rating: 2, landedDays: 0 }).text).toBe('Back later today.')
  })

  it('hub line gets singular and plural right', () => {
    const h = (o: object) => kanaLine({ ...base, moment: 'hub', topChapter: 'Plant nutrition', ...o }).text
    expect(h({ due: 1, topCount: 1 })).toBe("1 card is due. It's from Plant nutrition.")
    expect(h({ due: 2, topCount: 2 })).toBe('2 cards are due. All of them are from Plant nutrition.')
    expect(h({ due: 7, topCount: 1 })).toBe('7 cards are due. One is from Plant nutrition.')
  })

  it('has a second plain line so it never repeats', () => {
    const a = kanaLine({ ...base, moment: 'question', card: card() })
    const b = kanaLine({ ...base, moment: 'question', card: card(), lastKind: a.kind })
    expect(a.kind).toBe('plain')
    expect(b.text).toBe('Say it before you look.')
  })

  it('never prints undefined or NaN for a bad return', () => {
    const bad = [{ landedDays: NaN }, { landedDays: Infinity }, { landedDays: 2.5 }, { landedDays: 3, landedDay: new Date('x') }, {}]
    for (const b of bad) {
      const l = kanaLine({ ...base, moment: 'rated', rating: 3, ...b })
      expect(l.text).toBe('Back soon.')
    }
  })

  it('says yesterday, and only praises a Got it or Too easy', () => {
    const y = card({ timesSeen: 1, lastRating: 4, last_reviewed_at: new Date(2026, 11, 7, 9).toISOString() })
    expect(kanaLine({ ...base, moment: 'question', card: y }).text).toBe('You got this yesterday. Still there?')
    const almost = kanaLine({ ...base, moment: 'question', card: card({ timesSeen: 1, lastRating: 2 }) })
    expect(almost.kind).toBe('almost')
    expect(almost.text).not.toMatch(/You got this/)
  })

  it('counts the streak in the kept line from repetitions', () => {
    const l = kanaLine({ ...base, moment: 'question', card: card({ timesSeen: 5, repetitions: 3, interval_days: 12, lastRating: 3 }) })
    expect(l.kind).toBe('kept')
    expect(l.text).toBe("Right 3 times in a row. Get it again and it's kept for good.")
  })
})
