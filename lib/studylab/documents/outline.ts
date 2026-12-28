import { parseTitle } from './titles'
import type { DocBookmark, DocOutline, DocPage, DocSection, PageWord } from './types'

/**
 * Turning a file into parts a lesson can teach, and finding the text for each.
 *
 * Everything here is plain work on the pages. The one model call, in the route,
 * only names and describes: whatever it answers is held to the pages that are
 * really there, and with no answer at all the file still gets an outline.
 */

/** What is kept of one file. A 600-page textbook fits; a library does not. */
export const MAX_PAGES = 800
export const MAX_PAGE_CHARS = 8_000
export const MAX_TOTAL_CHARS = 2_400_000
/** Fewer words than this and there is nothing to teach from. */
export const MIN_TOTAL_CHARS = 200
export const MAX_SECTIONS = 40

/** Up to here the whole file is read to outline it; past it, the top of each page. */
const READ_WHOLE_CHARS = 70_000
const SKIM_TOTAL_CHARS = 60_000

const squeeze = (s: string) => s.replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()

export const totalChars = (pages: readonly DocPage[]) => pages.reduce((n, p) => n + p.text.length, 0)

/** What the browser sent, held to the limits. A page with nothing on it is dropped. */
export function cleanPages(raw: unknown): DocPage[] {
  if (!Array.isArray(raw)) return []
  const out: DocPage[] = []
  const seen = new Set<number>()
  let total = 0
  for (const item of raw) {
    if (out.length >= MAX_PAGES || total >= MAX_TOTAL_CHARS) break
    if (!item || typeof item !== 'object') continue
    const { n, text, heading } = item as Record<string, unknown>
    const page = Number(n)
    const words = typeof text === 'string' ? squeeze(text.replace(/\u0000/g, '')).slice(0, MAX_PAGE_CHARS) : ''
    if (!Number.isInteger(page) || page < 1 || seen.has(page) || !words) continue
    seen.add(page)
    total += words.length
    const head = typeof heading === 'string' ? parseTitle(heading) : ''
    out.push({ n: page, text: words, ...(head ? { heading: head } : {}) })
  }
  return out.sort((a, b) => a.n - b.n)
}

export function cleanBookmarks(raw: unknown): DocBookmark[] {
  if (!Array.isArray(raw)) return []
  return raw
    .slice(0, 2000)
    .map((b) => {
      const { title, page, level } = (b ?? {}) as Record<string, unknown>
      return { title: parseTitle(String(title ?? '')), page: Number(page), level: Math.max(0, Number(level) || 0) }
    })
    .filter((b) => b.title && Number.isInteger(b.page) && b.page > 0)
}

/** Pages at the front and back of a book that nobody sets out to learn. */
const NOT_A_LESSON = /^(cover|front cover|back cover|half title|title( page)?|copyright.*|contents|table of contents|preface|foreword|acknowledg.*|dedication|about the (author|book).*|index|bibliography|references|further reading|credits|answers?( key)?|answer key.*|list of (figures|tables).*|glossary|errata|blank page)$/i

/**
 * The file's own chapters, when it lists them. The level with a sensible number
 * of entries is used: "Unit 1, Unit 2" of a big book is too coarse and its
 * hundred headings are too fine.
 */
export function sectionsFromBookmarks(bookmarks: readonly DocBookmark[], lastPage: number): DocSection[] {
  const levels = [...new Set(bookmarks.map((b) => b.level))].sort((a, b) => a - b)
  let best: DocBookmark[] = []
  for (const level of levels) {
    const upTo = bookmarks.filter((b) => b.level <= level)
    // A deeper level replaces the heading over it: a chapter that has parts is its parts.
    const list = upTo.filter((b, i) => !(upTo[i + 1] && upTo[i + 1].level > b.level && upTo[i + 1].page <= b.page + 1))
    const useful = list.filter((b) => !NOT_A_LESSON.test(b.title))
    if (useful.length > MAX_SECTIONS) break
    best = list
    if (useful.length >= 5) break
  }
  const ordered = [...best].filter((b) => b.page <= lastPage).sort((a, b) => a.page - b.page)
  const out: DocSection[] = []
  ordered.forEach((b, i) => {
    if (NOT_A_LESSON.test(b.title)) return
    const next = ordered[i + 1]
    out.push({ id: '', title: b.title, about: '', points: [], from: b.page, to: Math.max(b.page, next ? next.page - 1 : lastPage) })
  })
  return out.length >= 2 ? numbered(out.slice(0, MAX_SECTIONS)) : []
}

const numbered = (s: DocSection[]) => s.map((x, i) => ({ ...x, id: `p${i + 1}` }))

/** With no chapters and no answer from the reader: headings where there are any, else even stretches. */
export function plainSections(pages: readonly DocPage[], word: PageWord): DocSection[] {
  if (!pages.length) return []
  const cap = word === 'slide' ? 8 : 6
  const out: DocSection[] = []
  let from = 0
  for (let i = 1; i <= pages.length; i++) {
    const len = i - from
    const text = totalChars(pages.slice(from, i))
    const full = len >= cap || (text > 9_000 && len >= 1)
    if (i < pages.length && !full) continue
    const first = pages.slice(from, i).find((p) => p.heading)
    const range = { from: pages[from].n, to: pages[i - 1].n }
    out.push({ id: '', title: first?.heading ?? rangeWords(range, word), about: '', points: [], ...range })
    from = i
  }
  // Hundreds of even stretches are not an outline: they are widened to fit.
  if (out.length <= MAX_SECTIONS) return numbered(out)
  const by = Math.ceil(out.length / MAX_SECTIONS)
  const wide: DocSection[] = []
  for (let i = 0; i < out.length; i += by) {
    const last = out[Math.min(i + by, out.length) - 1]
    const range = { from: out[i].from, to: last.to }
    wide.push({ ...out[i], ...range, title: out[i].title.match(/^(Page|Slide|Part)s? \d/) ? rangeWords(range, word) : out[i].title })
  }
  return numbered(wide)
}

/**
 * The outline as the reader wrote it, held to the pages that exist. Parts are
 * put in order and may not overlap or leave a gap, so nothing in the file is
 * silently left out of what it can teach.
 */
export function parseOutline(raw: unknown, pages: readonly DocPage[]): DocOutline {
  const r = (raw ?? {}) as { subject?: unknown; sections?: unknown }
  const subject = typeof r.subject === 'string' ? parseTitle(r.subject).slice(0, 40) : ''
  const first = pages[0]?.n ?? 1
  const last = pages[pages.length - 1]?.n ?? 1
  const listed = (Array.isArray(r.sections) ? r.sections : [])
    .map((s) => {
      const o = (s ?? {}) as Record<string, unknown>
      const title = parseTitle(String(o.title ?? ''))
      const from = Math.round(Number(o.from))
      if (!title || !Number.isFinite(from) || from < first || from > last) return null
      return {
        id: '',
        title,
        about: parseTitle(String(o.about ?? ''), 180),
        points: (Array.isArray(o.points) ? o.points : []).map((p) => parseTitle(String(p ?? ''), 80)).filter(Boolean).slice(0, 5),
        from,
        to: Math.round(Number(o.to)) || from,
      }
    })
    .filter((s): s is DocSection => s !== null)
    .sort((a, b) => a.from - b.from)
    // Two parts on one page are one lesson's worth: the first keeps the place.
    .filter((s, i, all) => i === 0 || s.from !== all[i - 1].from)
    .slice(0, MAX_SECTIONS)
  const sections = listed.map((s, i) => {
    const next = listed[i + 1]
    // A gap a part leaves after it is its own, unless what follows it is only the end matter it stopped short of.
    return { ...s, to: next ? next.from - 1 : Math.max(s.from, Math.min(last, Number.isFinite(s.to) ? s.to : last)) }
  })
  return { subject, sections: numbered(sections) }
}

/** What the reader is given: every page whole when they fit, else the top of each. */
export function readingCopy(pages: readonly DocPage[]): { text: string; whole: boolean } {
  const whole = totalChars(pages) <= READ_WHOLE_CHARS
  const each = whole ? Infinity : Math.max(70, Math.floor(SKIM_TOTAL_CHARS / Math.max(1, pages.length)) - 12)
  const text = pages
    .map((p) => {
      const words = whole ? p.text : p.text.replace(/\s+/g, ' ')
      return `[${p.n}] ${words.length > each ? `${words.slice(0, each)}...` : words}`
    })
    .join('\n')
  return { text, whole }
}

/** "Slides 4 to 9", "Page 12". Photos and Word files count in parts. */
export function rangeWords(range: { from: number; to: number }, word: PageWord): string {
  const w = word === 'slide' ? 'Slide' : word === 'page' ? 'Page' : 'Part'
  return range.to > range.from ? `${w}s ${range.from} to ${range.to}` : `${w} ${range.from}`
}

export function pagesIn(pages: readonly DocPage[], range: { from: number; to: number }): DocPage[] {
  return pages.filter((p) => p.n >= range.from && p.n <= range.to)
}

/**
 * The text of some pages, each under its number, inside a budget. Every page is
 * cut a little before any page is dropped: the end of a chapter is as much of
 * it as the start.
 */
export function textOf(pages: readonly DocPage[], word: PageWord, budget: number): string {
  if (!pages.length) return ''
  const total = totalChars(pages)
  const each = total <= budget ? Infinity : Math.max(200, Math.floor(budget / pages.length))
  let left = budget
  const out: string[] = []
  for (const p of pages) {
    if (left <= 0) break
    const cut = p.text.slice(0, Math.min(each, left))
    left -= cut.length
    out.push(`[${word} ${p.n}]\n${cut}${cut.length < p.text.length ? ' ...' : ''}`)
  }
  return out.join('\n\n')
}
