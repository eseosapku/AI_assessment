import { CURRICULUM_REGISTRY, curriculaForCountry } from '@/lib/curriculum-registry'
import { normalizeCountry } from '@/lib/countries'
import { deriveGradeFromClassName } from '@/lib/school-class-options'

export type ClassChoice = { className: string; curriculum: number }

/** sessionStorage key for "Just for this quiz". */
export const BORROWED_CLASS_KEY = 'ss-borrowed-class'

/** 'Grade1' -> 'Grade 1', ' grade 10 ' -> 'Grade 10'. Nigerian names are left alone. */
export function normalizeClassName(raw: string): string {
  const name = String(raw ?? '').trim().replace(/\s+/g, ' ')
  const grade = name.match(/^grade\s*(\d{1,2})$/i)
  if (grade) return `Grade ${Number(grade[1])}`
  return name
}

function isKnownClassName(name: string): boolean {
  return /^Grade \d{1,2}$/.test(name) || /^(P|JSS|SS)\d$/i.test(name)
}

export function curriculumOptions(country: string) {
  return curriculaForCountry(normalizeCountry(country), { schoolOnly: true }).map((c) => ({
    numeric: c.numeric,
    label: c.label,
    shortLabel: c.shortLabel,
  }))
}

/** Cambridge is named by its course, always with "Cambridge" in it: a Rwandan "Primary" is another thing. */
function cambridgeCourse(grade: number | null): string | null {
  if (grade === null) return null
  if (grade <= 6) return 'Cambridge Primary'
  if (grade <= 9) return 'Cambridge Lower Secondary'
  if (grade <= 11) return 'Cambridge IGCSE'
  if (grade === 12) return 'Cambridge AS Level'
  return null
}

export function classLabel(choice: ClassChoice): string {
  const className = normalizeClassName(choice.className)
  const grade = deriveGradeFromClassName(className)
  if (choice.curriculum === 1) {
    return `${className} · ${cambridgeCourse(grade) ?? 'Cambridge'}`
  }
  if (choice.curriculum === 0) {
    const sYear = grade !== null && grade >= 7 && grade <= 12 ? ` (S${grade - 6})` : ''
    return `${className} · REB${sYear}`
  }
  const short = curriculaForCountry('NG', { schoolOnly: true }).find((c) => c.numeric === choice.curriculum)?.shortLabel
  return short ? `${className} · ${short}` : className
}

/** The country's own school curriculum when it has one (NG -> NERDC), else the first listed. */
function homeCurriculum(options: { numeric: number }[]): number {
  const own = options.find((o) => CURRICULUM_REGISTRY[o.numeric]?.countries !== 'all')
  return (own ?? options[0])?.numeric ?? 1
}

export function defaultClassFor(user: {
  class?: string | null
  country?: string | null
  curriculum?: number | null
}): ClassChoice {
  const country = normalizeCountry(user.country)
  const options = curriculumOptions(country)
  const saved = user.curriculum
  const curriculum = typeof saved === 'number' && Number.isFinite(saved) ? saved : homeCurriculum(options)
  const cls = normalizeClassName(user.class ?? '')
  if (cls && isKnownClassName(cls)) return { className: cls, curriculum }
  return { className: country === 'NG' ? 'SS1' : 'Grade 10', curriculum }
}
