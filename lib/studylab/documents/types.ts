/**
 * A student's own notes, book or slides, read once and taught from.
 *
 * "Document" in code, "your notes" on screen. `material` was taken: it means
 * the things on the board a student handles.
 */

/** What the pages are called, so "slide 4" never reads as "page 4". */
export type PageWord = 'page' | 'slide' | 'part'

export type DocumentKind = 'pdf' | 'slides' | 'word' | 'text' | 'photos'

export interface DocPage {
  /** As the student would find it: page 12, slide 4. */
  n: number
  text: string
  /** A slide's own title, or a heading that opens this part. */
  heading?: string
}

/** A chapter as the file itself lists it. */
export interface DocBookmark {
  title: string
  page: number
  level: number
}

/** A file as read in the browser, before anything is saved. */
export interface ReadDocument {
  name: string
  kind: DocumentKind
  word: PageWord
  pages: DocPage[]
  bookmarks: DocBookmark[]
  /** Pages in the file, when only some were read. */
  pageCount: number
}

/** One part of the outline: what a single lesson teaches. */
export interface DocSection {
  /** p1, p2, ... stable for the life of the document: lessons point at it. */
  id: string
  title: string
  /** One line on what it covers. Empty when it could not be written. */
  about: string
  /** The main things in it, a few words each. */
  points: string[]
  from: number
  to: number
}

export interface DocOutline {
  subject: string
  sections: DocSection[]
}

/** As the page lists it: everything but the text. */
export interface DocumentSummary {
  id: string
  title: string
  kind: DocumentKind
  word: PageWord
  subject: string | null
  pageCount: number
  pagesRead: number
  sections: DocSection[]
  createdAt: string
}
