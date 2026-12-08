import { cleanChapterName } from '@/lib/studylab/rack'
import { subjectFromTextbookName } from '@/lib/textbook-subject'

const clean = (s: string) => String(s ?? '').replace(/[\u0000-\u001f\u007f\ufffd]/g, ' ').replace(/\s+/g, ' ').trim()

const isShouting = (s: string) => /[A-Z]/.test(s) && s === s.toUpperCase() && s.replace(/[^A-Za-z]/g, '').length > 3

const KNOWN_ACRONYMS = ['DNA', 'RNA', 'ATP', 'ADP', 'ICT', 'AIDS', 'HIV', 'UK', 'USA', 'UV', 'PCR', 'CPU', 'GDP', 'GNP', 'VAT', 'NADH', 'LED', 'AC', 'DC']
const SMALL_WORDS = new Set(['and', 'of', 'to', 'the', 'in', 'on', 'for', 'with', 'by', 'an', 'a', 'as', 'at', 'is', 'it', 'its', 'are', 'from', 'or', 'use', 'air', 'gas', 'oil', 'sun', 'car', 'sex', 'war', 'law', 'tax', 'map', 'sea', 'ore', 'ice', 'fat', 'pie', 'sum', 'age', 'ion', 'eye', 'ear', 'leg', 'arm', 'bar', 'bay', 'web', 'le', 'la', 'les', 'l', 'de', 'du', 'des', 'd', 'et', 'un', 'une', 'sa', 'son', 'ses', 'au', 'aux', 'en', 'ou', '\u00e0'])

function sentenceCase(s: string): string {
  let first = true
  const out = s.split(/(\s+)/).map((tok) => {
    if (/^\s+$/.test(tok) || tok === '') return tok
    const letters = tok.replace(/[^A-Za-z0-9]/g, '')
    const lower = tok.toLowerCase()
    const known = KNOWN_ACRONYMS.find((k) => k === letters.toUpperCase())
    const looksLikeAcronym = /\d/.test(letters) || (letters.length >= 2 && letters.length <= 3 && !SMALL_WORDS.has(letters.toLowerCase()))
    let word = lower
    if (known || looksLikeAcronym) word = tok.toUpperCase()
    if (first) { first = false; if (!known && !looksLikeAcronym) word = lower.charAt(0).toUpperCase() + lower.slice(1) }
    return word
  })
  return out.join('')
}

/** "UNIT 1: INTRODUCTION TO BIODIVERSITY" becomes { number: 1, name: "Introduction to biodiversity" }. */
export function tidyChapterName(raw: string): { number: number | null; name: string } {
  const text = clean(raw)
  const fr = /^(?:contexte|unit\u00e9|unite)\s+(\d+)\s*[:.\-\u2013\u2014]\s*(\S.*)$/i.exec(text)
  if (fr) {
    const rest = clean(fr[2])
    return { number: Number(fr[1]), name: isShouting(rest) ? sentenceCase(rest) : rest }
  }
  const name = clean(cleanChapterName(text))
  const m = name !== text ? /^(?:chapter|unit|topic|lesson|module|part)\s+(\d+)/i.exec(text) : null
  const number = m ? Number(m[1]) : null
  return { number, name: isShouting(name) ? sentenceCase(name) : name }
}

/** A book code like "Core Math S4 SB" is not a title: use the subject instead. */
const CODE_LIKE = /[_\d]|\bS\d\b|\bSB\b|\bproof|\bexperiment|\bversion\b|\bedu-|\bfor\b.*\b[A-Z]{3,}\b/i

const trimJunk = (s: string) => clean(s).replace(/^[\s\-\u2013\u2014:;,._\u00b7]+|[\s\-\u2013\u2014:;,._\u00b7\u2026]+$/g, '').trim()

/** Drop the grade/book codes from a raw name: "Core Math S4 SB" becomes "Core Mathematics". */
function stripCodes(raw: string): string {
  return trimJunk(
    clean(raw)
      .replace(/_/g, ' ')
      .replace(/\bfor\b.*$/i, '')
      .replace(/\bS\d\s*SB\b|\bS\d\b|\bSB\b|\bexperimental\b.*$|\bversion\b/gi, '')
      .replace(/-+\s*$/g, '')
      .replace(/\bMath\b/gi, 'Mathematics'),
  )
}

/** The short subject a student recognises, from a raw book name. */
export function tidySubject(raw: string): string {
  const text = clean(raw).replace(/_/g, ' ')
  if (/\bgscs\b|general\s+edu/i.test(text)) return 'General Studies'
  if (/\bentrep/i.test(text)) return 'Entrepreneurship'
  if (/\bmath(?:s|ematics)?\b/i.test(text) && !/additional|further|pure|mechanics|probability|statistics/i.test(text)) return 'Mathematics'
  const stripped = stripCodes(text).replace(/^core\s+/i, '')
  return trimJunk(subjectFromTextbookName(stripped)) || stripped || 'Subject'
}

/** Publisher and edition noise out; the kind of book and its author stay. */
function quietTitle(raw: string): string {
  let t = clean(raw)
  if (!/\s/.test(t) && /-/.test(t)) t = t.replace(/-/g, ' ')
  let author = ''
  const paren = /\(([^)]+)\)\s*$/.exec(t)
  if (paren) { author = clean(paren[1]); t = t.slice(0, paren.index) }
  const by = /\bby\s+(.+)$/i.exec(t)
  if (by) { author = clean(by[1]); t = t.slice(0, by.index) }
  t = t
    .replace(/\bcambridge\b/gi, '')
    .replace(/\bigcse\b[\u2122\u00ae]?/gi, '')
    .replace(/[\u2122\u00ae\u00a9]/g, '')
    .replace(/\band\s+o\s+level\b/gi, '')
    .replace(/\bo\s+level\b/gi, '')
    .replace(/\bwith\s+digital\s+access\b.*$/i, '')
    .replace(/\bfor\s+(?:the\s+)?(?:igcse|cambridge)\b.*$/i, '')
  t = trimJunk(t)
  return author ? `${t} \u00b7 ${author}` : t
}

export function tidyBookTitle(raw: string, subject: string): string {
  const title = clean(raw)
  if (title && !CODE_LIKE.test(title)) return quietTitle(title) || title
  const subj = clean(subject)
  if (subj && !CODE_LIKE.test(subj)) return subj
  return tidySubject(subj || title)
}
