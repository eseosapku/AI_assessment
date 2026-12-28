import { downscaleDataUrl } from '../imageScale'
import { MAX_PAGES, MIN_TOTAL_CHARS, totalChars } from './outline'
import { readSlides, readText, readWord } from './office'
import { dropRunningLines, openPdf, pdfBookmarks, pdfPageImage, pdfPageText, SCANNED_BELOW } from './pdf'
import type { DocPage, DocumentKind, ReadDocument } from './types'

/** What the file picker offers for notes. */
export const NOTES_ACCEPT =
  '.pdf,.pptx,.docx,.txt,.md,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/*'

export const MAX_FILE_BYTES = 150 * 1024 * 1024
/** Pages read by picture, one paid call each. A scanned chapter fits. */
export const MAX_SCANNED = 40
export const MAX_PHOTOS = 20

/** A reason the student can act on. Anything else thrown reads as "could not be opened". */
export class UnreadableFile extends Error {}

export type FileRead = 'pdf' | 'slides' | 'word' | 'text' | 'image'

export function notesFileKind(file: { type: string; name: string }): FileRead | null {
  const name = file.name.toLowerCase()
  if (file.type.startsWith('image/')) return 'image'
  if (file.type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf'
  if (name.endsWith('.pptx') || file.type.includes('presentationml')) return 'slides'
  if (name.endsWith('.docx') || file.type.includes('wordprocessingml')) return 'word'
  if (file.type.startsWith('text/') || /\.(txt|md)$/.test(name)) return 'text'
  return null
}

/** Why a file cannot be read, said so the student knows what to do. Null when it can. */
export function cannotRead(file: { type: string; name: string; size: number }): string | null {
  const name = file.name.toLowerCase()
  if (/\.(ppt|doc)$/.test(name)) {
    return `That is an older ${name.endsWith('.ppt') ? 'PowerPoint' : 'Word'} file. Open it, save it as ${name.endsWith('.ppt') ? '.pptx' : '.docx'} or PDF, and add that.`
  }
  if (/\.(key|pages|odt|odp)$/.test(name)) return 'Save that as a PDF first, then add the PDF.'
  if (/\.epub$/.test(name)) return 'E-books can’t be read here yet. A PDF of the book can.'
  if (!notesFileKind(file)) return 'That kind of file can’t be read. Try a PDF, PowerPoint, Word file or photos.'
  if (file.size > MAX_FILE_BYTES) return 'That file is too big. Try one chapter of it.'
  if (file.size === 0) return 'That file is empty.'
  return null
}

export interface ReadProgress {
  /** "Reading page 12 of 40": what to say while the student waits. */
  at: number
  of: number
  word: 'page' | 'slide' | 'photo'
}

export interface ReadOptions {
  /** Reads one picture of a page. Resolves to '' when nothing could be read. */
  readImage: (dataUrl: string) => Promise<string>
  onProgress?: (p: ReadProgress) => void
  signal?: AbortSignal
}

const stop = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new DOMException('Stopped', 'AbortError')
}

/** Runs over a list a few at a time, keeping the order of the answers. */
async function inTurn<T, R>(items: readonly T[], width: number, work: (item: T) => Promise<R>, signal?: AbortSignal): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(width, items.length) }, async () => {
      while (next < items.length) {
        stop(signal)
        const i = next++
        out[i] = await work(items[i])
      }
    }),
  )
  return out
}

const dataUrlOf = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(file)
  })

async function readPdfFile(file: File, o: ReadOptions): Promise<ReadDocument> {
  let pdf
  try {
    pdf = await openPdf(await file.arrayBuffer())
  } catch (e) {
    if ((e as Error)?.name === 'PasswordException') throw new UnreadableFile('That PDF is locked with a password. Save a copy without one, and add that.')
    throw e
  }
  try {
    const count = Math.min(pdf.numPages, MAX_PAGES)
    const texts: DocPage[] = []
    for (let n = 1; n <= count; n++) {
      stop(o.signal)
      if (n === 1 || n % 5 === 0 || n === count) o.onProgress?.({ at: n, of: count, word: 'page' })
      texts.push({ n, text: await pdfPageText(pdf, n).catch(() => '') })
    }
    let pages = dropRunningLines(texts)

    // Pages that are pictures. In a file that has words, they are its figures
    // and covers and are left alone unless they are a good part of it.
    const blank = pages.filter((p) => p.text.length < SCANNED_BELOW).map((p) => p.n)
    if (blank.length > pages.length * 0.3) {
      const scans = blank.slice(0, MAX_SCANNED)
      let done = 0
      const read = await inTurn(scans, 3, async (n) => {
        const text = await o.readImage(await pdfPageImage(pdf, n)).catch(() => '')
        o.onProgress?.({ at: ++done, of: scans.length, word: 'page' })
        return { n, text }
      }, o.signal)
      const by = new Map(read.map((r) => [r.n, r.text]))
      pages = pages.map((p) => (by.get(p.n) ? { ...p, text: by.get(p.n)! } : p))
    }
    return {
      name: file.name, kind: 'pdf', word: 'page', pages: pages.filter((p) => p.text),
      bookmarks: await pdfBookmarks(pdf), pageCount: pdf.numPages,
    }
  } finally {
    void pdf.destroy()
  }
}

/** Photos of pages, in the order they were chosen. */
async function readPhotos(files: File[], o: ReadOptions): Promise<ReadDocument> {
  let done = 0
  o.onProgress?.({ at: 0, of: files.length, word: 'photo' })
  const texts = await inTurn(files, 3, async (f) => {
    const text = await dataUrlOf(f).then((u) => downscaleDataUrl(u)).then(o.readImage).catch(() => '')
    o.onProgress?.({ at: ++done, of: files.length, word: 'photo' })
    return text
  }, o.signal)
  const pages = texts.map((text, i) => ({ n: i + 1, text })).filter((p) => p.text)
  if (!pages.length) throw new UnreadableFile('Couldn’t read the words in that. Take it again in good light, flat and straight on.')
  return { name: 'Photos of my notes', kind: 'photos', word: 'page', pages, bookmarks: [], pageCount: files.length }
}

/** Reads what the student chose. Several files are only for photos of pages. */
export async function readNotes(files: File[], o: ReadOptions): Promise<ReadDocument> {
  if (files.length > 1) {
    if (!files.every((f) => notesFileKind(f) === 'image')) throw new UnreadableFile('Add one file at a time. Photos can go in together.')
    if (files.length > MAX_PHOTOS) throw new UnreadableFile(`Up to ${MAX_PHOTOS} photos at a time.`)
  }
  const [file] = files
  const why = file ? files.map(cannotRead).find(Boolean) : 'Choose a file first.'
  if (why) throw new UnreadableFile(why)

  const kind = notesFileKind(file)
  let doc: ReadDocument
  if (kind === 'image') doc = await readPhotos(files, o)
  else if (kind === 'pdf') doc = await readPdfFile(file, o)
  else if (kind === 'text') doc = notesFromText(await file.text(), file.name)
  else {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const pages = kind === 'slides' ? await readSlides(bytes) : await readWord(bytes)
    const as: DocumentKind = kind === 'slides' ? 'slides' : 'word'
    doc = { name: file.name, kind: as, word: kind === 'slides' ? 'slide' : 'part', pages, bookmarks: [], pageCount: pages[pages.length - 1]?.n ?? 0 }
  }
  if (totalChars(doc.pages) < MIN_TOTAL_CHARS) {
    throw new UnreadableFile(
      kind === 'slides' ? 'Those slides are nearly all pictures. Save them as a PDF and add that, so the pictures can be read.' : 'There are not enough words in that to teach from.',
    )
  }
  return doc
}

export function notesFromText(text: string, name = 'My notes'): ReadDocument {
  const pages = readText(text)
  return { name, kind: 'text', word: 'part', pages, bookmarks: [], pageCount: pages.length }
}
