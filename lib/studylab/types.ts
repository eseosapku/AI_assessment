// Shared StudyLab data shapes used by the canvas, tutor route and persistence.
import type { BlockSource } from './blocks'
import type { PracticeCell } from './practice'
import type { HomeworkSheet } from './homework'
import type { ActivitySpec, ActivityState } from './activities/types'
import type { TeachingIntent } from './activities/intent'
import type { MaterialSpec, MaterialState } from './material/types'

export type MasteryStatus = 'mastered' | 'developing' | 'gap' | 'not_assessed'

export type CardKind =
  | 'concept' | 'code' | 'diagram' | 'mermaid' | 'worked' | 'table' | 'callout' | 'web'
  /** A problem the learner works rather than reads. */
  | 'practice'

// ── Knowledge-check checkpoints ───────────────────────────────────────────────

export type CheckpointQuestion =
  | {
      id: string; format: 'mcq'; prompt: string; options: string[]; answer: number; explain?: string
      /**
       * One line per option, written for a learner who picked it: why that
       * choice is right, or what it missed. Shown on a first miss in place of
       * a generic nudge. Dropped by `coerceQuestion` unless it lines up with
       * `options`.
       */
      optionFeedback?: string[]
    }
  | { id: string; format: 'short'; prompt: string; rubric?: string }
  | { id: string; format: 'code'; prompt: string; language?: string; starter?: string; goal: string }
  | { id: string; format: 'match'; prompt: string; pairs: { left: string; right: string }[] }
  /**
   * A sentence with blanks, each written "___", and a bank of tiles: every
   * answer (answer[i] fills blank i) and one to three that do not belong.
   */
  | { id: string; format: 'fill'; prompt: string; text: string; tiles: string[]; answer: string[] }
  /**
   * Items to put in order, written here in the right order and shown shuffled;
   * each clue says one item comes before another, and ticks as it comes true.
   */
  | { id: string; format: 'order'; prompt: string; items: string[]; clues?: { text: string; before: string; after: string }[] }
  /** Tap the part(s) of one of our own diagrams: region ids from lib/studylab/check/diagramRegions. */
  | { id: string; format: 'tap'; prompt: string; figure: string; answer: string[] }

export interface QuizCell {
  checkpointId: string
  gate: 'hard' | 'soft'
  /** Set on a test-out's questions, whose gate is soft but which are a test. */
  kind?: 'testout'
  question: CheckpointQuestion
  state: 'unanswered' | 'pending' | 'correct' | 'incorrect'
  given?: number | string | string[]
  feedback?: string
  /**
   * Tries spent. While learning a cell stays 'unanswered' between tries and
   * only settles as correct or incorrect when final, so the checkpoint's own
   * marking sees exactly what it always did. Absent on cells saved before.
   */
  attempts?: number
  /** The learner asked to see the answer; the cell settles as incorrect. */
  revealed?: boolean
}

export interface StudyNodeData {
  kind: CardKind | 'stepGroup' | 'image' | 'quiz' | 'checkpointHeader' | 'question' | 'activity' | 'material'
  title?: string
  body?: string
  /** Bullet points for a concept card (e.g. "Key Terms"). */
  items?: string[]
  /** Code card. */
  code?: string
  language?: string
  /** Web sandbox card (HTML+CSS+JS live preview). */
  html?: string
  css?: string
  js?: string
  /** Code card: false ⇒ read-only "showcase" code with no Run button. */
  runnable?: boolean
  /** Diagram card: raw inline SVG markup. */
  svg?: string
  /** Image card: data URL or remote URL of the student's pasted work. */
  imageUrl?: string
  /** Step this card belongs to (for grouping). */
  step?: number
  /** stepGroup node only. */
  label?: string
  cardIds?: string[]
  collapsed?: boolean
  /** Block provenance; absent ⇒ treated as 'ai'. */
  source?: BlockSource
  /** Sticky note color key. */
  color?: string
  /** Mermaid diagram source. */
  mermaid?: string
  /** Comparison table rows (first row = header). */
  rows?: string[][]
  /** Worked-example numbered steps (LaTeX allowed). Also the practice card's solution. */
  steps?: string[]
  /** Practice card: the expected answer, used to settle a match for free. */
  answer?: string
  /** Practice card: what a good answer must show, for the marking call. */
  rubric?: string
  /** Practice card: the learner's attempt and how it was marked. */
  practice?: PracticeCell
  /** Practice card: a question answered by hand (mcq, fill, order or tap) in place of written working. */
  question?: CheckpointQuestion
  /** Made in answer to a question rather than to teach the step. */
  aside?: boolean
  /** Callout variant. */
  variant?: 'definition' | 'tip' | 'warning'
  /** Flashcard faces. */
  card?: { front: string; back: string }
  /** Checklist items. */
  checklist?: { text: string; done: boolean }[]
  /** Frame label + resizable dimensions. */
  frameLabel?: string
  width?: number
  height?: number
  /** Resource board links. */
  links?: { url: string; label?: string }[]
  /** Quiz payload for a checkpoint question node. */
  quiz?: QuizCell
  /** Runnable-code editor state (shape finalised in the runner phase). */
  runner?: Record<string, unknown>
  /** Montessori activity payload (activity nodes only). */
  spec?: ActivitySpec
  /** Persisted student progress within the activity. */
  activityState?: ActivityState
  /** Composable material payload (material nodes only). */
  materialSpec?: MaterialSpec
  /** Persisted student progress within the material. */
  materialState?: MaterialState
}

export interface StudyNode {
  id: string
  /**
   * `question` is a homework question transcribed off the learner's own sheet.
   * It is deliberately not a `CardKind`: there is no `createCard` that makes
   * one, because it is not something a tutor writes.
   */
  type: CardKind | 'stepGroup' | 'image' | 'quiz' | 'checkpointHeader' | 'question' | 'activity' | 'material'
  position: { x: number; y: number }
  data: StudyNodeData
  hidden?: boolean
  width?: number
  height?: number
  source?: BlockSource
}

export interface StudyEdge {
  id: string
  source: string
  target: string
  label?: string
  animated?: boolean
}

export interface PlanStep {
  title: string
  goal: string
}

export interface CanvasState {
  nodes: StudyNode[]
  edges: StudyEdge[]
  viewport?: { x: number; y: number; zoom: number }
  /** The tutor's lesson outline, drafted on the first turn. */
  plan?: PlanStep[]
  /**
   * A homework space's sheet, as read from the photo.
   *
   * Saved with the board because the read is the one time the photo is looked
   * at: re-reading on every load would cost a vision call for something that
   * cannot have changed, and a reload would quietly re-ask which questions to
   * work on.
   */
  homework?: HomeworkSheet
  /**
   * A small version of the first homework photo, for the LearnSpace grid.
   *
   * Kept apart from the full-size one on the board because the grid lists
   * every space at once: shipping the board's copy would put a few hundred
   * kilobytes per card on a page that shows twenty of them.
   */
  thumb?: string
  /**
   * Time spent actually learning in this lesson, in milliseconds: the page
   * visible and the learner active in the last two minutes. Shown on the
   * lesson-complete scene. Absent on boards saved before it was counted.
   */
  activeMs?: number
}

/**
 * What a chat message is for, so the panel can look like something.
 *
 * Every assistant message used to render as the same grey bubble — a proposed
 * plan, a refusal, an error and an ordinary teaching line were visually
 * identical, which is why nothing in the conversation read as more or less
 * important than anything else.
 */
export type ChatMessageKind =
  /** An ordinary line from the tutor, pointing at the board. */
  | 'say'
  /** A proposed outline, with the questions asked beside it. */
  | 'plan'
  /** The state machine declining, in the tutor's voice. */
  | 'refusal'
  /** Something went wrong. */
  | 'error'
  /** What an action did. Not teaching — reported quietly, out of the bubbles. */
  | 'status'
  /** The questions read off a homework sheet, for the learner to choose from. */
  | 'homework'

/** A plan as the chat renders it, with the questions asked beside it. */
export interface ChatPlan {
  steps: { id: string; title: string; goal: string; measured: number | null; locked: boolean; where?: string }[]
  /** A ready-made lesson: there is nothing to change. */
  fixed?: boolean
  questions: string[]
  /** False once the learner has accepted or re-drafted, so the card stops offering. */
  live?: boolean
}

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
  /** Absent means 'say' — an ordinary line from the tutor. */
  kind?: ChatMessageKind
  /** Present on kind:'plan'. */
  plan?: ChatPlan
  /**
   * Present on kind:'homework'. The sheet as read, and whether the picker is
   * still offering — the same `live` idea the plan card uses, so an old list
   * stops taking clicks once a choice has been made.
   */
  sheet?: { questions: { id: string; label: string; text: string }[]; live?: boolean }
  actions?: TutorAction[]
  suggestions?: string[]
  /** Data URL of an image the student attached to this message. */
  imageUrl?: string
  /** On an error: the action to send again when the student taps Try again. Never saved. */
  retryAction?: Record<string, unknown>
}

// ── Tutor → canvas action protocol ────────────────────────────────────────────

export type TutorAction =
  | {
      type: 'createCard'
      id: string
      card: CardKind
      title?: string
      body?: string
      items?: string[]
      code?: string
      language?: string
      runnable?: boolean
      html?: string
      css?: string
      js?: string
      svg?: string
      mermaid?: string
      steps?: string[]
      rows?: string[][]
      variant?: 'definition' | 'tip' | 'warning'
      /** Practice card: the expected answer, and what a good one shows. */
      answer?: string
      rubric?: string
      /** Practice card: a question to answer by hand; checked before it lands, and dropped if it cannot be answered. */
      question?: CheckpointQuestion
      step?: number
      position?: 'auto' | { x: number; y: number }
      /**
       * Made in answer to a question, not as part of teaching the step.
       *
       * Set by the server on an `ask` turn, never by the model. It keeps a
       * learner's own questions from bringing the step's check forward: the
       * step gets taught in full whether or not anyone asked anything.
       */
      aside?: boolean
    }
  | {
      type: 'createActivity'
      id: string
      spec: ActivitySpec
      step?: number
    }
  | {
      type: 'build_material'
      id: string
      spec: MaterialSpec
      step?: number
      /** Stated before build; stripped by dispatch filter, ignored by apply. */
      intent?: TeachingIntent
    }
  | {
      type: 'updateCard'
      id: string
      title?: string
      body?: string
      items?: string[]
      code?: string
      language?: string
      html?: string
      css?: string
      js?: string
      svg?: string
      mermaid?: string
      steps?: string[]
      rows?: string[][]
    }
  | { type: 'connect'; from: string; to: string; label?: string }
  | { type: 'groupStep'; step: number; label: string; cardIds: string[] }
  | { type: 'zoom'; target: 'fit' | 'node' | 'reset'; nodeId?: string }
  | { type: 'highlight'; nodeId: string }
  /**
   * Kana points at a part of a card: it glows, and the bubble's arrow reaches
   * it. `part` is a name from lib/studylab/point.ts; without one, the card.
   */
  | { type: 'point'; nodeId: string; part?: string }
  | {
      type: 'checkpoint'
      id: string
      step: number
      gate: 'hard' | 'soft'
      questions: CheckpointQuestion[]
      /** A test-out: soft-gated (a miss teaches the step) but marked as a test. */
      kind?: 'checkpoint' | 'testout'
    }

export interface TutorResponse {
  say: string
  actions: TutorAction[]
  awaitUser: boolean
  suggestions: string[]
  /** Current step number the tutor is presenting. */
  step?: number
  /** True when the whole topic has been covered. */
  done?: boolean
  /** Lesson outline — present on the first turn only. */
  plan?: PlanStep[]
}
