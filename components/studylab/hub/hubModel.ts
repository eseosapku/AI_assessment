import { familyFor } from '@/lib/studylab/subjectFamily'
import { placeOf, type HubLesson } from '@/lib/studylab/hubLessons'
import type { MasteryStatus } from '@/lib/studylab/types'
import type { PersonaSnapshot, WeakArea } from '@/lib/studylab/persona'

/** The three switches under the box. Only one list is open at a time, or none. */
export type HubPanel = 'gaps' | 'continue' | 'history'

/** What the drawn tile on a row shows, chosen from the subject. */
export type HubGlyph = 'leaf' | 'root' | 'bolt' | 'flask' | 'chart' | 'clock' | 'book' | 'globe' | 'code' | 'page'

/** Unfinished lessons, in the order they arrived (newest first). The Continue list. */
export function openLessons(lessons: HubLesson[]): HubLesson[] {
  return lessons.filter((l) => placeOf(l).kind !== 'completed')
}

/** Every lesson, most recently touched first. The History list. */
export function historyOrder(lessons: HubLesson[]): HubLesson[] {
  const time = (l: HubLesson) => {
    const t = new Date(l.updated_at || l.created_at).getTime()
    return Number.isFinite(t) ? t : 0
  }
  return [...lessons].sort((a, b) => time(b) - time(a))
}

const DAY_MS = 24 * 60 * 60 * 1000
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

/** The heading a lesson sits under in History: Today, This week, Earlier in November, October, October 2025. */
export function historyGroup(iso: string, now: Date): string {
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return 'Earlier'
  const days = Math.round((startOfDay(now) - startOfDay(d)) / DAY_MS)
  if (days <= 0) return 'Today'
  if (days < 7) return 'This week'
  if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()) return `Earlier in ${MONTHS[d.getMonth()]}`
  if (d.getFullYear() === now.getFullYear()) return MONTHS[d.getMonth()]
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

/** Consecutive runs of lessons under one heading. Expects the list already in History order. */
export function groupHistory(lessons: HubLesson[], now: Date): Array<{ label: string; lessons: HubLesson[] }> {
  const groups: Array<{ label: string; lessons: HubLesson[] }> = []
  for (const lesson of lessons) {
    const label = historyGroup(lesson.updated_at || lesson.created_at, now)
    const last = groups[groups.length - 1]
    if (last && last.label === label) last.lessons.push(lesson)
    else groups.push({ label, lessons: [lesson] })
  }
  return groups
}

/** "Nov 8", with the year only when it is not this one. Empty when the date is unreadable. */
export function shortDate(iso: string, now: Date): string {
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return ''
  const sameYear = d.getFullYear() === now.getFullYear()
  return d.toLocaleDateString('en-US', sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' })
}

/** The word on a gap's row. A gap is a gap; developing reads as shaky, as on the Gap Map. */
export function gapWord(status: MasteryStatus): { word: string; tone: 'bad' | 'warn' } {
  return status === 'gap' ? { word: 'Gap', tone: 'bad' } : { word: 'Shaky', tone: 'warn' }
}

/** "3 to close, 2 developing": the count under the gaps list's heading. Empty when there is nothing to count. */
export function gapTally(persona: PersonaSnapshot | null): string {
  if (!persona) return ''
  const { gaps, developing } = persona.summary
  return [gaps > 0 && `${gaps} to close`, developing > 0 && `${developing} developing`].filter(Boolean).join(', ')
}

/** The request that builds a lesson aimed at one gap, as the old "Study" button sent it. */
export function gapLessonBody(area: WeakArea, userId: string) {
  return {
    user_id: userId,
    title: `Mastering ${area.label}`,
    subject: area.subjectName,
    origin: 'gap',
    textbook_id: area.textbook_id,
    topic_id: area.topic_id,
    subtopic_id: area.subtopic_id ?? null,
  }
}

/** A gap's identity, for keys and for telling whether the box still holds it. */
export function gapKey(area: WeakArea): string {
  return `${area.kind}-${area.topic_id}-${area.subtopic_id ?? 't'}`
}

/**
 * Pasted text that is a question off a sheet rather than a topic: more than one
 * line, or longer than a topic ever is. It goes to the lesson as homework,
 * whole, instead of being squeezed onto the box's one line.
 */
export function isQuestionPaste(text: string): boolean {
  const t = text.trim()
  return t.includes('\n') || t.length > 120
}

/** A homework lesson with no photo is named from its first line. */
export function homeworkTitle(text: string): string {
  return text.trim().split('\n')[0].trim().slice(0, 70) || 'Homework problem'
}

/** The picture on a lesson's tile, from its subject. */
export function glyphFor(subject: string | null | undefined): HubGlyph {
  const s = (subject ?? '').toLowerCase()
  if (/\bchem/.test(s)) return 'flask'
  switch (familyFor(subject).name) {
    case 'life': return 'leaf'
    case 'number': return 'root'
    case 'matter': return 'bolt'
    case 'data': return 'chart'
    case 'time': return 'clock'
    case 'words': return 'book'
    case 'world': return 'globe'
    case 'code': return 'code'
    default: return 'page'
  }
}

/** What kind of thing a dropped or chosen file is, as far as the box can use it. */
export function fileKind(file: { type: string; name: string }): 'image' | 'pdf' | 'text' | null {
  const name = file.name.toLowerCase()
  if (file.type.startsWith('image/')) return 'image'
  if (file.type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf'
  if (file.type === 'text/plain' || name.endsWith('.txt')) return 'text'
  return null
}
