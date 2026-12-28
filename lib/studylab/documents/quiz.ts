/** A quiz written from one part of a student's own notes, and from nothing else. */

export interface PartText {
  title: string
  subject: string | null
  text: string
}

/** One part's words, as the quiz writer needs them. */
export async function fetchPart(documentId: string, section: string, userId: string): Promise<PartText> {
  const res = await fetch(`/api/studylab/documents/${documentId}?user_id=${encodeURIComponent(userId)}&section=${encodeURIComponent(section)}`)
  const json = await res.json().catch(() => null)
  if (!res.ok || !json?.data?.text) throw new Error(json?.error || 'Couldn’t open that part of your notes.')
  return json.data as PartText
}

export function partQuizPayload(part: PartText, who: { userId: string; className?: string | null; points?: string[] }, lessonQuiz = false): Record<string, unknown> {
  return {
    user_id: who.userId,
    ...(who.className ? { className: who.className, class_name: who.className } : {}),
    // The part is the quiz's name; the school subject is only a hint, as for any pasted notes.
    subject: part.title,
    ...(part.subject ? { subjectDomainHint: part.subject } : {}),
    topics: who.points?.length ? who.points : [part.title],
    textbook_id: null,
    topic_ids: [],
    subtopic_ids: [],
    sourceText: part.text,
    sourceName: part.title,
    count: 10,
    style: 'Test Style (Textbooks)',
    questionType: 'mcq',
    difficultyLevel: 'intermediate',
    ...(lessonQuiz ? { lessonQuiz: true } : {}),
  }
}
