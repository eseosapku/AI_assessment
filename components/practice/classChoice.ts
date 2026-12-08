import { normalizeCountry } from '@/lib/countries'
import { classLabel, curriculumOptions, normalizeClassName, type ClassChoice } from '@/lib/student-class'
import type { Line } from './model'

/**
 * The class picker's rules, kept pure: the country's classes from /api/classes,
 * the curricula worth offering, the grades grouped as schools group them, and
 * what the foot of the picker offers. Shared by Practice and Settings.
 */

/** One school class of the country and its books, as /api/classes lists them. */
export type CountryClass = { id: number; name: string; year: number; books: { id: number; name: string; curriculum: number }[] }

/**
 * Where a class sits in school order, 1 to 12: Grade 1-12 and P1-P6 by number,
 * JSS1-3 as 7-9, SS1-3 as 10-12. Anything else (a club, a made-up name) is not a school class.
 */
export function schoolYear(name: string): number | null {
  const m = normalizeClassName(name).replace(/\s+/g, '').match(/^(Grade|P|JSS|SS)(\d{1,2})$/i)
  if (!m) return null
  const kind = m[1].toLowerCase()
  const n = Number(m[2])
  const max = kind === 'grade' ? 12 : kind === 'p' ? 6 : 3
  if (n < 1 || n > max) return null
  return (kind === 'jss' ? 6 : kind === 'ss' ? 9 : 0) + n
}

/** The class list to ask for: Nigeria has its own; any other country gets the list Cambridge's books are in. */
export function classListCountry(country: string | null | undefined): 'NG' | 'RW' | 'INT' {
  const c = normalizeCountry(country)
  return c === 'NG' || c === 'RW' ? c : 'INT'
}

/** /api/classes' `data`, cut to the school classes, names tidied ('Grade1' is 'Grade 1'), in school order. */
export function toCountryClasses(data: unknown): CountryClass[] {
  if (!Array.isArray(data)) return []
  const out: CountryClass[] = []
  for (const row of data) {
    const name = normalizeClassName(String(row?.name ?? ''))
    const year = schoolYear(name)
    if (year === null || out.some((k) => k.year === year)) continue
    const books = (Array.isArray(row?.textbooks) ? row.textbooks : [])
      .map((b: { id?: unknown; name?: unknown; curriculum?: unknown }) => ({ id: Number(b?.id), name: String(b?.name ?? ''), curriculum: Number(b?.curriculum) }))
      .filter((b: { id: number; curriculum: number }) => Number.isFinite(b.id) && Number.isFinite(b.curriculum))
    out.push({ id: Number(row?.id), name, year, books })
  }
  return out.sort((a, b) => a.year - b.year)
}

/** A class's books in one curriculum; the same book listed twice counts once. */
export function bookCount(k: CountryClass, curriculum: number): number {
  return new Set(k.books.filter((b) => b.curriculum === curriculum).map((b) => b.name.trim().toLowerCase() || String(b.id))).size
}

export const sameName = (a: string, b: string) => normalizeClassName(a).toLowerCase() === normalizeClassName(b).toLowerCase()
export const sameClass = (a: ClassChoice, b: ClassChoice) => a.curriculum === b.curriculum && sameName(a.className, b.className)

// ── curricula ──────────────────────────────────────────────────────────────

export type CurriculumCard = { numeric: number; name: string; classes: number }

/** Cambridge first, as the approved picker shows it. */
const CARD_ORDER = [1, 0, 2]

/**
 * The country's school curricula that some class has books in, plus any in `keep`
 * (the one being looked at), so a choice never vanishes from under the student.
 */
export function curriculumCards(country: string | null | undefined, classes: CountryClass[], keep: number[] = []): CurriculumCard[] {
  return curriculumOptions(country ?? '')
    .map((o) => ({
      numeric: o.numeric,
      name: o.label.replace(/\s*\(CAIE\)$/, ''),
      classes: classes.filter((k) => bookCount(k, o.numeric) > 0).length,
    }))
    .filter((c) => c.classes > 0 || keep.includes(c.numeric))
    .sort((a, b) => rank(a.numeric) - rank(b.numeric))
}
const rank = (n: number) => (CARD_ORDER.includes(n) ? CARD_ORDER.indexOf(n) : CARD_ORDER.length + n)

// ── grades ─────────────────────────────────────────────────────────────────

export type GradeOption = {
  className: string
  /** What the button shows: the number in Rwanda ('9'), the class in Nigeria ('JSS1'). */
  short: string
  /** REB's own name for the year (P1, S4), under the number. */
  sub: string | null
  /** The accessible name: 'Grade 9', 'Grade 10, S4', 'SS1'. */
  label: string
  books: number
  has: boolean
}
export type GradeGroup = { head: string; grades: GradeOption[] }

const BANDS = {
  NG: [['Primary', 1, 6], ['Junior secondary', 7, 9], ['Senior secondary', 10, 12]],
  other: [['Primary', 1, 6], ['Secondary', 7, 12]],
} as const

/** The country's grades in school order, grouped the way its schools group them; a grade with no books in the curriculum is off. */
export function gradeGroups(country: string | null | undefined, classes: CountryClass[], curriculum: number): GradeGroup[] {
  const ng = classListCountry(country) === 'NG'
  const rebYear = (y: number) => (y <= 6 ? `P${y}` : `S${y - 6}`)
  return (ng ? BANDS.NG : BANDS.other)
    .map(([head, lo, hi]) => ({
      head,
      grades: classes
        .filter((k) => k.year >= lo && k.year <= hi)
        .map((k) => {
          const books = bookCount(k, curriculum)
          const sub = !ng && curriculum === 0 ? rebYear(k.year) : null
          return { className: k.name, short: ng ? k.name : String(k.year), sub, label: sub ? `${k.name}, ${sub}` : k.name, books, has: books > 0 }
        }),
    }))
    .filter((g) => g.grades.length > 0)
}

/** The class nearest this one (in school order) with books in the curriculum, the lower one on a tie. */
export function nearestWithBooks(classes: CountryClass[], className: string, curriculum: number): string | null {
  const year = schoolYear(className) ?? 1
  const withBooks = classes.filter((k) => bookCount(k, curriculum) > 0)
  withBooks.sort((a, b) => Math.abs(a.year - year) - Math.abs(b.year - year) || a.year - b.year)
  return withBooks[0]?.name ?? null
}

/** Another curriculum: the same grade when it has books there, else the nearest grade that does. */
export function switchCurriculum(draft: ClassChoice, curriculum: number, classes: CountryClass[]): ClassChoice {
  const here = classes.find((k) => sameName(k.name, draft.className))
  if (here && bookCount(here, curriculum) > 0) return { className: here.name, curriculum }
  return { className: nearestWithBooks(classes, draft.className, curriculum) ?? draft.className, curriculum }
}

// ── the foot of the picker ─────────────────────────────────────────────────

/**
 * What the picker's foot offers for the class being looked at (`draft`):
 * - mine: it is the student's class and it is showing. Nothing to do.
 * - back: it is the student's class, but another is borrowed. "Back to my class".
 * - borrowed: it is the borrowed class. "Back to my class" or "Make it my class".
 * - choose: another class. "Just for this quiz" or "Make it my class" (Settings: only the latter).
 */
export type FootState = 'mine' | 'back' | 'borrowed' | 'choose'
export function footState(mode: 'practice' | 'settings', draft: ClassChoice, active: ClassChoice, saved: ClassChoice, borrowed: boolean): FootState {
  if (sameClass(draft, saved)) return mode === 'practice' && borrowed && !sameClass(active, saved) ? 'back' : 'mine'
  if (mode === 'practice' && borrowed && sameClass(draft, active)) return 'borrowed'
  return 'choose'
}

// ── the note after a change ────────────────────────────────────────────────

export type ClassNoteKind = 'borrow' | 'mine' | 'back' | 'failed'

/** The note with Undo: what changed, and what stays. */
export function classNote(kind: ClassNoteKind, choice: ClassChoice, saved: ClassChoice): Line {
  if (kind === 'borrow') return [{ b: classLabel(choice) }, `, just for this quiz. Your class is still ${classLabel(saved)}.`]
  if (kind === 'mine') return [{ b: classLabel(choice) }, ' is your class now. Saved in Settings.']
  if (kind === 'back') return ['Back to your class, ', { b: classLabel(saved) }, '.']
  return ['Couldn’t save your class. Try again.']
}
