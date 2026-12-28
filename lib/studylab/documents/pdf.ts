import type { DocBookmark, DocPage } from './types'

/** One run of words as pdf.js gives it. */
export interface TextRun {
  str: string
  /** x and y of its start, y counted up from the foot of the page. */
  transform: number[]
  width: number
  height: number
  hasEOL?: boolean
}

/**
 * A page's words as lines. pdf.js hands back scraps in drawing order with
 * their places; run together with spaces they lose every heading and list,
 * which is what an outline is read from.
 */
export function pageLines(runs: readonly TextRun[]): string {
  const lines: string[] = []
  let line = ''
  let y: number | null = null
  let end = 0
  let size = 0
  const push = () => {
    const t = line.replace(/\s+/g, ' ').trim()
    if (t) lines.push(t)
    line = ''
  }
  for (const r of runs) {
    if (typeof r.str !== 'string') continue
    const x = r.transform[4] ?? 0
    const at = r.transform[5] ?? 0
    const h = Math.abs(r.transform[3] ?? 0) || r.height || size || 10
    if (r.str.trim()) {
      if (y !== null && Math.abs(at - y) > Math.max(size, h) * 0.6) {
        // A space much bigger than a line break is a new block.
        const gap = Math.abs(at - y) > Math.max(size, h) * 2
        push()
        if (gap && lines.length && lines[lines.length - 1] !== '') lines.push('')
      } else if (line && x - end > h * 0.18 && !/\s$/.test(line)) line += ' '
      y = at
      size = h
      end = x + r.width
    }
    line += r.str
    if (r.hasEOL) line += ' '
  }
  push()
  // A word cut over two lines is one word.
  return lines.join('\n').replace(/([a-z])-\n(?=[a-z])/g, '$1').replace(/\n{3,}/g, '\n\n').trim()
}

/**
 * A line printed at the top or foot of most pages: the book's name, a running
 * header. Left in, it is what every part of the outline gets called.
 */
export function dropRunningLines(pages: DocPage[]): DocPage[] {
  if (pages.length < 4) return pages
  // Word for word the same ("Biology for Form 3"), or the same but for a number that keeps pace
  // with the page. "Exercise 3", then "Exercise 4" two pages on, is neither.
  const keys = (l: string, n: number) => {
    const same = l.toLowerCase().trim()
    // One number at a time: in "Notes 2026 | 14 |" the year stands still and the page moves.
    return [same, ...[...same.matchAll(/\d+/g)].slice(0, 4).map((m) => `${same.slice(0, m.index)}#${Number(m[0]) - n}${same.slice(m.index + m[0].length)}`)]
  }
  const edges = ({ text, n }: DocPage) => {
    const l = text.split('\n').filter(Boolean)
    return new Set([l[0], l[1], l[l.length - 2], l[l.length - 1]].filter(Boolean).flatMap((x) => keys(x, n)))
  }
  const seen = new Map<string, number>()
  for (const p of pages) for (const k of edges(p)) seen.set(k, (seen.get(k) ?? 0) + 1)
  // Headers often change by chapter, so a run of pages is enough in a long book.
  const enough = Math.max(3, Math.min(8, pages.length * 0.4))
  const running = new Set([...seen].filter(([k, n]) => n >= enough && k.length < 90).map(([k]) => k))
  return pages.map((p) => {
    const lines = p.text.split('\n')
    const kept = lines.filter((l, i) => !((i < 3 || i >= lines.length - 3) && (keys(l, p.n).some((k) => running.has(k)) || /^(page\s*)?\d{1,4}$/i.test(l.trim()))))
    return { ...p, text: kept.join('\n').trim() }
  })
}

/** Words on a page below which it is a picture of a page. */
export const SCANNED_BELOW = 40

type Pdf = Awaited<ReturnType<typeof import('pdfjs-dist')['getDocument']>['promise']>

export async function openPdf(data: ArrayBuffer): Promise<Pdf> {
  const pdfjs = await import('pdfjs-dist')
  // The same worker the homework photo path uses (lib/studylab/pdfToImage.ts).
  pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`
  return pdfjs.getDocument({ data, isEvalSupported: false }).promise
}

export async function pdfPageText(pdf: Pdf, n: number): Promise<string> {
  const page = await pdf.getPage(n)
  try {
    const { items } = await page.getTextContent()
    return pageLines(items as unknown as TextRun[])
  } finally {
    page.cleanup()
  }
}

type OutlineItem = { title: string; dest: string | unknown[] | null; items?: OutlineItem[] }

/** The file's own chapters, two levels down. An entry that points nowhere is left out. */
export async function pdfBookmarks(pdf: Pdf): Promise<DocBookmark[]> {
  const out: DocBookmark[] = []
  const walk = async (items: OutlineItem[], level: number) => {
    for (const item of items) {
      if (out.length >= 1000) return
      try {
        const dest = typeof item.dest === 'string' ? await pdf.getDestination(item.dest) : item.dest
        const ref = dest?.[0]
        const page = typeof ref === 'number' ? ref + 1 : ref ? (await pdf.getPageIndex(ref as Parameters<Pdf['getPageIndex']>[0])) + 1 : 0
        if (page) out.push({ title: item.title, page, level })
      } catch {
        /* one broken link does not lose the rest */
      }
      if (level < 2 && item.items?.length) await walk(item.items, level + 1)
    }
  }
  const outline = (await pdf.getOutline().catch(() => null)) as OutlineItem[] | null
  if (outline) await walk(outline, 0)
  return out
}

/** A page drawn as a picture, for one with no words in it. */
export async function pdfPageImage(pdf: Pdf, n: number): Promise<string> {
  const page = await pdf.getPage(n)
  try {
    const base = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: Math.min(3, 1500 / Math.max(base.width, base.height)) })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Could not draw the page.')
    await page.render({ canvasContext: ctx, viewport }).promise
    const url = canvas.toDataURL('image/jpeg', 0.82)
    canvas.width = 0
    return url
  } finally {
    page.cleanup()
  }
}
