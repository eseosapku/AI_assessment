import { readZip, type ZipEntry } from './zip'
import type { DocPage } from './types'

/**
 * The words in a PowerPoint or Word file, in reading order.
 *
 * Read with plain patterns rather than an XML parser: the same code runs in the
 * browser and in tests, and these files are written by programs, not by hand.
 * Every opening tag is matched as one that is not self-closed: <w:p .../> is an
 * empty paragraph, and taking it as an opening swallowed the next one.
 */

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

function decode(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, e: string) => {
    if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? all
    const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
    try {
      return String.fromCodePoint(code)
    } catch {
      return ''
    }
  })
}

const attr = (tag: string, name: string): string | null => {
  const m = tag.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))
  return m ? decode(m[1]) : null
}

/** Relationship ids to the files they name, from a part's .rels. */
function relations(xml: string): Map<string, { type: string; target: string }> {
  const out = new Map<string, { type: string; target: string }>()
  for (const m of xml.matchAll(/<Relationship\s[^>]*>/g)) {
    const id = attr(m[0], 'Id')
    const target = attr(m[0], 'Target')
    if (id && target) out.set(id, { type: attr(m[0], 'Type') ?? '', target })
  }
  return out
}

/** A target like "../notesSlides/notesSlide1.xml", from the part that names it. */
function resolve(from: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1)
  const parts = from.split('/').slice(0, -1)
  for (const p of target.split('/')) {
    if (p === '..') parts.pop()
    else if (p !== '.') parts.push(p)
  }
  return parts.join('/')
}

/** The text of each <a:p> in a drawing, one line each. */
function drawingLines(xml: string): string[] {
  return [...xml.matchAll(/<a:p(?:\s(?:[^>]*[^/>])?)?>([\s\S]*?)<\/a:p>/g)]
    .map((p) =>
      [...p[1].matchAll(/<a:t(?:\s(?:[^>]*[^/>])?)?>([\s\S]*?)<\/a:t>|<a:br\s*\/?>/g)].map((t) => (t[1] === undefined ? ' ' : decode(t[1]))).join('').replace(/\s+/g, ' ').trim(),
    )
    .filter(Boolean)
}

function tableLines(xml: string): string[] {
  return [...xml.matchAll(/<a:tr(?:\s(?:[^>]*[^/>])?)?>([\s\S]*?)<\/a:tr>/g)]
    .map((r) => [...r[1].matchAll(/<a:tc(?:\s(?:[^>]*[^/>])?)?>([\s\S]*?)<\/a:tc>/g)].map((c) => drawingLines(c[1]).join(' ')).join(' | '))
    .filter((r) => r.replace(/[|\s]/g, ''))
}

async function textOf(zip: Map<string, ZipEntry>, name: string): Promise<string> {
  return (await zip.get(name)?.text()) ?? ''
}

export async function readSlides(bytes: Uint8Array): Promise<DocPage[]> {
  const zip = readZip(bytes)
  const deck = await textOf(zip, 'ppt/presentation.xml')
  if (!deck) throw new Error('That does not look like a PowerPoint file.')
  const rels = relations(await textOf(zip, 'ppt/_rels/presentation.xml.rels'))
  // The deck's own order: the files are numbered in the order they were made.
  const order = [...deck.matchAll(/<p:sldId\s[^>]*>/g)]
    .map((m) => rels.get(attr(m[0], 'r:id') ?? '')?.target)
    .filter((t): t is string => !!t)
    .map((t) => resolve('ppt/presentation.xml', t))

  const pages: DocPage[] = []
  for (let i = 0; i < order.length; i++) {
    const path = order[i]
    const xml = await textOf(zip, path)
    let heading = ''
    const body: string[] = []
    // Shapes and tables in the order they are drawn.
    for (const m of xml.matchAll(/<p:sp(?:\s(?:[^>]*[^/>])?)?>([\s\S]*?)<\/p:sp>|<p:graphicFrame(?:\s(?:[^>]*[^/>])?)?>([\s\S]*?)<\/p:graphicFrame>/g)) {
      if (m[2] !== undefined) {
        body.push(...tableLines(m[2]))
        continue
      }
      const kind = attr(m[1].match(/<p:ph(?:\s[^>]*)?\/?>/)?.[0] ?? '', 'type')
      if (kind === 'sldNum' || kind === 'dt' || kind === 'ftr') continue
      const lines = drawingLines(m[1])
      if (!heading && (kind === 'title' || kind === 'ctrTitle')) heading = lines.join(' ')
      else body.push(...lines)
    }
    // What the teacher typed under the slide often says more than the slide.
    const own = relations(await textOf(zip, path.replace(/([^/]+)$/, '_rels/$1.rels')))
    const notesPath = [...own.values()].find((r) => r.type.endsWith('/notesSlide'))?.target
    if (notesPath) {
      const notes = await textOf(zip, resolve(path, notesPath))
      const said = [...notes.matchAll(/<p:sp(?:\s(?:[^>]*[^/>])?)?>([\s\S]*?)<\/p:sp>/g)]
        .filter((s) => attr(s[1].match(/<p:ph(?:\s[^>]*)?\/?>/)?.[0] ?? '', 'type') === 'body')
        .flatMap((s) => drawingLines(s[1]))
      if (said.length) body.push(`Speaker notes: ${said.join(' ')}`)
    }
    const text = [heading, ...body].filter(Boolean).join('\n')
    if (text) pages.push({ n: i + 1, text, ...(heading ? { heading } : {}) })
  }
  return pages
}

/** About a page of a book: where a Word file with no headings is cut. */
const PART_CHARS = 2800

/**
 * A Word file has no fixed pages, so it is cut at its headings, and a long
 * stretch without one is cut into page-sized parts.
 */
export async function readWord(bytes: Uint8Array): Promise<DocPage[]> {
  const zip = readZip(bytes)
  const xml = await textOf(zip, 'word/document.xml')
  if (!xml) throw new Error('That does not look like a Word file.')
  // Heading styles by id: their names are "heading 1", but ids vary by language.
  const headings = new Set<string>()
  for (const m of (await textOf(zip, 'word/styles.xml')).matchAll(/<w:style\s[^>]*>[\s\S]*?<\/w:style>/g)) {
    const id = attr(m[0].slice(0, m[0].indexOf('>')), 'w:styleId')
    const name = m[0].match(/<w:name\s+w:val="([^"]*)"/)?.[1] ?? ''
    if (id && /^(heading [1-3]|title)$/i.test(name)) headings.add(id)
  }

  const parts: { heading?: string; lines: string[] }[] = []
  let size = 0
  const open = (heading?: string) => {
    parts.push({ heading, lines: heading ? [heading] : [] })
    size = 0
  }
  const paragraph = (p: string): string =>
    [...p.matchAll(/<w:t(?:\s(?:[^>]*[^/>])?)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\s*\/?>/g)].map((t) => (t[1] === undefined ? ' ' : decode(t[1]))).join('').replace(/\s+/g, ' ').trim()

  const body = xml.slice(xml.indexOf('<w:body'))
  for (const m of body.matchAll(/<w:tbl>([\s\S]*?)<\/w:tbl>|<w:p(?:\s(?:[^>]*[^/>])?)?>([\s\S]*?)<\/w:p>/g)) {
    if (m[1] !== undefined) {
      const rows = [...m[1].matchAll(/<w:tr(?:\s(?:[^>]*[^/>])?)?>([\s\S]*?)<\/w:tr>/g)].map((r) =>
        [...r[1].matchAll(/<w:tc(?:\s(?:[^>]*[^/>])?)?>([\s\S]*?)<\/w:tc>/g)].map((c) => [...c[1].matchAll(/<w:p(?:\s(?:[^>]*[^/>])?)?>([\s\S]*?)<\/w:p>/g)].map((p) => paragraph(p[1])).join(' ').trim()).join(' | '),
      )
      if (!parts.length) open()
      parts[parts.length - 1].lines.push(...rows.filter((r) => r.replace(/[|\s]/g, '')))
      continue
    }
    const line = paragraph(m[2])
    if (!line) continue
    const style = m[2].match(/<w:pStyle\s+w:val="([^"]*)"/)?.[1]
    if (style && headings.has(style)) {
      const last = parts[parts.length - 1]
      // A heading straight under a heading joins it rather than leaving an empty part.
      if (last?.heading && last.lines.length === 1) last.lines.push(line)
      else open(line)
      continue
    }
    if (!parts.length || size > PART_CHARS) open()
    parts[parts.length - 1].lines.push(line)
    size += line.length
  }
  return parts
    .filter((p) => p.lines.length)
    .map((p, i) => ({ n: i + 1, text: p.lines.join('\n'), ...(p.heading ? { heading: p.heading } : {}) }))
}

/** Typed or pasted notes, cut at blank lines into page-sized parts. */
export function readText(text: string): DocPage[] {
  const pages: DocPage[] = []
  let held = ''
  const push = () => {
    if (held.trim()) pages.push({ n: pages.length + 1, text: held.trim() })
    held = ''
  }
  for (const block of text.replace(/\r\n?/g, '\n').split(/\n\s*\n/)) {
    if (held && held.length + block.length > PART_CHARS) push()
    // One block longer than a part is cut at sentence ends.
    if (block.length > PART_CHARS * 1.5) {
      for (const s of block.match(/[^.!?\n]+[.!?\n]*\s*/g) ?? [block]) {
        if (held.length + s.length > PART_CHARS) push()
        held += s
      }
    } else held += (held ? '\n\n' : '') + block.trim()
  }
  push()
  return pages
}
