/**
 * How strict a lesson is, decided by where it came from.
 *
 * A lesson opened from the gap map and a lesson a learner started on a whim
 * are not the same object. The gap lesson is remediation: a measurement said
 * they were weak, the plan is the contract for fixing that, and deleting the
 * step that addresses it defeats the reason the lesson exists. An open lesson
 * is exploration, where the plan is a suggestion and freezing it would be the
 * tutor overruling the person who asked for it.
 *
 * The live data makes it concrete rather than a matter of taste: there are 47
 * `scratch` LearnSpaces and not one carries a `subtopic_id`. In an open lesson
 * there is nothing to lock against — locking there is undefined, not strict.
 */

export type LessonOrigin = 'gap' | 'scratch' | 'homework' | 'document'
export type Pace = 'step' | 'run'

export interface LessonPolicy {
  /** What a measured gap does: block the step, or just point it out. */
  gaps: 'lock' | 'advise'
  /** When the plan may be restructured. */
  planEditable: 'always' | 'planning-only'
  defaultPace: Pace
  /** What `finish()` requires. */
  completion: 'all-steps' | 'learner-says'
  planSize: { min: number; max: number }
  /**
   * Whether a learner may skip a step by proving they know it.
   *
   * Only meaningful where something claims they might. A gap lesson exists
   * because a measurement said they were weak, and homework is work they have
   * already attempted — in both, "I already know this" is a claim worth
   * testing. A lesson someone started by typing a topic they wanted to learn
   * is not: offering to test them out of every step of it invites them to skip
   * the thing they just asked for, and reads as the tutor doubting the request.
   */
  testOut: 'offer' | 'hide'
}

export const POLICIES: Record<LessonOrigin, LessonPolicy> = {
  gap: {
    gaps: 'lock',
    planEditable: 'planning-only',
    defaultPace: 'step',
    completion: 'all-steps',
    planSize: { min: 3, max: 4 },
    testOut: 'offer',
  },
  scratch: {
    gaps: 'advise',
    planEditable: 'always',
    // One pace for every lesson: run-ahead was taken out (user, 2026-10-26).
    defaultPace: 'step',
    completion: 'learner-says',
    planSize: { min: 4, max: 6 },
    testOut: 'hide',
  },
  homework: {
    gaps: 'advise',
    planEditable: 'always',
    // Never "run ahead" here: at that pace a step is built in one turn, and a
    // homework step is a question the learner has to hand in. Building it in
    // one turn is doing it for them.
    defaultPace: 'step',
    completion: 'learner-says',
    // Not a syllabus size — the steps are the questions on the sheet, and a
    // sheet has as many as it has.
    planSize: { min: 1, max: 12 },
    testOut: 'offer',
  },
  document: {
    gaps: 'advise',
    planEditable: 'always',
    defaultPace: 'step',
    completion: 'learner-says',
    // What the pages hold decides it (documents/teach.ts, planSizeFor); this is
    // for a lesson whose file has since been removed.
    planSize: { min: 3, max: 6 },
    // Their own notes, often for a second time: "I know this bit" is a fair claim.
    testOut: 'offer',
  },
}

/**
 * The policy for a stored `learnspaces.origin`.
 *
 * Unknown origins get the permissive policy on purpose. `origin` is a free-text
 * column, so a typo or a value added later must not silently produce a lesson
 * that refuses to let a learner move on.
 */
export function policyFor(origin: string | null | undefined): LessonPolicy {
  const key = String(origin ?? '').trim().toLowerCase()
  return POLICIES[key as LessonOrigin] ?? POLICIES.scratch
}
