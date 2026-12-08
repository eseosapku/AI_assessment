import { cleanChapterName } from '@/lib/studylab/rack'

const clean = (s: string) => String(s ?? '').replace(/[\u0000-\u001f\u007f\ufffd]/g, ' ').replace(/\s+/g, ' ').trim()

const isShouting = (s: string) => /[A-Z]/.test(s) && s === s.toUpperCase() && s.replace(/[^A-Za-z]/g, '').length > 3

function sentenceCase(s: string): string {
  const lower = s.toLowerCase()
  return lower.charAt(0).toUpperCase() + lower.slice(1)
}

/** "UNIT 1: INTRODUCTION TO BIODIVERSITY" becomes { number: 1, name: "Introduction to biodiversity" }. */
export function tidyChapterName(raw: string): { number: number | null; name: string } {
  const text = clean(raw)
  const name = clean(cleanChapterName(text))
  const m = name !== text ? /^(?:chapter|unit|topic|lesson|module|part)\s+(\d+)/i.exec(text) : null
  const number = m ? Number(m[1]) : null
  return { number, name: isShouting(name) ? sentenceCase(name) : name }
}

/** A book code like "Core Math S4 SB" is not a title: use the subject instead. */
const CODE_LIKE = /[_\d]|\bS\d\b|\bSB\b|\bproof|\bexperiment|\bversion\b|\bedu-|\bfor\b.*\b[A-Z]{3,}\b/i

/** Drop the grade/book codes from a raw name: "Core Math S4 SB" becomes "Core Mathematics". */
function stripCodes(raw: string): string {
  return clean(
    raw
      .replace(/_/g, ' ')
      .replace(/\bfor\b.*$/i, '')
      .replace(/\bS\d\s*SB\b|\bS\d\b|\bSB\b|\bexperimental\b.*$|\bversion\b/gi, '')
      .replace(/\bMath\b/gi, 'Mathematics'),
  )
}

export function tidyBookTitle(raw: string, subject: string): string {
  const title = clean(raw)
  if (title && !CODE_LIKE.test(title)) return title
  const subj = clean(subject)
  if (subj && !CODE_LIKE.test(subj)) return subj
  return stripCodes(subj || title) || title
}
