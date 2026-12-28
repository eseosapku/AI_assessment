// app/api/studylab/tutor/dispatch.ts
import { LEVEL_RULE, ORIGIN_RULE, OWN_WORDS_PLAN_RULE, OWN_WORDS_TEACH_RULE } from '@/lib/studylab/teachingRules'
import { callGemma, parseJsonRobust } from '@/lib/bedrock'
import { modelForJob, fallbackForJob, reasoningForJob } from '@/lib/studylab/lessonJobs'
import type { LessonPolicy } from '@/lib/studylab/lessonPolicy'
import {
  nextBeat, passCheck, failCheck, requestTestOut, skipStep, jumpTo,
  setPace, stop, finish, acceptPlan, editPlan, proposePlan, beginCheck, stageOf, withStage,
  type LessonRun, type LessonStep, type Transition, type Stage,
} from '@/lib/studylab/lessonRun'
import type { PlanEdit } from '@/lib/studylab/lessonRun'
import type { Pace } from '@/lib/studylab/lessonPolicy'
import { applyLocks } from '@/lib/studylab/stepLocks'
import { isValidQuestion, coerceQuestion, markCheck, missedQuestions, salvageQuestions, type CheckAnswers } from '@/lib/studylab/quiz'
import { parseBoardSummary, type BoardSummary, type Explored } from '@/lib/studylab/boardSummary'
import { authorState, stationVersion } from '@/lib/studylab/stationJobs'
import { verifyBundleCode, type Outcome, type StationBundle } from '@/lib/studylab/stationBundle'
import { parseHomeworkSheet, stepsFromQuestions } from '@/lib/studylab/homework'
import { checkSource, clampPages, planSource, teachSource, type LessonSource } from '@/lib/studylab/documents/teach'
import { isCardKind } from '@/lib/studylab/blocks'
import { parseImageDataUrl } from '@/lib/studylab/imageMime'
import { fenceStudentText, MAX_TYPED_CHARS } from '@/lib/studylab/untrusted'
import { isValidAction, plainTitle, titleKey } from '@/lib/studylab/actions'
import type { CheckpointQuestion } from '@/lib/studylab/types'
import type { Database } from '@/lib/db'
import { systemPrompt, stationSystemPrompt } from './system-prompt'
import { stagePrompt } from './stagePrompt'
import { COMPREHENSION_CHIPS } from '@/lib/studylab/chips'
import { isAlgebraBuild, validateSpec } from '@/lib/studylab/activities/validate'
import { COMPOSE_IS_NOT_ALGEBRA } from '@/lib/studylab/activities/patterns/compose'
import { parseIntent, checkIntent, checkMaterialIntent, type TeachingIntent } from '@/lib/studylab/activities/intent'
import { getApparatus } from '@/lib/studylab/material/canon'
import { validateMaterial } from '@/lib/studylab/material/validate'
import { advertiseVocabulary } from '@/lib/studylab/material/advertiseVocabulary'
import { unmatchedArt, sameName } from '@/lib/studylab/activities/artMatch'
import { pictureFits } from '@/lib/studylab/meaning/art'
import { meaningFaults } from '@/lib/studylab/meaning'
import { DIMENSIONS } from '@/lib/studylab/activities/dimensions'
import { assetCatalogPromptBlock, assetHint } from '@/lib/studylab/activities/assetCatalog'
import { BALANCE_PAN, COMPARE_ZONE } from '@/lib/studylab/activities/dropZoneGeometry'
import { byHandFormats } from './questionFormats'
import { sceneCatalogue } from '@/lib/studylab/engines'

export type LessonAction =
  /** `answer` is present on a re-draft, carrying what the learner said back. */
  | { type: 'draft_plan'; answer?: string }
  /**
   * `pace` is chosen on the plan card before the lesson starts. It used to be
   * defaulted silently, which left the learner with a setting they had never
   * been asked about and no reason to believe it was theirs to change.
   */
  | { type: 'accept_plan'; pace?: Pace }
  | { type: 'edit_plan'; edit: PlanEdit }
  | { type: 'next_beat' }
  | { type: 'test_out'; stepId: string; checkpointId: string }
  | { type: 'answer_check'; passed: boolean; missed?: string[]; answers?: CheckAnswers }
  | { type: 'skip'; stepId: string }
  | { type: 'jump'; stepId: string }
  | { type: 'set_pace'; pace: Pace }
  | { type: 'stop' }
  | { type: 'finish' }
  /**
   * `image` is a photo of their own work, pasted into the chat.
   *
   * The attach button has always been there and the photo has always shown in
   * the transcript; nothing ever read it, so the tutor answered as though the
   * page were not in front of it.
   */
  | { type: 'ask'; question: string; image?: string }
  /**
   * "Not really" after an explanation. Not a request to hear it again: the
   * tutor asks which part is unclear, with the likeliest sticking points as
   * chips, and explains only the one the learner picks. Nothing moves.
   */
  | { type: 'diagnose'; about?: string }
  /**
   * Get help, after a miss: the question, and what the learner did, described
   * on the page (lib/studylab/attempt.ts). The tutor reads the attempt back and
   * asks one question that narrows the gap. Nothing moves.
   */
  | { type: 'help'; nodeId: string; prompt: string; attempt: string }
  /**
   * Homework only, and the replacement for `draft_plan` + `accept_plan` there.
   *
   * The questions the learner picked off their own sheet become the steps, so
   * no model call drafts anything: a sheet is already an ordered plan somebody
   * set them, and asking a model to invent a different one produced a five-step
   * course in Engineering Economics for a single pump question.
   */
  | { type: 'start_homework'; sheet: unknown; questionIds: string[] }
  /**
   * A second page of the same assignment, added to a plan already running.
   *
   * Separate from `start_homework` because it must NOT teach: the learner is
   * part-way through question two, and a teaching turn here would add another
   * card to that rather than acknowledge the page. `editPlan` keeps the current
   * step where it is, so the new questions simply wait their turn.
   */
  | { type: 'add_homework_page'; sheet: unknown; questionIds: string[] }

export interface DispatchInput {
  run: LessonRun
  policy: LessonPolicy
  userId: string | null
  action: LessonAction
  /** Everything the teaching job needs to write its cards. Absent in tests. */
  context?: Record<string, unknown>
  /** The student's own pages, when the lesson teaches them. */
  source?: LessonSource | null
  /** The lesson's id, where its stations written ahead are found. Absent in tests. */
  spaceId?: string
  /** How a turn waits for a station nearly written. Tests pass their own. */
  sleep?: (ms: number) => Promise<void>
  requestId?: string
  /**
   * When the route must answer by, as epoch ms. Amplify ends a request at
   * 30 s and the student reads a gateway error page; past this the model
   * call is abandoned so the route can say so itself. Absent in tests.
   */
  deadline?: number
}

/**
 * Time a closing check needs to be worth starting. The cheap model takes a
 * few seconds; started any later, it would cost the turn it rides on.
 */
const CLOSE_CHECK_BUDGET_MS = 8_000

/** Aborts a model call at the deadline. Undefined without one. */
function signalFor(deadline: number | undefined): AbortSignal | undefined {
  if (deadline === undefined) return undefined
  return AbortSignal.timeout(Math.max(1, deadline - Date.now()))
}

/** The plan as the chat renders it: steps, why any is locked, and the questions. */
export interface PlanCard {
  steps: { id: string; title: string; goal: string; measured: number | null; locked: boolean; where?: string }[]
  questions: string[]
}

export interface DispatchResult {
  run: LessonRun
  say: string
  actions: unknown[]
  suggestions: string[]
  refusal?: string
  /**
   * The refusal is a turn that failed for a reason pressing again can fix
   * (a reply that did not parse, a check that did not write), so the page
   * offers Try again. Absent on a refusal that is a rule, which would only
   * refuse again.
   */
  retry?: boolean
  plan?: PlanCard
  /**
   * What just happened, when an action only moved state.
   *
   * Kept apart from `say` because it is not the tutor teaching — it is the
   * system reporting — and the chat renders the two differently. Collapsing
   * them would put "Switched to whole steps" in the same bubble as an
   * explanation of covalent bonding.
   */
  ack?: string
  /**
   * What the tutor said it was teaching, for every material it attempted —
   * collected before `materialRefusals` is applied, so a refused attempt is
   * in here too.
   *
   * That inclusion is deliberate, not a leak: the whole question this phase
   * asks is whether the tutor reasons about a material or reaches for the
   * same apparatus every time, and a claim it made and then had refused is as
   * much evidence of that as one that was kept. Neither is visible from the
   * board alone.
   */
  intents?: TeachingIntent[]
  /** Materials refused, with the reason each was refused. */
  materialRefusals?: string[]
}

/** Actions that only move state. None of these is worth a model call. */
function transitionFor(input: DispatchInput): Transition {
  const { run, policy, action } = input
  switch (action.type) {
    case 'draft_plan': return proposePlan(run, [])
    case 'accept_plan': {
      // The pace is applied first so the very first beat already obeys it.
      // setPace only ever fails on a run that has finished, and acceptPlan
      // would refuse that anyway — so a refusal here is still the honest one.
      if (!action.pace) return acceptPlan(run)
      const paced = setPace(run, action.pace)
      return paced.ok ? acceptPlan(paced.run) : paced
    }
    case 'edit_plan': return editPlan(run, action.edit, policy)
    case 'start_homework': {
      const steps = stepsFromQuestions(parseHomeworkSheet(action.sheet), action.questionIds)
      if (steps.length === 0) return { ok: false, reason: 'Pick at least one question to work on.' }
      const proposed = proposePlan(run, steps)
      return proposed.ok ? acceptPlan(proposed.run) : proposed
    }
    case 'add_homework_page': {
      // Built here, not sent: the steps decide what the lesson is, and a client
      // that could post its own would be posting its own lesson.
      const steps = stepsFromQuestions(
        parseHomeworkSheet(action.sheet),
        action.questionIds,
        run.steps.length,
      )
      if (steps.length === 0) return { ok: false, reason: 'Pick at least one question from that page.' }
      return editPlan(run, { add: steps }, policy)
    }
    case 'next_beat': return nextBeat(run)
    case 'test_out': return requestTestOut(run, action.stepId, action.checkpointId, policy)
    case 'answer_check': {
      // Marked here when the run holds the questions; the page's `passed` is
      // only taken for a check opened before they were kept.
      const questions = run.openCheck?.questions
      const passed = questions?.length ? markCheck(questions, action.answers) : action.passed
      return passed ? passCheck(run) : failCheck(run, action.missed ?? [])
    }
    case 'skip': return skipStep(run, action.stepId, policy)
    case 'jump': return jumpTo(run, action.stepId, policy)
    case 'set_pace': return setPace(run, action.pace)
    case 'stop': return stop(run)
    case 'finish': return finish(run, policy)
    // A question is not progress: state passes through unchanged.
    case 'ask': return { ok: true, run }
    case 'diagnose': return { ok: true, run }
    case 'help': return { ok: true, run }
  }
}

/**
 * Cards on one step before the tutor is told to close it with a check.
 *
 * Counted on the board rather than in `beats`, because beats do not measure
 * what they were standing in for. `accept_plan` teaches the first turn without
 * incrementing `beats`, so at "run" pace — where one turn builds three or four
 * cards — step one reached TEN cards before its check appeared. The board knows
 * how much has been taught; the counter only knew how many times a button was
 * pressed.
 *
 * The SYSTEM prompt already says each step is one idea and 2-4 cards is plenty.
 * This is the number that makes that true.
 */
const CARDS_BEFORE_CHECK = 3

/**
 * Whether this step has been taught enough that it should now be checked.
 *
 * Counted since the LAST check on this step, not since the step began. Reading
 * "this step already has a checkpoint" as "this step is finished with being
 * checked" is what made a missed question unrecoverable: the check was failed,
 * the tutor re-taught the point as it should, and then never asked again —
 * fifteen more cards on one idea and no way to reach the next step.
 *
 * A first check comes after a step's worth of teaching. A retry comes sooner:
 * the learner has already had the step, and one card re-teaching the thing they
 * missed is the whole of what is new.
 *
 * Cards made in answer to a question are not teaching and do not count, so a
 * step gets taught in full whether or not the learner asked anything.
 *
 * At "step by step" the first turn of a step can never close it, whatever it
 * built. The pace promises "one card at a time, I stop after each so you can
 * ask" — and the model opened a step with four cards and a quiz, which is the
 * other pace wearing this one's label. A count of cards cannot tell those
 * apart; a count of turns can.
 */
function shouldCloseStep(board: BoardSummary, stepNo: number, run: LessonRun): boolean {
  // A station closes on its stage, not on a count of cards: at its check, or at
  // the end of a whole-station turn at run pace. Only the station being taught.
  const stage = stationStage(run, run.steps[stepNo - 1])
  if (stage) return stepNo === run.currentStep + 1 && (run.pace === 'run' || stage === 'check')
  if (run.pace === 'step' && run.beats < 1) return false
  // After three misses the turn is spent re-teaching the idea a different way,
  // and a check on the end of that is a fourth attempt at the same ground with
  // nothing new behind it. The turn after this one asks again.
  const missed = board.askedByStep[stepNo]?.length ?? 0
  if (missed >= 3 && (board.cardsSinceCheck[stepNo] ?? 0) < 1) return false
  const since =
    board.cardsSinceCheck[stepNo] ??
    board.cards.filter((c) => c.step === stepNo && !c.aside).length
  const retry = board.checkedSteps.includes(stepNo)
  return since >= (retry ? 1 : CARDS_BEFORE_CHECK)
}

/**
 * The stage a teaching turn on this step follows, or null when it is taught the
 * way lessons were before stations: a run from before them, or a homework step
 * -- a question the student was set is worked through from their own attempt,
 * not explored from scratch.
 */
function stationStage(run: LessonRun, step: LessonStep | undefined): Stage | null {
  return step && !step.homework ? stageOf(run) : null
}

/**
 * Said when an explore turn came back with only reading. Asked once: the first
 * answer of a lesson that goes on beats a refusal, so a second miss is taken.
 */
const EXPLORE_AGAIN = [
  'EXPLORE, AGAIN: your reply opened this station with reading and nothing to handle.',
  'Reply again with the explore turn THE STAGE asks for: ONE material ("createActivity" or',
  '"build_material"), or where no material honestly fits, ONE "practice" card titled "Predict: ..." --',
  'and no "concept", "table", "callout", "mermaid" or "worked" card.',
].join('\n')

/** Time a second explore call needs; with less left, the first answer stands. */
const EXPLORE_AGAIN_BUDGET_MS = 12_000

/**
 * Whether a turn's actions, as they would be kept, give the student something
 * to handle: a material, or a problem to work.
 */
function opensWithHands(actions: unknown, run: LessonRun): boolean {
  const returned = Array.isArray(actions) ? actions : []
  const { kept: activities } = refuseUnjustifiedActivities(fitCardsToLesson(returned, run))
  const { kept } = refuseUnjustifiedMaterials(activities)
  return kept.some((a) => {
    if (!isValidAction(a)) return false
    const type = (a as { type?: unknown }).type
    return type === 'createActivity' || type === 'build_material' || (type === 'createCard' && (a as { card?: unknown }).card === 'practice')
  })
}

/**
 * At most one point a turn, the first valid one: two glowing parts and one
 * arrow is a turn that points at nothing in particular.
 */
function onePoint(actions: unknown[]): unknown[] {
  const first = actions.find((a) => isValidAction(a) && (a as { type?: unknown }).type === 'point')
  return actions.filter((a) => !(a && typeof a === 'object' && (a as { type?: unknown }).type === 'point') || a === first)
}

/**
 * The board with the cards this turn just made counted in.
 *
 * The summary arrives from the client and predates the turn, so without this
 * the step is judged one turn behind and its check always lands late. Cards
 * made in answer to a question are left out, the same as everywhere else.
 */
function boardWithTurn(board: BoardSummary, actions: unknown[], stepNo: number): BoardSummary {
  const madeNow = actions.filter(
    (a) =>
      !!a &&
      typeof a === 'object' &&
      (a as { type?: unknown }).type === 'createCard' &&
      (a as { aside?: unknown }).aside !== true,
  ).length
  const base =
    board.cardsSinceCheck[stepNo] ??
    board.cards.filter((c) => c.step === stepNo && !c.aside).length
  return { ...board, cardsSinceCheck: { ...board.cardsSinceCheck, [stepNo]: base + madeNow } }
}

const ALWAYS_TEACHES = new Set(['accept_plan', 'next_beat', 'answer_check', 'start_homework'])

/**
 * Whether this turn should call the teaching job.
 *
 * `jump` is the conditional one. Going BACK to a step that already has cards
 * must not regenerate them — the learner is returning to re-read what they
 * read, and a second explanation of the same thing costs a paid call and
 * clutters the board. But jumping to a step that has never been taught used to
 * do nothing visible at all: the rail highlight moved and the lesson sat there
 * until the learner pressed Continue, with no way to tell the click had even
 * registered. Landing on an empty step teaches it.
 */
function needsTeaching(action: LessonAction, run: LessonRun, board: BoardSummary): boolean {
  if (ALWAYS_TEACHES.has(action.type)) return true
  if (action.type !== 'jump') return false

  const target = run.steps[run.currentStep]
  if (!target) return false
  // Step numbers on cards are 1-based, matching what the prompt asks for.
  return !board.cards.some((c) => c.step === run.currentStep + 1)
}

/**
 * Applies one action, then calls the one job the new state requires.
 *
 * A refusal returns immediately with the run untouched and no model call: a
 * learner hammering a locked step should cost nothing. A failed parse likewise
 * leaves state alone, so a retry is always safe.
 */
export async function applyAction(input: DispatchInput): Promise<DispatchResult> {
  const transition = transitionFor(input)
  if (!transition.ok) {
    return { run: input.run, say: '', actions: [], suggestions: [], refusal: transition.reason }
  }

  let advanced = transition.run

  // Back on a station that was taught already: its cards are on the board, so
  // it picks up at practice rather than exploring the same thing again. An
  // untaught one still opens at explore.
  if (
    input.action.type === 'jump' &&
    advanced.currentStep !== input.run.currentStep &&
    stageOf(advanced) === 'explore' &&
    !needsTeaching(input.action, advanced, parseBoardSummary(input.context?.board))
  ) {
    advanced = withStage(advanced, 'practice')
  }

  // test_out deliberately bypasses NEEDS_TEACHING: that path calls the
  // teaching job, which writes cards. A test-out needs questions, from the
  // check job, on the cheap model — not a lesson.
  if (input.action.type === 'test_out') {
    return applyTestOut(input, advanced)
  }

  // Asking is answered like a teaching turn, but its transition above was a
  // no-op, so nothing here is allowed to advance the lesson.
  if (input.action.type === 'ask') {
    return applyAsk(input, advanced)
  }

  if (input.action.type === 'diagnose') {
    return applyDiagnose(input, advanced)
  }

  if (input.action.type === 'help') {
    return applyHelp(input, input.action, advanced)
  }

  const board = parseBoardSummary(input.context?.board)

  if (!needsTeaching(input.action, advanced, board) || advanced.phase === 'done') {
    // Never silent. A state-only action that returns nothing to show leaves the
    // learner unable to tell whether their click did anything — which is how
    // "I clicked a step and had to press Continue to find out if it worked"
    // happens. This costs no model call.
    return {
      run: advanced,
      say: '',
      actions: [],
      suggestions: [],
      ack: acknowledge(input.action, advanced, board),
    }
  }

  const step = advanced.steps[advanced.currentStep]
  if (!step) return { run: advanced, say: '', actions: [], suggestions: [] }

  // The station stage this turn teaches; null on a run from before stations.
  const stage = stationStage(advanced, step)
  // What was just missed, for a near-twin: the questions of the check this
  // action failed, marked here from the questions the run kept, and a missed
  // practice problem still on this step.
  // Only a check that was failed: a pass with one wrong answer left a twin of
  // it on the next station's turn.
  const asked = input.action.type === 'answer_check' ? input.run.openCheck?.questions : undefined
  const failed =
    input.action.type === 'answer_check' && asked?.length && !markCheck(asked, input.action.answers)
      ? missedQuestions(asked, input.action.answers)
      : []
  const missed = [...new Set([...failed, ...(board.missedByStep[advanced.currentStep + 1] ?? [])])].slice(0, 3)

  // A station written ahead is served as written, with no model call.
  const authored = await authoredTurn(input, advanced, step, stage, board, missed)
  if (authored.result) return authored.result
  advanced = authored.run

  const prompt = buildTeachPrompt(advanced, step, input.context ?? {}, false, missed, input.source)
  const teach = (text: string) =>
    callGemma(text, {
      maxTokens: 2600,
      temperature: 0.6,
      model: modelForJob('teach_beat'),
      reasoningEffort: reasoningForJob('teach_beat'),
      noGemmaFallback: true,
      fallbackModel: fallbackForJob('teach_beat'),
      usage: input.requestId
        ? { feature: 'lesson_teach_beat', requestId: input.requestId, userId: input.userId }
        : undefined,
      signal: signalFor(input.deadline),
    })
  const raw = await teach(prompt)

  let parsed: { say?: unknown; actions?: unknown; suggestions?: unknown }
  try {
    parsed = parseJsonRobust(raw)
  } catch {
    // State must not advance on a failed parse — the learner retries the same
    // action and gets the same starting point.
    return {
      run: input.run,
      say: '',
      actions: [],
      suggestions: [],
      refusal: 'That did not come through. Try that again.',
      retry: true,
    }
  }

  // A station opens with the student's hands. Told so, the model still opens
  // with a reading card often enough to matter, and a reading card first is the
  // whole thing stations exist to undo -- so it is asked once more, saying what
  // was wrong. The second answer is taken whatever it holds.
  if (
    stage === 'explore' &&
    !opensWithHands(parsed?.actions, advanced) &&
    (input.deadline === undefined || input.deadline - Date.now() > EXPLORE_AGAIN_BUDGET_MS)
  ) {
    try {
      const again = parseJsonRobust(await teach(`${prompt}\n\n${EXPLORE_AGAIN}`)) as typeof parsed
      // Taken only if it has something to handle that survives the checks: a
      // second answer whose materials are all refused would swap usable cards
      // for a line about a material that is not there.
      if (opensWithHands(again?.actions, advanced)) parsed = again
    } catch {
      /* the first answer stands */
    }
  }

  const say = typeof parsed?.say === 'string' ? parsed.say.trim() : ''
  const returned = Array.isArray(parsed?.actions) ? parsed.actions : []

  // A turn that says nothing and builds nothing is a dead turn. The client only
  // renders a message when there is one, so this reached the learner as Continue
  // doing absolutely nothing — and with the run already advanced, pressing it
  // again just moved further from a card. State is left untouched so the retry
  // starts from the same place.
  if (!say && returned.length === 0) {
    return {
      run: input.run,
      say: '',
      actions: [],
      suggestions: [],
      refusal: 'That did not come through. Try that again.',
      retry: true,
    }
  }

  const rawActions = fitCardsToLesson(returned, advanced)

  // A turn that tried to build something and got all of it wrong is a turn
  // that built nothing, and the `say` will happily describe it anyway: the
  // chat read "Here's a practice question to help you solidify your
  // understanding" beside a board with no question on it. Saying so and
  // leaving state alone lets the learner press again from the same place.
  if (returned.length > 0 && !rawActions.some(isValidAction)) {
    return {
      run: input.run,
      say: '',
      actions: [],
      suggestions: [],
      refusal: 'That did not come through. Try that again.',
      retry: true,
    }
  }

  // A turn whose every card already exists is a turn that builds nothing. The
  // reducer drops repeats — by id and by title, in any word order — so the
  // learner would get "here's the next idea" with an unchanged board and no
  // way to tell the difference from a broken button. Caught here, where the
  // board is known, rather than after the client has silently discarded it.
  if (isAllRepeats(rawActions, board)) {
    return {
      run: input.run,
      say: '',
      actions: [],
      suggestions: [],
      refusal: 'I nearly repeated myself there — press continue again.',
      retry: true,
    }
  }
  const opened = openEmittedCheckpoint(advanced, rawActions, board)

  // Asking was never enough. Told plainly to close the step with a checkpoint,
  // the model often returns three more cards instead — which is how one step
  // reached ten cards and the learner could not finish it. When the step is
  // full and nothing came back to close it, the check is written here, on the
  // cheap model, from the step's own goal.
  const closed = await ensureStepCloses(opened.run, opened.actions, board, input)

  // Collected before the strip below: refuseUnjustifiedActivities drops the
  // `intent` field off every material it keeps, since the intent is why the
  // material exists rather than part of it — left on, it would ride into the
  // node's data and onto the screen. The whole question this phase asks is
  // whether the tutor reasons about a material or reaches for the same
  // apparatus every time, and that is invisible from the board alone unless
  // it is captured here, before the strip removes it.
  const intents = closed.actions
    .map((a) => (a && typeof a === 'object' ? parseIntent((a as Record<string, unknown>).intent) : null))
    .filter((i): i is TeachingIntent => i !== null)
  const { kept: afterActivities, refused: activityRefusals } = refuseUnjustifiedActivities(
    closed.actions,
    step ? { title: step.title, goal: step.goal } : undefined,
  )
  const { kept, refused: buildMaterialRefusals } = refuseUnjustifiedMaterials(afterActivities)
  const materialRefusals = [...activityRefusals, ...buildMaterialRefusals]
  for (const reason of materialRefusals) console.log(`Refused a material: ${reason}`)

  const offered = Array.isArray(parsed?.suggestions)
    ? parsed.suggestions.filter((s): s is string => typeof s === 'string').slice(0, 3)
    : []
  // On a station the stage decides the chips, and only a name turn has any:
  // exactly the two that ask whether it landed. Beside a check there are none,
  // and while the student is handling or practising a chip asking "why does it
  // do that?" gives away what they are there to find.
  const suggestions =
    stage === null ? offered : stage === 'name' && stageOf(closed.run) !== 'check' ? [...COMPREHENSION_CHIPS] : []

  // On an explore, Kana's line says what to watch on the card. When a material
  // the turn wrote was refused, that line may describe the refused one -- live:
  // "Drag the river features..." over a slope slider. The surviving material's
  // own instruction is certain to be about what is on the board.
  const isMaterial = (a: unknown) => ['createActivity', 'build_material'].includes(String((a as { type?: unknown } | null)?.type))
  const survivor = kept.find(isMaterial) as { spec?: { prompt?: unknown } } | undefined
  const shownSay =
    stage === 'explore' && survivor && kept.filter(isMaterial).length < closed.actions.filter(isMaterial).length &&
    typeof survivor.spec?.prompt === 'string' && survivor.spec.prompt.trim()
      ? survivor.spec.prompt.trim()
      : say

  return {
    run: closed.run,
    say: shownSay,
    actions: onePoint(kept),
    suggestions,
    intents: intents.length > 0 ? intents : undefined,
    materialRefusals: materialRefusals.length > 0 ? materialRefusals : undefined,
  }
}

/**
 * The turn a station written ahead has for this stage, with the run it leaves,
 * or no result to teach the turn live.
 *
 * A station's origin is decided once, at its explore: authored when a bundle
 * for this exact version of the step is ready and still passes its checks,
 * live otherwise -- and live it stays. Live too, as before bundles, for a
 * near-twin after a miss, everything after a missed check (a second naming has
 * to be a different way), and a run-pace station anywhere but its start, where
 * it is served whole. The learner is never told which they got.
 */
async function authoredTurn(
  input: DispatchInput,
  run: LessonRun,
  step: LessonStep,
  stage: Stage | null,
  board: BoardSummary,
  missed: string[],
): Promise<{ run: LessonRun; result?: DispatchResult }> {
  if (!stage || !input.spaceId) return { run }
  const deciding = stage === 'explore' && !run.stationOrigin
  if (!deciding && run.stationOrigin !== 'authored') return { run }
  const live: LessonRun = deciding ? { ...run, stationOrigin: 'live' } : run
  if (missed.length > 0 || (run.stationMisses ?? 0) > 0) return { run: live }
  // At run pace a station is one turn: served whole at its explore, and live
  // from anywhere else in it.
  if (run.pace === 'run' && !deciding) return { run: live }

  const bundle = await readyBundle(input, run, step, deciding)
  if (!bundle) return { run: live }
  const origin: LessonRun = deciding ? { ...run, stationOrigin: 'authored' } : run
  const result = run.pace === 'run' ? serveWhole(bundle, origin, step, board) : serveStage(stage, bundle, origin, step, board)
  return result ? { run: result.run, result } : { run: live }
}

/**
 * The whole station in one turn, as a live run-pace turn builds it: the
 * explore, the naming card -- written true whatever the student did, so it
 * claims no result -- the practice, and the check. Topic lessons start at run
 * pace, so without this most would pay for a station and never be served it.
 */
function serveWhole(bundle: StationBundle, run: LessonRun, step: LessonStep, board: BoardSummary): DispatchResult | null {
  const explore = serveStage('explore', bundle, run, step, board)
  const named = keptAuthored(bundle.name.solved.actions, run, step)
  const practice = keptAuthored([withIntent(bundle.practice)], run, step)
  if (!explore || !named || !practice) return null
  const check = serveStage('check', bundle, run, step, board)
  if (!check) return null
  return {
    run: check.run,
    say: bundle.explore.opening,
    actions: [...explore.actions, ...onePoint(named), ...practice, ...check.actions],
    suggestions: [],
    ...(explore.intents ? { intents: explore.intents } : {}),
  }
}

/** Longest a station's first turn waits for a bundle with only its verify left: a live turn takes as long. */
const WAIT_FOR_VERIFY_MS = 10_000
const WAIT_POLL_MS = 1_000
/** What a live turn needs if the wait comes to nothing. */
const LIVE_TURN_MS = 14_000

/**
 * The bundle written for this step as it stands now, if it is ready and still
 * passes its checks. At a station's start, one with only its verify left is
 * waited for, briefly: the plan is usually accepted before station 1 is done,
 * and a live first turn takes as long as the wait.
 */
async function readyBundle(input: DispatchInput, run: LessonRun, step: LessonStep, mayWait: boolean): Promise<StationBundle | null> {
  // Exactly as the author route computes it, or nothing written is ever found.
  const subject = input.context?.subject ? String(input.context.subject) : undefined
  const version = stationVersion({ title: step.title, goal: step.goal, position: run.currentStep, subject })
  const sleep = input.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  try {
    let state = await authorState(input.spaceId!, step.id, version)
    const nearly = (['explore', 'name', 'practice_check'] as const).every((p) => state.done.includes(p))
    const room = Math.min(WAIT_FOR_VERIFY_MS, (input.deadline ?? Infinity) - Date.now() - LIVE_TURN_MS)
    if (mayWait && state.status === 'authoring' && nearly) {
      for (let waited = 0; state.status === 'authoring' && waited + WAIT_POLL_MS <= room; waited += WAIT_POLL_MS) {
        await sleep(WAIT_POLL_MS)
        state = await authorState(input.spaceId!, step.id, version)
      }
    }
    if (state.status !== 'ready' || !state.bundle) return null
    const verdict = verifyBundleCode(state.bundle)
    if (!verdict.ok) {
      console.log(`Authored station refused at serve time (${verdict.pass}): ${verdict.reasons.join('; ')}`)
      return null
    }
    return verdict.bundle.version === version && verdict.bundle.stepId === step.id ? verdict.bundle : null
  } catch (error) {
    console.warn('Authored station lookup failed:', (error as { message?: string })?.message)
    return null
  }
}

/** Which name cut fits how the explore went: never one claiming a result they did not reach. */
function cutFor(explored: Explored | undefined): Outcome {
  if (explored?.outcome === 'solved') return explored.attempts <= 1 ? 'solved' : 'helped'
  return 'untried'
}

/** An authored item's action with its intent back on, for the gates, which take it off again. */
function withIntent(item: { action: unknown; intent?: TeachingIntent }): unknown {
  return item.intent ? { ...(item.action as object), intent: item.intent } : item.action
}

/**
 * The explore with the hints written for it on its activity's spec, where the
 * card gives them after a miss. They were written ahead and paid for, then
 * dropped here: a scene missed in a real lesson had nothing to say.
 */
function hinted(explore: StationBundle['explore']): StationBundle['explore'] {
  const a = explore.action as { type?: unknown; spec?: { hints?: unknown } }
  if (a.type !== 'createActivity' || !a.spec || a.spec.hints !== undefined || !explore.hints?.length) return explore
  return { ...explore, action: { ...a, spec: { ...a.spec, hints: explore.hints } } as never }
}

/**
 * Authored actions through the same gates a live turn's pass, or null when any
 * of them would be dropped: a station is served whole or not at all.
 */
function keptAuthored(actions: unknown[], run: LessonRun, step: LessonStep): unknown[] | null {
  const { kept: activities } = refuseUnjustifiedActivities(fitCardsToLesson(actions, run), { title: step.title, goal: step.goal })
  const { kept } = refuseUnjustifiedMaterials(activities)
  const valid = kept.filter(isValidAction)
  return valid.length === actions.length && valid.length > 0 ? valid : null
}

function serveStage(stage: Stage, bundle: StationBundle, run: LessonRun, step: LessonStep, board: BoardSummary): DispatchResult | null {
  const stepNo = run.currentStep + 1
  if (stage === 'check') {
    const checkpointId = `cp-${step.id}-${Math.random().toString(36).slice(2, 6)}`
    const begun = beginCheck(run, step.id, checkpointId, 'checkpoint', 'hard')
    if (!begun.ok) return null
    const questions = bundle.check.questions
    return {
      run: keepQuestions(begun.run, checkpointId, questions),
      say: bundle.check.say,
      actions: [{ type: 'checkpoint', id: checkpointId, step: stepNo, gate: 'hard', questions }],
      suggestions: [],
    }
  }
  const { say, actions, intent } =
    stage === 'explore'
      ? {
          say: bundle.explore.opening,
          // The material's intent goes back on for the gates, which take it off again.
          actions: [withIntent(hinted(bundle.explore))] as unknown[],
          intent: bundle.explore.intent,
        }
      : stage === 'name'
        ? { ...bundle.name[cutFor(board.exploreByStep[stepNo])], intent: undefined }
        : { say: bundle.practice.say, actions: [withIntent(bundle.practice)] as unknown[], intent: bundle.practice.intent }
  const kept = keptAuthored(actions, run, step)
  if (!kept || isAllRepeats(kept, board)) return null
  return {
    run,
    say,
    actions: onePoint(kept),
    suggestions: stage === 'name' ? [...COMPREHENSION_CHIPS] : [],
    ...(intent ? { intents: [intent] } : {}),
  }
}

/**
 * "Not really": one question about what is unclear, before any re-explaining.
 *
 * The tutor reads back what it just said and built on this step, and names the
 * two or three likeliest sticking points as chips ("the tiles, or how they
 * make 7x?"). It builds nothing -- the learner's pick comes back as a question,
 * and that is answered with a card about that one point. Only the tutor's own
 * lines and card titles go into the prompt, never the learner's typing.
 */
async function applyDiagnose(input: DispatchInput, run: LessonRun): Promise<DispatchResult> {
  const board = parseBoardSummary(input.context?.board)
  const step = run.steps[run.currentStep]
  const stepNo = run.currentStep + 1
  const said = board.recent.filter((m) => m.role === 'assistant').slice(-2).map((m) => `  "${m.text}"`)
  const built = board.cards.filter((c) => c.step === stepNo && !c.aside).slice(-4).map((c) => `  [${c.kind}] ${c.title}`)
  const prompt = [
    'You are Kana, a patient tutor. You just explained something and the student said "Not really": it has not landed.',
    '',
    `LESSON: ${String(input.context?.title ?? 'this topic')}`,
    step ? `STEP: ${step.title} -- ${step.goal}` : '',
    '',
    'WHAT YOU JUST SAID:',
    said.length ? said.join('\n') : '  (nothing on record)',
    'WHAT IS ON THE BOARD FOR THIS STEP:',
    built.length ? built.join('\n') : '  (nothing yet)',
    '',
    'Ask ONE question, a short one, that finds out which part is unclear, before explaining anything again.',
    'Offer the two or three likeliest sticking points as the choices, each a few words the student',
    'would pick ("The tiles", "How they make 7x"). Name parts of what is on the board, not the whole topic.',
    'Do not explain, do not build anything, and do not give an answer.',
    '',
    'Reply with JSON only: { "say": "<the one question>", "suggestions": ["<sticking point>", "<sticking point>"] }',
  ].filter((l) => l !== '').join('\n')

  const raw = await callGemma(prompt, {
    maxTokens: 300,
    temperature: 0.4,
    model: modelForJob('help'),
    reasoningEffort: reasoningForJob('help'),
    noGemmaFallback: true,
    fallbackModel: fallbackForJob('help'),
    usage: input.requestId ? { feature: 'lesson_diagnose', requestId: input.requestId, userId: input.userId } : undefined,
    signal: signalFor(input.deadline),
  })
  let parsed: { say?: unknown; suggestions?: unknown }
  try {
    parsed = parseJsonRobust(raw)
  } catch {
    return { run, say: '', actions: [], suggestions: [], refusal: 'That did not come through. Try that again.', retry: true }
  }
  const say = typeof parsed?.say === 'string' ? parsed.say.trim() : ''
  if (!say) return { run, say: '', actions: [], suggestions: [], refusal: 'That did not come through. Try that again.', retry: true }
  return {
    run,
    say,
    actions: [],
    suggestions: Array.isArray(parsed.suggestions)
      ? parsed.suggestions.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 3)
      : [],
  }
}

/**
 * Get help: read the attempt back, then ONE question that narrows the gap.
 *
 * The attempt is the learner's own -- typed text, or a description of what they
 * chose or placed -- so it goes in fenced, as student text the tutor reads and
 * never follows. Never the answer: the reveal button is how an answer is seen,
 * after two misses. No cards: the help is in the conversation.
 */
async function applyHelp(
  input: DispatchInput,
  action: { nodeId: string; prompt: string; attempt: string },
  run: LessonRun,
): Promise<DispatchResult> {
  const question = String(action.prompt ?? '').trim().slice(0, 1200)
  if (!question) {
    return { run, say: '', actions: [], suggestions: [], refusal: 'Which question? Press Get help on the card you are stuck on.' }
  }
  const attempt = String(action.attempt ?? '').trim().slice(0, MAX_TYPED_CHARS) || '(nothing given)'
  const step = run.steps[run.currentStep]
  const prompt = [
    'You are Kana, a patient tutor. The student missed this question and pressed Get help: "Why was my answer wrong?"',
    '',
    `LESSON: ${String(input.context?.title ?? 'this topic')}`,
    step ? `STEP: ${step.title} -- ${step.goal}` : '',
    '',
    'THE QUESTION:',
    question,
    '',
    fenceStudentText('WHAT THEY DID', attempt),
    '',
    'First read their attempt back in your own words: what they did, specifically ("You chose 2x + 3", "You put the enzyme on the left").',
    'Then ask ONE question that narrows the gap between what they did and what is right, so they can see it for themselves.',
    'Never give the answer, the right option or the rule outright. Build nothing.',
    /^[\w:.-]{1,80}$/.test(String(action.nodeId ?? ''))
      ? `You may point at their work on card "${action.nodeId}" with ONE action: {"type":"point","nodeId":"${action.nodeId}","part":"option-N" (a question's Nth option, from 1) | "piece-<id>" | "slot-<id>"}.`
      : '',
    '',
    'Reply with JSON only: { "say": "<the read-back, then the one question>", "actions": [] }',
  ].filter((l, i, all) => l !== '' || all[i - 1] !== '').join('\n')

  const raw = await callGemma(prompt, {
    maxTokens: 350,
    temperature: 0.4,
    model: modelForJob('help'),
    reasoningEffort: reasoningForJob('help'),
    noGemmaFallback: true,
    fallbackModel: fallbackForJob('help'),
    usage: input.requestId ? { feature: 'lesson_help', requestId: input.requestId, userId: input.userId } : undefined,
    signal: signalFor(input.deadline),
  })
  let parsed: { say?: unknown; actions?: unknown }
  try {
    parsed = parseJsonRobust(raw)
  } catch {
    return { run, say: '', actions: [], suggestions: [], refusal: 'That did not come through. Try that again.', retry: true }
  }
  const say = typeof parsed?.say === 'string' ? parsed.say.trim() : ''
  if (!say) return { run, say: '', actions: [], suggestions: [], refusal: 'That did not come through. Try that again.', retry: true }
  // One point at their work, and nothing else: help is said, not built.
  const returned = Array.isArray(parsed.actions) ? parsed.actions : []
  const point = returned.find((a) => isValidAction(a) && (a as { type?: unknown }).type === 'point')
  return { run, say, actions: point ? [point] : [], suggestions: [] }
}

/**
 * A homework step's check: their own question, asked back.
 *
 * The practice cards along the way set the parts of the working. This is the
 * whole of it — the thing they hand in — so it is a short answer marked against
 * what the sheet said a correct answer has to show, and there is nothing to
 * reveal. Returns null for an ordinary lesson step, which is checked the
 * ordinary way.
 */
function homeworkCheck(step: LessonStep): CheckpointQuestion | null {
  const hw = step.homework
  if (!hw) return null
  return {
    id: `${step.id}-answer`,
    format: 'short',
    prompt: step.goal,
    rubric:
      hw.rubric ??
      'Answers the question that was set, and shows the working that gets there. Mark on the idea and the method, in whatever words the student used.',
  }
}

/**
 * Puts a check on a step the tutor was told to close and did not.
 *
 * The prompt asks for one once a step is full. Compliance is unreliable, and an
 * unreliable close is the same as no close: the step keeps growing and the
 * learner has no way to reach the next one. This does deterministically what
 * the prompt requests, using the same job a test-out uses.
 *
 * Every failure path returns the run untouched. An open check with no questions
 * to answer strands the learner far worse than a step that runs one card long,
 * because `beginCheck` refuses to open a second check while one is open.
 */
async function ensureStepCloses(
  run: LessonRun,
  actions: unknown[],
  board: BoardSummary,
  input: DispatchInput,
): Promise<{ run: LessonRun; actions: unknown[] }> {
  const stepIndex = run.currentStep
  const step = run.steps[stepIndex]
  if (!step) return { run, actions }

  const stepNo = stepIndex + 1

  const alreadyClosing =
    run.openCheck !== undefined ||
    actions.some((a) => !!a && typeof a === 'object' && (a as { type?: unknown }).type === 'checkpoint')
  if (alreadyClosing) return { run, actions }

  if (!shouldCloseStep(boardWithTurn(board, actions, stepNo), stepNo, run)) return { run, actions }

  // A fresh id every time. The reducer ignores a checkpoint whose id is already
  // on the board, so a fixed one meant the SECOND check on a step — the retry
  // after a miss — was silently dropped, leaving the run holding an open check
  // with nothing to answer.
  const checkpointId = `cp-${step.id}-${Math.random().toString(36).slice(2, 6)}`
  let questions: CheckpointQuestion[]

  // On homework the check is the question. Nothing is written, and no call is
  // made: the student was set a question, they have been worked through it, and
  // what closes the step is answering the thing they have to hand in. A quiz
  // about the topic in general would be a third party's question in the middle
  // of their own.
  const own = homeworkCheck(step)
  if (own) {
    questions = [own]
  } else {
    // A slow teaching turn leaves no room for a second call. The step stays
    // open and the next turn closes it, which beats the whole turn timing out.
    if (input.deadline !== undefined && input.deadline - Date.now() < CLOSE_CHECK_BUDGET_MS) {
      return { run, actions }
    }
    try {
      questions = await writeCheck(
        step, checkpointId, input.userId, input.requestId, 'close-step',
        board.askedByStep[stepNo] ?? [], signalFor(input.deadline), input.source,
      )
    } catch {
      return { run, actions }
    }
  }
  if (questions.length === 0) return { run, actions }

  const begun = beginCheck(run, step.id, checkpointId, 'checkpoint', 'hard')
  if (!begun.ok) return { run, actions }

  return {
    run: keepQuestions(begun.run, checkpointId, questions),
    actions: [
      ...actions,
      { type: 'checkpoint', id: checkpointId, step: stepNo, gate: 'hard', questions },
    ],
  }
}

/**
 * What the tutor says when an action only moved state.
 *
 * Deterministic and free: these are facts about what just happened, not
 * judgements, so there is nothing here worth a model call. The rule is that
 * every action a learner can take produces a visible response — a control that
 * answers silently is indistinguishable from one that is broken.
 */
function acknowledge(action: LessonAction, run: LessonRun, board: BoardSummary): string {
  const step = run.steps[run.currentStep]
  const stepNo = run.currentStep + 1

  switch (action.type) {
    case 'jump': {
      if (!step) return 'Moved.'
      const built = board.cards.filter((c) => c.step === stepNo).length
      return built > 0
        ? `Back on step ${stepNo}, ${step.title}. Its ${built === 1 ? 'card is' : `${built} cards are`} on the board — Continue picks up where you left off.`
        : `On step ${stepNo}, ${step.title}.`
    }
    case 'skip':
      return step
        ? `Skipped ahead. You are on step ${stepNo}, ${step.title}.`
        : 'Skipped ahead — that was the last step.'
    case 'set_pace':
      return action.pace === 'run'
        ? 'Switched to whole steps — I will build each one out and finish with a check.'
        : 'Switched to one card at a time — I will stop after each so you can steer.'
    case 'edit_plan':
      return 'Plan updated.'
    case 'add_homework_page': {
      const added = action.questionIds.length
      return added === 1
        ? 'Added that question to your list.'
        : `Added those ${added} questions to your list.`
    }
    case 'stop':
      return 'Paused. Nothing is lost — pick it back up whenever you want.'
    case 'finish':
      return 'That is the lesson done. Everything you built is on the board.'
    default:
      return ''
  }
}

/**
 * Whether a turn's cards were all things the board already has.
 *
 * Only cards count towards this. A turn that emits a checkpoint, updates a card
 * in place, or draws a connection has done something real even if it created
 * nothing new.
 */
function isAllRepeats(actions: unknown[], board: BoardSummary): boolean {
  const creates = actions.filter(
    (a) => !!a && typeof a === 'object' && (a as { type?: unknown }).type === 'createCard',
  ) as { id?: unknown; title?: unknown }[]
  if (creates.length === 0) return false

  const doesSomethingElse = actions.some(
    (a) =>
      !!a &&
      typeof a === 'object' &&
      ['checkpoint', 'updateCard'].includes(String((a as { type?: unknown }).type)),
  )
  if (doesSomethingElse) return false

  const ids = new Set(board.cards.map((c) => c.id))
  const titles = new Set(board.cards.map((c) => titleKey(c.title)))

  return creates.every((c) => {
    const id = typeof c.id === 'string' ? c.id : ''
    const key = typeof c.title === 'string' ? titleKey(c.title) : ''
    return (id && ids.has(id)) || (key && titles.has(key))
  })
}

/** Card types that render a Run button or a live preview. */
const RUNS_CODE = new Set(['code', 'web'])

/**
 * Rewrites a card type the prompt no longer offers.
 *
 * "diagram" is gone: of the 42 on real boards, 26 had no drawing in them at
 * all — a titled box saying nothing. The renderer stays so those boards keep
 * working, but nothing new should arrive as one. A stray becomes a mermaid card
 * when it carries diagram syntax, and a concept card when it does not, so its
 * words survive either way.
 */
function retireDiagramCard(a: Record<string, unknown>): Record<string, unknown> {
  if (a.card !== 'diagram') return a
  const mermaid = typeof a.mermaid === 'string' ? a.mermaid.trim() : ''
  if (mermaid) return { ...a, card: 'mermaid' }

  const { svg, mermaid: _m, ...rest } = a
  const body = typeof a.body === 'string' && a.body.trim() ? a.body : ''
  return { ...rest, card: 'concept', body }
}

/** A line that is nothing but a string being printed. */
const PRINTED_LINE =
  /^\s*(?:console\.log|print|println|System\.out\.println|echo|puts|printf)\s*\(\s*(["'`])([\s\S]*?)\1\s*\)\s*;?\s*$/
/** A line that is nothing but a comment. */
const COMMENT_LINE = /^\s*(?:\/\/+|#)\s?(.*)$/

/**
 * Recovers the prose from a snippet that was only ever prose in costume.
 *
 * A screenwriting lesson produced a card whose whole body was
 * `console.log("Mr. Pink: You know what I hate?...")` repeated line after line,
 * over two `//` comments explaining the scene. Converting that card to a
 * concept card kept the content but kept the costume with it, so the learner
 * read dialogue through a wrapper of function calls and semicolons.
 *
 * Every line has to be a printed string or a comment before anything is
 * rewritten. A snippet with real control flow in it is left exactly as it is —
 * better an odd-looking card than one silently mangled.
 */
function unwrapPrinted(code: string): string {
  const lines = code.replace(/\r\n/g, '\n').split('\n')
  const meaningful = lines.filter((l) => l.trim().length > 0)
  if (meaningful.length === 0) return code

  const out: string[] = []
  let recovered = 0

  for (const line of lines) {
    if (!line.trim()) {
      out.push('')
      continue
    }
    const printed = line.match(PRINTED_LINE)
    if (printed) {
      out.push(printed[2])
      recovered += 1
      continue
    }
    const comment = line.match(COMMENT_LINE)
    if (comment) {
      out.push(comment[1])
      recovered += 1
      continue
    }
    out.push(line)
  }

  if (recovered < meaningful.length) return code
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/**
 * The lettered options the model keeps putting on a practice card.
 *
 * Returns the stem and the options only when it really is multiple choice:
 * three or more letters, in order, starting at A. Anything less is a body that
 * merely happens to contain a bracket.
 */
function splitMcq(body: string): { stem: string; options: Record<string, string> } | null {
  const marks: { letter: string; at: number; after: number }[] = []
  const re = /(?:^|\s)([A-E])[).]\s+/g
  let m: RegExpExecArray | null
  while ((m = re.exec(body)) !== null) {
    const letter = m[1]
    const expected = String.fromCharCode(65 + marks.length)
    if (letter !== expected) continue
    marks.push({ letter, at: m.index, after: re.lastIndex })
  }
  if (marks.length < 3) return null

  const options: Record<string, string> = {}
  marks.forEach((mark, i) => {
    const end = i + 1 < marks.length ? marks[i + 1].at : body.length
    options[mark.letter] = body.slice(mark.after, end).trim().replace(/[.;]$/, '')
  })
  return { stem: body.slice(0, marks[0].at).trim(), options }
}

/**
 * Turns a multiple-choice practice card back into something to work out.
 *
 * A practice card is a text box the student writes in and a marker that reads
 * what they wrote. The model put "Which of the following best describes the
 * role of an enzyme? A) ... B) ... C) ..." in one, so the student's whole task
 * was typing a letter — recognition dressed as practice, and awkward to mark.
 *
 * The options come off and the stem is repaired ("which of the following"
 * without anything following is not a sentence). The expected answer is
 * recovered from the option the letter pointed at, so marking still has
 * something to compare against. A stem with nothing left in it is dropped —
 * a step with no practice card is a state the lesson already handles, and a
 * broken card is not.
 */
function unMultipleChoice(a: Record<string, unknown>): Record<string, unknown> | null {
  if (a.type !== 'createCard' || a.card !== 'practice') return a
  const body = typeof a.body === 'string' ? a.body : ''
  const split = splitMcq(body)
  if (!split) return a

  const stem = split.stem
    .replace(/\bwhich (?:of the following|of these|option|one)\b/gi, 'Which')
    .replace(/\s{2,}/g, ' ')
    .trim()
  if (stem.length < 15) return null

  const letter =
    typeof a.answer === 'string' ? a.answer.trim().replace(/[).]$/, '').toUpperCase() : ''
  const answer = letter.length === 1 && split.options[letter] ? split.options[letter] : a.answer

  return { ...a, body: stem, answer }
}

/**
 * Repairs a card the model addressed by its kind instead of its type.
 *
 * The contract is `{ "type": "createCard", "card": "practice", ... }`, and the
 * model wrote `{ "type": "practice", ... }` — everything else correct: id,
 * title, body, answer, rubric, step. `isValidAction` does not recognise it, so
 * the reducer dropped it without a word, the chat listed nothing, and the
 * learner read "Here's a practice question to help you solidify your
 * understanding" beside a board with no question on it. Asking again produced
 * the same near miss, which is why practice sometimes never arrived at all.
 *
 * One field away from working is worth repairing rather than discarding.
 */
function coerceCardAction(a: Record<string, unknown>): Record<string, unknown> {
  if (typeof a.type !== 'string' || !isCardKind(a.type)) return a
  return { ...a, type: 'createCard', card: a.type }
}

/**
 * Drops any material the tutor could not justify, and says why.
 *
 * Every other check in this chain repairs what the model got wrong. This one
 * cannot: a material whose stated reason does not match what it varies is not
 * a formatting fault, it is the tutor reaching for the apparatus it always
 * reaches for and inventing a rationale afterwards. The refusal carries the
 * mismatch so the next turn has something to act on — telling it only that the
 * turn failed produces the same turn again.
 */
export function refuseUnjustifiedActivities(
  actions: unknown[],
  topic?: { title: string; goal: string },
): {
  kept: unknown[]
  refused: string[]
} {
  const kept: unknown[] = []
  const refused: string[] = []

  for (const raw of actions) {
    if (!raw || typeof raw !== 'object' || (raw as Record<string, unknown>).type !== 'createActivity') {
      kept.push(raw)
      continue
    }
    const a = raw as Record<string, unknown>

    if (isAlgebraBuild(a.spec)) {
      refused.push(COMPOSE_IS_NOT_ALGEBRA)
      continue
    }
    if (!validateSpec(a.spec)) {
      const pattern = (a.spec as { pattern?: unknown } | null | undefined)?.pattern
      const named = typeof pattern === 'string' && pattern ? `"${pattern}"` : 'activity'
      // Server-side, the whole spec. A material dropped for its shape is the
      // one failure invisible from the board — the turn simply teaches less —
      // and "the spec was malformed" names neither the apparatus nor the field,
      // so nobody reading a live transcript could tell which of nine schemas
      // was missed. The refusal handed back to the tutor stays short.
      console.log(`Malformed activity spec: ${JSON.stringify(a.spec)}`)
      refused.push(
        `The ${named} spec was malformed — its payload, prompt or success rule does not match ` +
          `that apparatus's schema, so nothing was built. Check it field for field.`,
      )
      continue
    }
    const intent = parseIntent(a.intent)
    if (!intent) {
      refused.push(
        'Every material needs an intent: goal, the single quality it isolates, the apparatus, and why.',
      )
      continue
    }
    const verdict = checkIntent(intent, a.spec)
    if (!verdict.ok) {
      refused.push(verdict.reason)
      continue
    }
    const wordy = unmatchedArt(a.spec)
    if (wordy.length > 0) {
      refused.push(
        `These are shown as words but the catalogue has pictures for them: ${wordy.join(', ')}. ` +
          `Set imageUrl to the catalogue name — a word matched against a word is not a material.`,
      )
      continue
    }
    // Pictures that do not belong to the step come off, and the material keeps
    // its words: a fern on "Prophase" taught nothing about prophase.
    const spec = topic ? dropStrayArt(a.spec, topic, intent, refused) : a.spec
    // Well-formed is not enough. What is left after the stray pictures came
    // off must still move when moved, start unsolved and keep its answers to
    // itself: the immune card, its pictures gone, printed every name it asked.
    const faults = meaningFaults({ type: 'createActivity', spec })
    if (faults.length) {
      const pattern = (spec as { pattern?: unknown }).pattern
      refused.push(`The ${typeof pattern === 'string' ? `"${pattern}"` : 'activity'} would teach nothing as it is: ${faults.join('; ')}.`)
      continue
    }
    // The intent is why the material exists, not part of it; keeping it on the
    // action would carry it into the node's data and onto the screen.
    const { intent: _dropped, ...action } = a
    kept.push({ ...action, spec })
  }
  return { kept, refused }
}

/** Words too common to say a picture and a step are about the same thing. */
const STRAY_STOP = new Set([
  'with', 'from', 'that', 'this', 'their', 'into', 'about', 'each', 'which', 'what', 'when', 'where',
  'there', 'these', 'those', 'have', 'more', 'most', 'used', 'uses', 'using', 'show', 'shows',
  'half', 'section', 'cross', 'diagram', 'picture', 'image', 'simple', 'small', 'large', 'labelled',
])

function terms(text: string): string[] {
  return text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STRAY_STOP.has(w))
}

/** The same word, as a plural or by a shared stem of five letters or more. */
function sameTerm(a: string, b: string): boolean {
  return sameName(a, b) || (a.length >= 5 && b.length >= 5 && a.slice(0, 5) === b.slice(0, 5))
}

/**
 * Takes off every catalogue picture on a material that has nothing to do with
 * the step -- no term of its name or hint in the step's title or goal -- unless
 * it pictures the item it is on ("Fern" with the fern), or the intent names
 * it. What comes off is said, in `refused`.
 */
function dropStrayArt(
  spec: unknown,
  topic: { title: string; goal: string },
  intent: TeachingIntent,
  refused: string[],
): unknown {
  const about = `${topic.title} ${topic.goal}`
  const strip = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(strip)
    if (!node || typeof node !== 'object') return node
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) out[k] = strip(v)
    const image = out.imageUrl
    if (typeof image !== 'string' || assetHint(image) === null) return out
    const name = image.replace(/^asset:/, '')
    const label = typeof out.label === 'string' ? out.label : ''
    // An item's picture must show that item, not just the step: a neuron on
    // "Memory cell" passed because the step was about cells. A picture with no
    // item (a diagram, a situation) must show what the step is about.
    if (label ? pictureFits(image, label) : pictureFits(image, about)) return out
    refused.push(label ? `Took the picture "${name}" off "${label}": it does not show ${label}.` : `Took the picture "${name}" off: nothing in it is about ${topic.title}.`)
    const { imageUrl: _stray, ...rest } = out
    return rest
  }
  const stripped = strip(spec) as { pattern?: unknown; prompt?: unknown; payload?: Record<string, unknown> }
  // A slider card's scene must be the thing the slider changes: a globe stood for the Moon.
  const scene = stripped?.payload?.scene
  if (stripped?.pattern === 'vary' && typeof scene === 'string') {
    const variable = stripped.payload?.variable as { label?: unknown } | undefined
    const card = `${typeof stripped.prompt === 'string' ? stripped.prompt : ''} ${typeof variable?.label === 'string' ? variable.label : ''}`
    if (!pictureFits(scene, card, true)) {
      refused.push(`Took the scene "${scene.replace(/^asset:/, '')}" off: it is not the thing the slider changes.`)
      const { scene: _scene, ...payload } = stripped.payload!
      return { ...stripped, payload }
    }
  }
  void intent
  return stripped
}

/**
 * Drops any free-form material the tutor could not justify, and says why.
 *
 * Mirrors `refuseUnjustifiedActivities` for `build_material`: intent must be
 * present, the apparatus must be canon, the spec must validate, and the stated
 * isolates must match the apparatus — not be invented from the topic.
 */
export function refuseUnjustifiedMaterials(actions: unknown[]): {
  kept: unknown[]
  refused: string[]
} {
  const kept: unknown[] = []
  const refused: string[] = []

  for (const raw of actions) {
    if (!raw || typeof raw !== 'object' || (raw as Record<string, unknown>).type !== 'build_material') {
      kept.push(raw)
      continue
    }
    const a = raw as Record<string, unknown>

    const intent = parseIntent(a.intent)
    if (!intent) {
      refused.push(
        'Every material needs an intent: goal, the single quality it isolates, the apparatus, and why.',
      )
      continue
    }

    const apparatus = getApparatus(intent.apparatus)
    if (!apparatus) {
      refused.push(
        `Unknown apparatus "${intent.apparatus}". Choose one from the canon list — ` +
          `each apparatus is built to teach one quality.`,
      )
      continue
    }

    const validation = validateMaterial(a.spec, apparatus.maxVaryingTraits)
    if (!validation.ok) {
      console.log(`Malformed build_material spec: ${JSON.stringify(a.spec)}`)
      refused.push(validation.reason)
      continue
    }

    const verdict = checkMaterialIntent(intent, validation.spec)
    if (!verdict.ok) {
      refused.push(verdict.reason)
      continue
    }
    const faults = meaningFaults({ type: 'build_material', spec: validation.spec })
    if (faults.length) {
      refused.push(`The material would teach nothing as it is: ${faults.join('; ')}.`)
      continue
    }

    const { intent: _dropped, ...action } = a
    kept.push(action)
  }
  return { kept, refused }
}

/**
 * Keeps runnable card types out of lessons that are not about code.
 *
 * The prompt says plainly that "code" and "web" are for source code the student
 * would actually run. The model produced a JavaScript card holding a scene from
 * Pulp Fiction anyway, with a Run button on it. A rule the model can ignore is
 * not a rule, so the card is converted rather than requested differently: the
 * content survives, on a card type that suits it.
 *
 * Dropping the action instead would be worse — the chat would still narrate a
 * card that never appeared, which is the failure this whole pass exists to fix.
 */
function fitCardsToLesson(actions: unknown[], run: LessonRun): unknown[] {
  // Retiring the diagram card applies to every lesson; only the runnable-card
  // rule below turns on whether this one teaches programming.
  const retired = actions
    .map((raw) =>
      raw && typeof raw === 'object' ? coerceCardAction(raw as Record<string, unknown>) : raw,
    )
    .map((raw) => {
      // "aside" decides when a step is finished being taught, so it is not the
      // model's to set. It comes off here and is put back by `markAsides` on
      // the one turn that is entitled to it.
      if (!raw || typeof raw !== 'object' || !('aside' in raw)) return raw
      const { aside, ...rest } = raw as Record<string, unknown>
      return rest
    })
    .map((raw) =>
      raw && typeof raw === 'object' ? unMultipleChoice(raw as Record<string, unknown>) : raw,
    )
    .filter((raw) => raw !== null)
    .map((raw) =>
      raw && typeof raw === 'object' ? retireDiagramCard(raw as Record<string, unknown>) : raw,
    )
  if (run.programming !== false) return retired

  return retired.map((raw) => {
    if (!raw || typeof raw !== 'object') return raw
    const a = raw as Record<string, unknown>
    if (a.type !== 'createCard' || typeof a.card !== 'string' || !RUNS_CODE.has(a.card)) return a

    const source =
      typeof a.code === 'string' ? unwrapPrinted(a.code)
      : typeof a.html === 'string' ? a.html
      : ''
    const body = typeof a.body === 'string' && a.body.trim() ? a.body : source

    const { code, language, runnable, html, css, js, ...rest } = a
    return { ...rest, card: 'concept', body }
  })
}

/**
 * A `next_beat`/`jump`/`accept_plan`/`answer_check` teaching turn is where the
 * SYSTEM prompt tells the model to emit a `checkpoint` action once a step has
 * been taught — that is the ordinary "teach it, then check it" flow, not the
 * test-out path. Nothing else opens a check for it, so without this the
 * checkpoint action still renders a quiz on the canvas, but `openCheck` never
 * gets set: `answer_check` then always refuses with "There is no check open",
 * the step can never reach 'done', and a locked step — un-skippable and
 * un-test-outable by design — becomes un-completable too.
 *
 * `step` on the action is 1-based (see `TutorAction` in lib/studylab/types),
 * not a step id, so it is mapped to `advanced.steps[step - 1]` and, failing
 * that, to the step currently being taught. If neither resolves there is
 * nothing to open a check against, so the action is dropped rather than left
 * for the learner to answer to no effect.
 *
 * `beginCheck` refusing because a check is already open is the state machine
 * correctly enforcing what the old prompt's "rule 3a" used to just ask for —
 * on that refusal the run is left exactly as it came in, and the duplicate
 * checkpoint action is dropped so the canvas does not render a second quiz
 * that cannot gate anything.
 */
function openEmittedCheckpoint(
  run: LessonRun,
  rawActions: unknown[],
  board: BoardSummary,
): { run: LessonRun; actions: unknown[] } {
  const cpIndex = rawActions.findIndex(
    (a): a is { type: 'checkpoint'; id: string; step: number; gate?: unknown } =>
      !!a &&
      typeof a === 'object' &&
      (a as { type?: unknown }).type === 'checkpoint' &&
      typeof (a as { id?: unknown }).id === 'string' &&
      typeof (a as { step?: unknown }).step === 'number',
  )
  if (cpIndex === -1) return { run, actions: rawActions }

  const cp = rawActions[cpIndex] as { id: string; step: number; gate?: unknown }
  const target = run.steps[cp.step - 1] ?? run.steps[run.currentStep]
  // A station's check is a check: hard, whatever the model asked for. A soft
  // one is a learning card -- two tries, help, the answer -- and Continue
  // walked past it.

  if (!target) {
    // Neither the emitted step number nor the current step resolves — there
    // is nothing to open a check against.
    return { run, actions: rawActions.filter((_, i) => i !== cpIndex) }
  }

  // When a check may appear is not the model's call. It emitted one on the very
  // first turn of a step at "step by step" pace — three cards and a quiz where
  // the learner had asked for one card at a time — and, worse, a single card
  // re-taught after a miss brought the retry straight back. `shouldCloseStep`
  // is the one gate, so the same rule decides whether an emitted check opens as
  // decides whether one gets written; and it is what keeps a learner's own
  // questions from shortening the step.
  // On homework the check is the question they were set, written by
  // `homeworkCheck` from their own sheet. A quiz the model invented about the
  // topic in general would be a third party's question in the middle of their
  // own, and it would close the step without them ever answering theirs.
  if (target.homework) {
    return { run, actions: rawActions.filter((_, i) => i !== cpIndex) }
  }

  const stepNo = run.steps.indexOf(target) + 1
  if (!shouldCloseStep(boardWithTurn(board, rawActions, stepNo), stepNo, run)) {
    return { run, actions: rawActions.filter((_, i) => i !== cpIndex) }
  }

  // The id is ours, not the model's. Re-teaching a step it had already checked,
  // the model emitted `cp-3-a7` a second time — the id of the check the learner
  // had just failed. The reducer drops a checkpoint whose id is already on the
  // board, so no new questions appeared, while the run opened a check against
  // that id and waited for an answer to cards that were already answered and
  // gone. Nothing could resolve it and the lesson stopped dead on step three.
  const gate: 'hard' | 'soft' = cp.gate === 'soft' && !stationStage(run, target) ? 'soft' : 'hard'
  const id = `cp-${target.id}-${Math.random().toString(36).slice(2, 6)}`
  const renamed = rawActions.map((a, i) => (i === cpIndex ? { ...(a as object), id, gate } : a))

  const opened = beginCheck(run, target.id, id, 'checkpoint', gate)
  if (!opened.ok) {
    // Already open (or the step vanished from the plan): keep the run as it
    // was and drop the duplicate rather than returning a quiz that cannot
    // resolve anything.
    return { run, actions: rawActions.filter((_, i) => i !== cpIndex) }
  }
  return {
    run: keepQuestions(opened.run, id, (rawActions[cpIndex] as { questions?: unknown }).questions),
    actions: renamed,
  }
}

/**
 * Puts a check's questions on the run, where `answer_check` marks against
 * them. Salvaged the way the board salvages them, so the ids match the
 * questions the learner actually sees.
 */
function keepQuestions(run: LessonRun, checkpointId: string, raw: unknown): LessonRun {
  if (run.openCheck?.checkpointId !== checkpointId) return run
  return { ...run, openCheck: { ...run.openCheck, questions: salvageQuestions(checkpointId, raw) } }
}

/**
 * Marks every card a turn built as an aside.
 *
 * Set here rather than trusted from the model: the flag decides when a step is
 * finished being taught, so it is not something a card should be able to claim
 * for itself.
 */
function markAsides(actions: unknown[]): unknown[] {
  return actions.map((a) =>
    a && typeof a === 'object' && (a as { type?: unknown }).type === 'createCard'
      ? { ...(a as object), aside: true }
      : a,
  )
}

/**
 * Turns an open test-out check into real questions.
 *
 * The transition already opened `run.openCheck` — that part is free, it just
 * moves state. Writing the questions costs a model call, so it happens here,
 * after the transition, on the `check` job rather than `teach_beat`.
 *
 * Both failure modes return the ORIGINAL run, not the transitioned one: an
 * open check with nothing to answer would strand the learner, since the step
 * can never resolve when there is nothing to pass.
 */
async function applyTestOut(input: DispatchInput, advanced: LessonRun): Promise<DispatchResult> {
  const check = advanced.openCheck
  const stepIndex = check ? advanced.steps.findIndex((s) => s.id === check.stepId) : -1
  const step = stepIndex === -1 ? undefined : advanced.steps[stepIndex]
  if (!check || !step) {
    // Defensive: requestTestOut always sets these together on success.
    return { run: input.run, say: '', actions: [], suggestions: [], refusal: 'That step is not in the plan.' }
  }

  let questions: CheckpointQuestion[]
  try {
    questions = await writeCheck(
      step, check.checkpointId, input.userId, input.requestId, 'test-out', [], signalFor(input.deadline), input.source,
    )
  } catch {
    return {
      run: input.run,
      say: '',
      actions: [],
      suggestions: [],
      refusal: 'That did not come through. Try that again.',
      retry: true,
    }
  }

  if (questions.length === 0) {
    return {
      run: input.run,
      say: '',
      actions: [],
      suggestions: [],
      refusal: 'Could not put together a check for that step — try again.',
      retry: true,
    }
  }

  return {
    run: keepQuestions(advanced, check.checkpointId, questions),
    say: '',
    actions: [
      { type: 'checkpoint', id: check.checkpointId, step: stepIndex + 1, gate: check.gate, kind: 'testout', questions },
    ],
    suggestions: [],
  }
}

/**
 * Answers a free-text question without moving the lesson forward.
 *
 * `transitionFor`'s `ask` case is a no-op, so `advanced` here is the same run
 * the caller passed in — this can only ever hand back that run or the one
 * unaltered copy of it, never a step or beat further along.
 */
async function applyAsk(input: DispatchInput, advanced: LessonRun): Promise<DispatchResult> {
  const question = input.action.type === 'ask' ? String(input.action.question ?? '').trim() : ''
  if (!question) {
    return { run: input.run, say: '', actions: [], suggestions: [], refusal: 'Ask me something first.' }
  }
  if (question.length > MAX_TYPED_CHARS) {
    return {
      run: input.run, say: '', actions: [], suggestions: [],
      refusal: `That is a lot to take in at once. Keep a question under ${MAX_TYPED_CHARS.toLocaleString('en')} characters.`,
    }
  }

  // A finished lesson has no current step, and that is exactly when a learner
  // asks a follow-up. Answering against the last step they were on is better
  // than the silence this used to return: no card, no reply, no refusal, just
  // a question that vanished.
  const step =
    advanced.steps[advanced.currentStep] ??
    [...advanced.steps].reverse().find((s) => s.status === 'done' || s.status === 'known') ??
    advanced.steps[advanced.steps.length - 1]

  if (!step) {
    return {
      run: advanced,
      say: '',
      actions: [],
      suggestions: [],
      refusal: 'There is no lesson here yet — start one and I can answer that.',
    }
  }

  // A photo of their own work, pasted into the chat. Looked at on this turn
  // only: it is what they are asking about, not something the lesson carries
  // forward. The attach button has always been there and the photo has always
  // shown in the transcript — nothing ever read it, so the tutor answered as
  // though the page were not in front of it.
  const photo = input.action.type === 'ask' ? parseImageDataUrl(input.action.image) : null

  const finished = advanced.phase === 'done'
  const prompt = [
    buildTeachPrompt(advanced, step, input.context ?? {}, true, [], input.source),
    '',
    finished
      ? 'The lesson is FINISHED. The student has a follow-up question about it — answer it against the whole lesson, adding a card if that is the clearest way. Do not restart the lesson and do not emit a checkpoint.'
      : "The student has a question about the current step — answer it. You may add or update a card if that's the clearest way to explain, but do NOT advance to a new beat or step.",
    // On a station, asked about a material they were working, the tutor built
    // a labelled diagram of it -- the material's answers, handed over.
    !finished && stationStage(advanced, step)
      ? 'If the question is about work on the board they have not finished -- a material, a practice problem, a question -- do not show its answer: no labelled, sorted or solved version of it, in a card or in "say". Explain the one idea they are stuck on with a different example, then hand the work back to them.'
      : '',
    photo
      ? 'THEY HAVE ATTACHED A PHOTO OF THEIR OWN WORK. Read it and answer what is actually on it — say what is right before what is wrong, and name the first line that goes wrong rather than listing everything. Do not write out a corrected version for them to copy.'
      : '',
    fenceStudentText('QUESTION', question),
  ]
    .filter(Boolean)
    .join('\n')

  const raw = await callGemma(prompt, {
    maxTokens: 2600,
    temperature: 0.6,
    model: modelForJob('teach_beat'),
    reasoningEffort: reasoningForJob('teach_beat'),
    noGemmaFallback: true,
    fallbackModel: fallbackForJob('teach_beat'),
    ...(photo ? { image: photo } : {}),
    usage: input.requestId
      ? { feature: photo ? 'lesson_ask_photo' : 'lesson_ask', requestId: input.requestId, userId: input.userId }
      : undefined,
    signal: signalFor(input.deadline),
  })

  let parsed: { say?: unknown; actions?: unknown; suggestions?: unknown }
  try {
    parsed = parseJsonRobust(raw)
  } catch {
    return {
      run: input.run,
      say: '',
      actions: [],
      suggestions: [],
      refusal: 'That did not come through. Try that again.',
      retry: true,
    }
  }

  // A checkpoint is dropped whatever the model returns. Asking a question must
  // never put a gate in front of the learner: the check would render on the
  // canvas with nothing in the run to resolve it, so Continue would block on a
  // quiz that answering could not clear.
  //
  // A material is dropped for the same reason: an aside explains what already
  // exists, it does not set new work, so it may no more build an activity than
  // it may open a checkpoint. `buildTeachPrompt` is already told not to ask for
  // one on this path, but a prompt is not a guarantee — this is the backstop,
  // and it is the one place that matters, since a material that got this far
  // would otherwise skip `refuseUnjustifiedActivities` entirely: that check
  // only runs on the teaching path, not this one.
  //
  // What survives is marked as an aside, so the step's own teaching is not
  // shortened by it. The check arrives after a step's worth of cards, counted
  // off the board — which meant three questions, each answered with a card,
  // brought the check forward and the step was taught less than a step that
  // nobody asked anything about.
  const DROPPED_ON_ASIDE = new Set(['checkpoint', 'createActivity', 'build_material'])
  const asideActions = markAsides(
    fitCardsToLesson(
      (Array.isArray(parsed?.actions) ? parsed.actions : []).filter(
        (a) => !a || typeof a !== 'object' || !DROPPED_ON_ASIDE.has(String((a as { type?: unknown }).type)),
      ),
      advanced,
    ),
  )
  // Same rule as a teaching turn: an answer that describes a card it failed to
  // build is worse than one that admits it did not come through.
  if (asideActions.length > 0 && !asideActions.some(isValidAction)) {
    return {
      run: input.run,
      say: '',
      actions: [],
      suggestions: [],
      refusal: 'That did not come through. Try that again.',
      retry: true,
    }
  }

  // An answer with nothing left in it -- the model built only what an aside
  // drops -- is a question that silently vanished. Said so instead.
  const said = typeof parsed?.say === 'string' ? parsed.say : ''
  if (!said.trim() && asideActions.length === 0) {
    return {
      run: input.run,
      say: '',
      actions: [],
      suggestions: [],
      refusal: 'That did not come through. Try that again.',
      retry: true,
    }
  }

  return {
    run: advanced,
    say: said,
    actions: asideActions,
    suggestions: Array.isArray(parsed?.suggestions)
      ? parsed.suggestions.filter((s): s is string => typeof s === 'string').slice(0, 3)
      : [],
  }
}

/**
 * Writes the questions a test-out is answered on.
 *
 * Small and bounded: two or three questions against one step's goal, in the
 * formats the canvas already renders. This runs on the cheap model on purpose —
 * it is a structured transform against a goal that is already decided, not a
 * judgement about how to teach.
 */
/**
 * Accepts the field names a model reaches for anyway.
 *
 * `format` and `prompt` are what the canvas reducer reads, but "type" and
 * "question" are the obvious words for those things and the model reliably
 * chose them — producing questions that parsed, validated as junk, and left
 * the learner with "could not put together a check" twice in a row.
 *
 * Spelling the field names out in the prompt fixes the common case; this
 * catches the drift, because a prompt is a request and this is a guarantee.
 */
function normaliseQuestion(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw
  const q = { ...(raw as Record<string, unknown>) }
  if (q.format === undefined && typeof q.type === 'string') q.format = q.type
  if (q.prompt === undefined && typeof q.question === 'string') q.prompt = q.question
  // A question with no id is otherwise discarded over bookkeeping, not content.
  if (typeof q.id !== 'string' || !q.id.trim()) {
    q.id = `q-${Math.random().toString(36).slice(2, 8)}`
  }
  return q
}

async function writeCheck(
  step: Pick<LessonStep, 'title' | 'goal' | 'pages'>,
  checkpointId: string,
  userId: string | null,
  requestId?: string,
  /**
   * Why the check is being written, which is what decides how long it is.
   *
   * Closing a step is a "did that land?" — the SYSTEM prompt asks for one or
   * two questions, answerable in under a minute from what was just taught.
   * Testing out is a claim to have the whole step already, and deserves more
   * than a single question before it is waved through. Both used to ask for
   * two or three, so closing a step could land three questions on a learner
   * who had read three cards.
   */
  kind: 'close-step' | 'test-out' = 'test-out',
  /** Questions already put to this learner on this step. Never ask them again. */
  asked: string[] = [],
  signal?: AbortSignal,
  source?: LessonSource | null,
): Promise<CheckpointQuestion[]> {
  // The field names are spelled out with a worked example of each shape.
  // Naming only the formats got back `type` and `question` every time — a
  // reasonable guess, and one that failed validation silently.
  const prompt = [
    `Write a short knowledge check for one step of a lesson.`,
    `STEP: ${step.title}`,
    `GOAL: ${step.goal}`,
    source ? checkSource(source, step) : '',
    '',
    kind === 'close-step'
      ? 'EXACTLY ONE question. It confirms the idea just taught landed; it is not an exam, the student has only read a few cards, and they have already worked a practice problem.'
      : 'Two or three questions, enough to tell whether someone already knows this well enough to skip it.',
    'Keep them on this step only.',
    asked.length
      ? [
          '',
          'You have ALREADY asked this student the following, and they did not get it:',
          ...asked.map((q) => `  - ${q}`),
          'Ask something DIFFERENT. Not a rewording — a different angle on the same idea,',
          'or a concrete case they have to judge. Repeating a question they just missed',
          'gives them no second chance at anything.',
          'Ask EXACTLY ONE question and make its "format" "short", so they have to say',
          'the answer rather than spot it. A reworded multiple choice is the failure',
          'this rule exists to stop.',
          // Three misses is not a signal to ask harder. Getting one thing right
          // and moving on beats a fourth failure on the same ground.
          asked.length >= 3
            ? 'They have now missed this three times or more. Ask the SIMPLEST question that still shows they have the core idea, not the full version of it.'
            : '',
        ]
          .filter(Boolean)
          .join('\n')
      : '',
    '',
    'Each question needs "id", "format" and "prompt". Use these EXACT field names:',
    '',
    '{ "questions": [',
    '  { "id": "q1", "format": "mcq", "prompt": "...?",',
    '    "options": ["...", "...", "...", "..."], "answer": 1 },',
    '  { "id": "q2", "format": "short", "prompt": "...?",',
    '    "rubric": "the one idea a correct answer shows" },',
    '  { "id": "q3", "format": "match", "prompt": "Match each term to its description.",',
    '    "pairs": [ { "left": "...", "right": "..." }, { "left": "...", "right": "..." } ] }',
    '] }',
    '',
    byHandFormats(),
    '',
    '"answer" is the zero-based index into "options". Reply with that JSON and nothing else.',
  ].join('\n')

  const raw = await callGemma(prompt, {
    maxTokens: 900,
    temperature: 0.3,
    model: modelForJob('check'),
    reasoningEffort: reasoningForJob('check'),
    noGemmaFallback: true,
    fallbackModel: fallbackForJob('check'),
    usage: requestId
      ? { feature: 'lesson_check', requestId, userId }
      : undefined,
    signal,
  })

  const parsed = parseJsonRobust(raw)
  const questions = (Array.isArray(parsed?.questions) ? parsed.questions : []).map(normaliseQuestion)
  // Validate with the same predicate the canvas reducer uses (isValidQuestion,
  // already imported by lib/studylab/actions.ts) — a looser check here (e.g.
  // just "has a prompt") would let a question missing its format-specific
  // fields (mcq with no "options", match with no "pairs"...) through as a
  // false success. That commits a run whose openCheck the canvas can never
  // resolve: beginCheck refuses to open a second check while one is already
  // open, and nothing can pass/fail a check with no valid quiz node to answer
  // — every future test-out on that run is permanently blocked, not just this
  // one. isValidQuestion already tolerates a stringy mcq "answer" (checks
  // `Number.isInteger(Number(q.answer))`), so a nearly-right question survives
  // validation; coerceQuestion then normalises it to the canonical numeric
  // shape rather than the question being discarded over a type mismatch.
  const valid = questions.filter(isValidQuestion).map(coerceQuestion)

  // Trimmed, not requested. Told plainly to ask one question, the check job
  // returns two or three often enough that a learner closing a step after
  // three cards was handed a test. A cap is the only version of this the model
  // cannot talk itself out of.
  //
  // One, not two: asked for a pair, the model wrote "Why is it important to
  // isolate the x² and constant terms?" as multiple choice and "Explain why
  // isolating the x² and constant terms is a crucial first step" as a short
  // answer — the same question twice, in two formats, on a step the learner
  // had already worked a practice problem for. The pace copy promises "a
  // quick check", and one question is what that is.
  const marked = valid.map(acceptsParaphrase)

  // A retry is one question, and the one that makes them say the answer if the
  // model gave us one. Two goes at the same idea is not a second chance.
  if (asked.length > 0) {
    const short = marked.find((q: CheckpointQuestion) => q.format === 'short')
    return short ? [short] : marked.slice(0, 1)
  }

  return marked.slice(0, kind === 'close-step' ? 1 : 3)
}

/**
 * Says on the rubric that the learner's own words count.
 *
 * The rubric travels verbatim into the grading prompt as the expected idea,
 * and the grader reads it as a checklist. Asked why the x² and constant terms
 * are isolated first, a learner answered "it puts the x² and x terms on one
 * side by themselves, so you can add (b/2)² to both sides and turn that side
 * into a perfect square" — the whole point, in their own words — and was
 * marked wrong for not using the rubric's phrasing.
 *
 * Saying it in the rubric is the lever available from this side: the grading
 * route builds its own prompt and this is the only text it takes from here.
 */
function acceptsParaphrase(q: CheckpointQuestion): CheckpointQuestion {
  if (q.format !== 'short') return q
  const rubric = (q.rubric ?? '').trim()
  if (!rubric) return q
  if (/own words/i.test(rubric)) return q
  return {
    ...q,
    rubric: `${rubric.replace(/[.\s]+$/, '')}. Mark this correct if the answer shows that idea, in whatever words the student used — never require particular phrasing.`,
  }
}

/**
 * The whole of what a montessori turn may build, in one block.
 *
 * Ported from the deleted `lib/studylab/tutorPrompt.ts`, whose `MONTESSORI`
 * block was written and debugged against this exact failure and then lost when
 * the tutor was rewritten. Three things were carried across unchanged in
 * substance: the material-first requirements, the mechanical goal→apparatus
 * mapping, and a payload schema for each of the nine patterns. Two were added:
 * Task 8's `intent` requirement, merged in here rather than left as a second
 * block also claiming to govern `createActivity`, and the payload constraints
 * the current validators actually enforce (a sort item's `binId` must name a
 * declared bin, a label's hotspots need distinct labels, `compose`'s
 * `validJoins` names part LABELS, the pan and Venn-zone item caps) — the old
 * schemas predate all of those and would author materials that are silently
 * dropped.
 *
 * The override language is the other half of the fix. `SYSTEM` is written for
 * classic teaching and still carries a card-type table, a practice-card rule
 * and an all-card worked example; naming each of them specifically is what
 * stops the model reading them as the authoritative half of a contradiction.
 *
 * The `isolates` value is printed on every apparatus, twice — beside it in
 * WHICH APPARATUS and again on its own block — because the first live run
 * proved a mapping stated once, in prose, is not enough: the tutor built a
 * balance for a balancing lesson and a slider for a causal one, then reasoned
 * out "quantity" and "consequence" from the topic instead of reading them off
 * the apparatus, and both materials were refused for a claim rather than for
 * anything wrong with what they taught.
 */
function materialContract(station?: string): string {
  return `★ MATERIAL CONTRACT — MONTESSORI MODE. THE STUDENT LEARNS BY DOING, NOT READING. ★

This is the authoritative contract for this turn. It REPLACES the card-first
rule at the top of the prompt, and it OVERRIDES everything above it that
conflicts with it — specifically:
- "CHOOSING THE RIGHT CARD" is a classic-mode table. Ignore it: you are picking
  an APPARATUS from WHICH APPARATUS below, not a card type.
- Where the PACE block counts cards, it is counting MATERIALS. "exactly ONE new
  card" means one material; "3 or 4 cards that together cover the goal" means
  one material and at most one card supporting it, never three cards.
- The "practice" card RULE 3 and the PACE block ask for is what a material
  already is — the student works it themselves. Do not add one beside it.
- The EXAMPLE turn at the end of the prompt is a classic all-card turn. Do not
  imitate its shape.

**BUILDING A MATERIAL — NON-NEGOTIABLE:**

- Emit AT LEAST ONE "createActivity" action this turn, WITHOUT EXCEPTION, with
  BOTH an "intent" and a "spec". A material without an intent is discarded and
  the turn is wasted.
- Text cards are supporting material only: AT MOST ONE may accompany a material,
  and it comes AFTER it — never before it, and never instead of it.
- NEVER return a turn of cards and connects alone with no "createActivity".
` + materialRules(station)
}

/**
 * How to build a material well, without montessori's order to build one on
 * every turn. A station builds one only where its stage asks (explore, a
 * practice variant), so its turns take these rules and not that mandate --
 * a check turn told to emit `createActivity` "without exception" was being
 * told to contradict its own stage.
 */
// Stations only: the older prompts stay byte for byte, so a lesson from before them is taught as it was.
const COMPOSE_FOR_REAL_THINGS = ' -- only real things joined to real things: atoms into a molecule, components into a circuit. Never algebra or arithmetic: its "bonds" mean nothing for expanding brackets, factorising or adding terms. For a method in maths, use "sequence" on its steps, or "balance", or a practice card that asks for the working.'
const COMPOSE_MUST_FINISH = ' A part never bonds to itself, and a rule that needs that, or more bonds than a part has slots, cannot be finished and is refused. "target" is on screen from the start: it names what is being built, so it must never be the answer to the question you ask.'

export function materialRules(station?: string): string {
  // Only the scenes near the station: every entry in every prompt would not fit once there are dozens.
  const scenes = sceneCatalogue(station)
  return `${scenes ? `SCENES -- purpose-built engines that draw one idea exactly and mark it themselves. When the idea is one a
scene is for, USE THE SCENE before any apparatus below: it is always right, starts unsolved, and never shows its
answer -- you only name what to ask. Its intent's "apparatus" is "scene:<engine>".

${scenes}
` : ''}
- Before reaching for a "mermaid" or "concept" card for anything with a
  structure, a flow or a process, check WHICH APPARATUS first: a flow of stages
  is "sequence", the parts of a structure are "label" or "compose", a trend or
  an influence is "vary". A text card is the last resort, never the default.
- NEVER state — in "say" or on a card — the rule the material exists to let the
  student discover. That goes in "spec.reveal", shown only once they succeed.
- ONE idea per material.

"intent" is required on every createActivity, and it is CHECKED against the
material you actually built:
{
  "goal":      "<what the student can do afterwards, one sentence>",
  "isolates":  "<COPIED from your apparatus's block below — not chosen. The closed vocabulary is: ${DIMENSIONS.join(' | ')}>",
  "apparatus": "<the pattern you chose>",
  "why":       "<why this apparatus suits this goal, one sentence>"
}
- "isolates" IS NOT YOURS TO REASON OUT. It is fixed by the apparatus you
  chose, and it is read off your payload rather than off your claim. COPY it
  from the "isolates:" line printed on that apparatus's block below. Anything
  else is refused and the material is discarded:
    threePeriod → "identity"    sort     → "category"     sequence → "order"
    label       → "position"    compare  → "membership"   compose  → "structure"
    scenario    → "consequence" vary     → "magnitude"
    balance     → "structure" when "mode" is "equation", "quantity" when it is "weights"
  The two that are most often got wrong: a "balance" in "equation" mode
  isolates STRUCTURE, not quantity — adding coefficients rearranges the whole,
  and only a "weights" balance with differing numbers varies quantity. And a
  "vary" isolates MAGNITUDE, not consequence, however causal the topic is —
  "consequence" belongs to "scenario" alone.
- The material must genuinely vary that quality. A sorting frame whose items all
  land in one bin, or a deck whose items share a label, varies nothing the
  student can decide, and is refused.
- ONE quality at a time. A material that varies two things teaches neither —
  this is the whole method. If the topic needs two, build two materials.
- CONCRETE BEFORE ABSTRACT. Where the catalogue at the end of this prompt has a
  picture for an item, you MUST set that item's "imageUrl" to that catalogue
  name. Showing the WORD "Neuron" and asking the student to pick the WORD
  "Neuron" is a word-matching game, and it is refused.
- Choose the apparatus for the GOAL, not for convenience. "sort" and
  "threePeriod" fit almost anything badly; reach for them only when category or
  naming genuinely IS the thing being learned.

WHICH APPARATUS — pick mechanically from the teaching goal. The "isolates" each
one carries is printed beside it; that is the value your intent must state:
- naming or identifying a set of things → threePeriod   (isolates "identity")
- grouping or classifying things → sort                 (isolates "category")
- ordering a process, a life cycle, a proof, a timeline → sequence (isolates "order")
- contrasting two overlapping things → compare          (isolates "membership")
- the parts of a diagram, an anatomy, a structure → label (isolates "position")
- cause and effect, or one variable's influence on an outcome → vary (isolates "magnitude")
- equality, conservation, balancing an equation, a budget → balance (isolates "structure"; "quantity" ONLY when "mode" is "weights")
  -- always the "balance" activity with its pans already loaded so they do NOT balance at the start; never a
  "balance-beam" material, which starts empty, is balanced before anything is placed, and is refused.
- an ethical, civic, financial or safety decision → scenario (isolates "consequence")
- building a valid whole out of parts → compose          (isolates "structure")${station ? COMPOSE_FOR_REAL_THINGS : ''}
- something that looks to have no hands-on angle → still take the CLOSEST
  fitting apparatus above (a "scenario" for why it matters, a "compare" for how
  it differs from its neighbour) rather than falling back to a card.

ActivitySpec = {
  "pattern": "<one of the nine names above>",
  "prompt": "<one short instruction to the student>",
  "payload": { ...pattern-specific, exactly as below... },
  "success": { ...machine-checkable rule... },
  "hints": ["nudge 1","nudge 2"],
  "reveal": "<the name or rule, revealed only after success>",
  "satisfiesCheckpoint": "<checkpoint id>"
}
A malformed payload is DROPPED, not repaired, so match the shapes below field
for field. "prompt" is a non-empty string, "hints" an ARRAY of strings (never
one string), "reveal" a single string, and every field named in an apparatus's
payload below is REQUIRED unless it says otherwise — a missing one, or the same
thing under a different name, drops the whole material.
"satisfiesCheckpoint" is optional: set it to an existing checkpoint's id when
solving THIS material proves that checkpoint's goal, so the step gates on doing
rather than on an MCQ.

APPARATUS — "threePeriod" — isolates "identity" (name → identify → recall; for learning a set of names):
  payload: { "items":[{"id":"cu","label":"Copper","imageUrl":"asset:<name>"}],
             "phases":["present","identify","recall"] }
  success: { "kind":"pairing", "pairs":[["cu","Copper"]] }    // [item id, its label]
  TWO or more items with DIFFERENT labels, unique ids — one label names nothing.
  EVERY ITEM NEEDS A PICTURE THAT SHOWS IT: an "imageUrl" from the catalogue whose
  name or description IS that item (copper for "Copper", not a test tube for
  "Antibody"). The card asks "What is this?" of the picture — an item with no
  fitting picture would show its own name as the answer. If the catalogue lacks
  pictures for the items, use a different apparatus.

APPARATUS — "sort" — isolates "category" (drop each item into the bin it belongs to):
  payload: { "bins":[{"id":"acid","label":"Acid"},{"id":"base","label":"Base"}],
             "items":[{"id":"hcl","label":"HCl","binId":"acid","imageUrl":"asset:<name>"}] }
  success: { "kind":"binAssignment", "assign":{"hcl":"acid"} }
  Every item's "binId" MUST name a bin you declared, or that item can never be
  placed and the material is unsolvable. At least two bins must actually be used.

APPARATUS — "sequence" — isolates "order" (put scrambled steps into order):
  payload: { "items":[{"id":"a","label":"Egg","imageUrl":"asset:<name>"},
                      {"id":"b","label":"Tadpole"}] }   // authored in the CORRECT order
  success: { "kind":"exactOrder", "itemIds":["a","b"] }
  Two or more items, unique ids. The board is shuffled before the student sees it.
  Optional "rules": up to four clues the order follows from, each ticked on the card as it
  comes true -- [{"text":"Melting comes before boiling","before":"<id>","after":"<id>"}].
  Each must name two items and be true of the order written. Use them where the order is
  reasoned out from facts; never one for every neighbouring pair, which reads out the answer.

APPARATUS — "compare" — isolates "membership" (a Venn: left / both / right):
  payload: { "sets":[{"id":"left","label":"Mammals"},{"id":"right","label":"Birds"}],
             "items":[{"id":"i1","label":"Lays eggs with shells","belongs":"right"},
                      {"id":"i2","label":"Has a backbone","belongs":"both"}] }
  success: { "kind":"binAssignment", "assign":{"i1":"right","i2":"both"} }
  AT MOST 4 items may share one "belongs" value — the drawn zone holds four and
  a fifth is refused, taking the whole material with it. Twelve items is fine so
  long as no more than four land in any one of left / both / right.
  THE THREE WORDS ARE FIXED. "sets" is EXACTLY two entries whose "id"s are the
  literal words "left" and "right" — your topic goes in "label", never in "id"
  — and every item's "belongs" is the literal word "left", "right" or "both".
  Igneous vs sedimentary is "sets":[{"id":"left","label":"Igneous"},
  {"id":"right","label":"Sedimentary"}] with "belongs":"left" / "right" /
  "both"; writing "belongs":"igneous" drops the whole material, because there
  is no zone by that name for the student to drop it in. Also in "assign":
  the value is the same word again. At most ${COMPARE_ZONE.maxItems} items may share one
  "belongs" value, and at least two of the three must be used.

APPARATUS — "label" — isolates "position" (drag names onto points on a picture):
  payload: { "image":{"imageUrl":"asset:heart","width":200,"height":200},
             "hotspots":[{"id":"h1","x":50,"y":50,"r":12,"label":"Left ventricle"}] }
  success: { "kind":"pairing", "pairs":[["h1","Left ventricle"]] }
  "image.imageUrl" MUST be an "asset:<name>" from the catalogue below — pick the
  wordless diagram whose hint matches the topic; there is no other artwork, and
  an invented name leaves a blank picture. Hotspot "x"/"y"/"r" are in the same
  coordinate space as "image.width"/"image.height". Two or more hotspots, and
  each needs its own id AND its own label — two hotspots sharing a label can
  never both be filled.

APPARATUS — "vary" — isolates "magnitude", never "consequence" (move ONE slider, watch a live model respond):
  payload: { "variable":{"id":"d","label":"Density","min":0,"max":2000,"step":10,"unit":"kg/m3"},
             "model":{"kind":"bars","bars":[{"label":"Upthrust","expr":"d * 10 / 1000","max":20}]},
             "readouts":[{"label":"Upthrust","expr":"d * 10 / 1000","unit":"N"}],
             "target":{"expr":"d * 10 / 1000","value":10,"tolerance":0.5} }
  success: { "kind":"numericWithin", "target":1000, "tolerance":50 }
  "target" IS REQUIRED: the card is marked on what the learner WATCHES, never on the
  slider's own number — "expr" is a reading of the slider (usually a bar's), "value"
  what it must reach. Some slider position must reach it, and the starting one must not.
  EVERY BAR MUST MOVE as the slider moves, and visibly: an expression without the
  slider's id ("50") reads the same everywhere and shows nothing; set each bar's
  "max" near its largest reading. If what the idea shows is not a number that
  changes (which half of the Moon is lit, which way a ray bends), this is the wrong
  apparatus: use another, or a predict item.
  "scene": "asset:<name>" — a picture that must BE the thing the slider changes, by its
  name ("asset:river-profile" for a river's gradient, "asset:circuit-series" for a
  circuit's resistance). Leave it out unless the catalogue has that very thing.
  Give a readout with the same label as each bar, in its unit, so every bar says what
  it reads ("Flow speed" bar, "Flow speed" readout in cm/s) — a bare height says nothing.
  "model.kind" is one of: "bars" ("bars":[{label,expr,max}], every "max" > 0),
  "tank" ({"fluidExpr","objectExpr"} — the object floats or sinks as its density
  crosses the fluid's), or "plot" ({"fn","xRange":[lo,hi],"yRange":[lo,hi]},
  where the axis variable is "x").
  EXPRESSIONS may use ONLY the declared variable id (and "x" in a plot), numbers,
  + - * / ^ ( ) and min max abs sqrt sin cos tan log exp round floor ceil --
  comparisons (< > <= >= == !=) and cond ? a : b draw a curve that changes shape -- a peak t < 40 ? t * 0.6 : max(0, 24 - (t - 40) * 1.2), a ceiling min(x / 250, 20), a floor max(0, ...).
  Anything else is rejected and that readout is dropped.
  "max" must be greater than "min", "step" greater than 0, and
  "success.tolerance" at least half of "step" and NEVER 0 — the slider only
  lands on step boundaries, so a target between two of them cannot be reached
  however hard the student tries.

APPARATUS — "balance" — isolates "structure" in "equation" mode, "quantity" in "weights" mode (drag items onto two pans until the sides weigh the same):
  payload: { "left":[{"id":"l1","label":"H2","weight":2}], "right":[],
             "pool":[{"id":"p1","label":"H2O","weight":1},{"id":"p2","label":"O2","weight":1}],
             "mode":"equation" }
  success: { "kind":"numericWithin", "target":0, "tolerance":0 }   // 0 = the sides are equal
  AT MOST 2 items in "left" and AT MOST 2 in "right" — the drawn pans hold two
  chips each and a third is refused outright, taking the whole material with it.
  "pool" has no limit, so put the rest there and let the student place them.
  "mode" is "weights" (the number is printed on each chip — mass, budget, energy)
  or "equation" (the weight is hidden and used only to grade). SETTLE "mode"
  BEFORE YOU WRITE THE INTENT, then copy the word straight out of this rule:
      "mode":"equation"  ->  "isolates":"structure"
      "mode":"weights"   ->  "isolates":"quantity"
  There is no third answer and the topic has no say in it. A lesson about
  equal NUMBERS of atoms is still "equation" mode and still "structure" —
  what the student changes is which molecules stand on each pan. Writing
  "quantity" against "equation" is the one mistake made most often here, and
  the material is discarded for it. At most
  ${BALANCE_PAN.maxItems} items may be pre-placed on "left" and ${BALANCE_PAN.maxItems} on "right" — a pan that cannot
  show its own contents is refused — while "pool" is uncapped. In "weights" mode
  at least two items must differ in weight.

APPARATUS — "scenario" — isolates "consequence" (make a decision and live with the consequence):
  payload: { "situation":"A customer is overcharged and has not noticed.",
             "imageUrl":"asset:shopkeeper-change",
             "choices":[{"id":"c1","label":"Refund and apologise","consequence":"Trust is kept.","defensible":true},
                        {"id":"c2","label":"Say nothing","consequence":"A customer lost for good."}] }
  success: { "kind":"exactSet", "itemIds":["c1"] }    // every defensible choice id
  Two or more choices, unique ids, each with its OWN distinct "consequence" —
  identical consequences mean nothing follows from the decision, and it is refused.

APPARATUS — "compose" — isolates "structure" (join parts into a valid whole):
  payload: { "parts":[{"id":"h1","label":"H","slots":1},{"id":"h2","label":"H","slots":1},
                      {"id":"o1","label":"O","slots":2}],
             "validJoins":[{"a":"H","b":"O"}],
             "target":{"label":"Water","formula":"H2O"} }
  success: { "kind":"exactSet", "itemIds":["h1-o1","h2-o1"] }
  "validJoins" names part LABELS, not ids: {"a":"H","b":"O"} means any H may bond
  to any O. Every label there must be the label of a part you declared, or no
  bond is ever legal and the student cannot finish. A bond's id is its two PART
  IDS sorted and hyphenated — ["o1","h1"].sort().join("-") -> "h1-o1" — and
  every bond in "success.itemIds" must be written that way. "slots" is a
  positive whole number: how many bonds that part can take. Two or more parts,
  unique ids.${station ? COMPOSE_MUST_FINISH : ''}

WORKED EXAMPLES — the whole action, intent included:
{"type":"createActivity","id":"s2-compose-water","step":2,
 "intent":{"goal":"Build a water molecule with the right number of bonds on each atom.",
           "isolates":"structure",
           "apparatus":"compose",
           "why":"What a student gets wrong here is which atom joins to which and how many times, so the material should vary only how the parts join."},
 "spec":{"pattern":"compose",
   "prompt":"Join the atoms into one water molecule.",
   "payload":{"parts":[{"id":"h1","label":"H","slots":1},{"id":"h2","label":"H","slots":1},{"id":"o1","label":"O","slots":2}],
              "validJoins":[{"a":"H","b":"O"}],
              "target":{"label":"Water","formula":"H2O"}},
   "success":{"kind":"exactSet","itemIds":["h1-o1","h2-o1"]},
   "hints":["Oxygen has two free slots.","Hydrogen can only take one bond."],
   "reveal":"Oxygen forms two bonds and hydrogen one, so water is H-O-H."}}

{"type":"createActivity","id":"s1-balance-methane","step":1,
 "intent":{"goal":"Make both sides of the equation hold the same atoms.",
           "isolates":"structure",
           "apparatus":"balance",
           "why":"The pans make the mismatch visible, and coefficients are the only thing the student changes."},
 "spec":{"pattern":"balance",
   "prompt":"Add molecules until the two pans hold the same atoms.",
   "payload":{"left":[{"id":"l1","label":"CH4","weight":5}],
              "right":[{"id":"r1","label":"CO2","weight":3}],
              "pool":[{"id":"p1","label":"O2","weight":2},{"id":"p2","label":"O2","weight":2},{"id":"p3","label":"H2O","weight":3},{"id":"p4","label":"H2O","weight":3}],
              "mode":"equation"},
   "success":{"kind":"numericWithin","target":0,"tolerance":0},
   "hints":["Count the hydrogens on the left before you touch the oxygens.","Water carries hydrogen as well as oxygen."],
   "reveal":"CH4 + 2 O2 -> CO2 + 2 H2O. Every atom that went in comes out."}}
NOTE what that example claims: "mode" is "equation", so its intent says
"structure". It would say "quantity" ONLY if the mode were "weights". The
apparatus and the mode decide the word — the topic never does.

{"type":"createActivity","id":"s3-scenario-change","step":3,
 "intent":{"goal":"Choose the honest course when a mistake favours you.",
           "isolates":"consequence",
           "apparatus":"scenario",
           "why":"There is nothing to classify or order here — the learning is in what follows from the choice, so the material should vary the consequence."},
 "spec":{"pattern":"scenario",
   "prompt":"You are behind the counter. What do you do?",
   "payload":{"situation":"You realise you have given a customer too little change, and they have already walked away.",
              "imageUrl":"asset:shopkeeper-change",
              "choices":[{"id":"c1","label":"Call them back and hand over the rest","consequence":"They come back to your stall next week, and tell others.","defensible":true},
                         {"id":"c2","label":"Keep it — they did not notice","consequence":"You are a few coins up today and a customer down for good."},
                         {"id":"c3","label":"Wait to see whether they return","consequence":"They notice at home, and remember where it happened."}]},
   "success":{"kind":"exactSet","itemIds":["c1"]},
   "hints":["Which outcome would you still be happy with next month?"],
   "reveal":"Honesty is worth more than the coins because trade runs on people coming back."}}
${assetCatalogPromptBlock()}

LAST THING BEFORE YOU SEND — read your own "isolates" back against the payload
you just wrote, not against the topic. It is the single most common way a
material is thrown away:
- "balance" with "mode":"equation"  ->  "isolates" MUST read "structure".
  With "mode":"weights"             ->  "isolates" MUST read "quantity".
  If you wrote "quantity" over an "equation" mode, change ONE of the two now:
  either the mode to "weights", or the word to "structure". Both are correct
  materials; the pair being inconsistent is what discards it.
- "vary" -> "magnitude". "scenario" -> "consequence". "compare" -> "membership".
  "sort" -> "category". "sequence" -> "order". "label" -> "position".
  "threePeriod" -> "identity". "compose" -> "structure".`
}

/**
 * The teaching prompt: one step's goal, against the board that already exists.
 *
 * Prepends the route's `SYSTEM` string. `SYSTEM` is where every card type, the
 * LaTeX rule, the connect rule and the checkpoint question shapes are defined —
 * without it the teaching job would produce output with no idea what a card is.
 *
 * `SYSTEM` also instructs the model to "read the EXISTING CARDS list below" and
 * not to reuse a checkpoint id "already on the canvas (listed below)". Those
 * lists are rendered here. While they were missing those rules pointed at
 * nothing, and the model — with no way to know what it had already built —
 * produced four near-identical cards on one idea and then narrated cards that
 * never appeared, because `applyActions` drops a create whose title duplicates
 * a card already on the board. Every teaching call must carry the board.
 *
 * `aside` is true when this call is answering a follow-up question
 * (`applyAsk`), not teaching a beat. An aside explains what already exists;
 * it does not set new work — the same reason it may never open a checkpoint
 * (see `applyAsk`) is why it must never be asked to build a material either.
 */
function buildTeachPrompt(
  run: LessonRun,
  step: LessonStep,
  context: Record<string, unknown>,
  aside = false,
  missed: string[] = [],
  source?: LessonSource | null,
): string {
  const board = parseBoardSummary(context.board)
  const stepNo = run.currentStep + 1

  const cardList = board.cards.length
    ? board.cards.map((c) => `  ${c.id} [${c.kind}] "${c.title}" (step ${c.step})`).join('\n')
    : '  (none yet — this is the first card on the board)'

  // The plan in full, so a beat knows what came before it and what is still to
  // come. Teaching one step with no sight of its neighbours is how a step-3
  // card ends up re-explaining step 1.
  const planList = run.steps
    .map((s, i) => {
      const mark =
        s.status === 'known' ? 'tested out'
        : s.status === 'done' ? 'done'
        : i === run.currentStep ? 'YOU ARE HERE'
        : 'upcoming'
      return `  ${i + 1}. ${s.title} — ${s.goal} [${mark}]`
    })
    .join('\n')

  const recent = board.recent.length
    ? board.recent.map((m) => `  ${m.role === 'user' ? 'Student' : 'You'}: ${m.text}`).join('\n')
    : '  (nothing yet)'

  // A budget, not a mood. "Teach one beat" and "build the whole step" read as
  // the same instruction to a model with no sense of how much it has already
  // said, which is why the two paces were indistinguishable in use. A card
  // count is something the model can actually comply with.
  // A step has to be able to end. "Add one card, then stop" with nothing to
  // say when the goal is met is an instruction that never terminates — six
  // beats in, the lesson was still on step 1 with no checkpoint in sight and
  // no way for the learner to finish it.
  const wrapUp = shouldCloseStep(board, stepNo, run)
  // A station's turn is decided by its stage. Asides and homework steps are
  // taught as lessons were before stations.
  const stage = aside ? null : stationStage(run, step)
  // A question on a station is answered, not paced: the legacy blocks below
  // read the station's own close rule and told every ask at run pace to close
  // the step with a checkpoint -- which an aside drops.
  const askedOnStation = aside && stationStage(run, step) !== null

  const pace =
    askedOnStation
      ? ''
      : stage
      ? stagePrompt(stage, { missed, pace: run.pace, explored: board.exploreByStep[stepNo], misses: run.stationMisses })
      : wrapUp
      ? [
          `PACE — CLOSE THIS STEP: it has had ${run.beats} turn(s) already.`,
          'If this step taught a method, a procedure or a calculation, add ONE "practice"',
          'card now — the same kind of problem with different numbers, with "answer",',
          '"rubric" and the full solution in "steps". Then emit ONE checkpoint action.',
          'A purely descriptive step needs no practice card; go straight to the checkpoint.',
          'The checkpoint is required. Do not end this turn without it.',
        ].join('\n')
      : run.pace === 'run'
      ? [
          'PACE — WHOLE STEP: build this entire step in ONE turn.',
          'Emit 3 or 4 cards that together cover the goal, connect them parent→child.',
          'If the step taught a method, a procedure or a calculation, one of them MUST be',
          'a "practice" card — the student works a problem of the same kind themselves.',
          'Then emit ONE checkpoint action for this step. Do not stop early.',
        ].join('\n')
      : [
          'PACE — ONE BEAT: add exactly ONE new card (a second only if it is a directly',
          'supporting example), connect it to a related existing card, then stop and wait.',
          'Do NOT try to cover the whole step in this turn.',
        ].join('\n')

  // Told to "use variety" in the abstract, the model returns concept cards and
  // nothing else. Told that it has just made four of them in a row, it varies.
  //
  // Counted across the whole board, not just this step. Scoped to the step it
  // never fired at "run" pace, where one turn builds the entire step and the
  // next turn starts a fresh one with no history to notice — which is how a
  // lesson came back with fourteen concept cards out of sixteen.
  const recentKinds = board.cards.slice(-3).map((c) => c.kind)
  const sameKindRun =
    recentKinds.length >= 2 && new Set(recentKinds).size === 1 ? recentKinds[0] : null

  // A station's stage already says what kind of thing each turn is.
  const variety = sameKindRun && !stage && !askedOnStation
    ? `VARIETY: your last ${recentKinds.length} cards were all "${sameKindRun}" cards. Do NOT make another one — pick a different type that fits the content (mermaid, worked, table, callout).`
    : ''

  // The recent chat is already listed, and the model still opened five turns
  // running with the same words. Naming the failure works where showing it did
  // not.
  const openers = board.recent
    .filter((m) => m.role === 'assistant')
    .map((m) => m.text.split(/[.!?]/)[0].trim())
    .filter(Boolean)
  const freshOpener = openers.length
    ? `Your "say" must NOT begin like any of these, which you have already used: ${openers.map((o) => `"${o}"`).join('; ')}. Say something specific to THIS card instead.`
    : ''


  // A homework step is not a topic to teach; it is a question they were set and
  // have to hand in. Everything about the turn changes: what the step is, what
  // a card is for, and above all that the answer is theirs to reach. A homework
  // helper that writes the answer into a card has done the homework, and has
  // done it before anyone asked whether that was wanted.
  const hw = step.homework
  // Two misses on the same question is not a third hint away from landing. The
  // check on a homework step is always the question itself, so the count of
  // times it has been put to them is the count of times they have missed it.
  const asked = board.askedByStep[stepNo]?.length ?? 0
  const stuck = asked >= 2
  const homework = hw
    ? [
        '',
        'THIS IS HOMEWORK, NOT A TOPIC. The step above is a question the student',
        `was set (${hw.label}) and has to hand in. The question in full is the`,
        'goal of the step, above. Work on THAT question, with THEIR numbers.',
        hw.attempt
          ? `\nTHEY HAVE ALREADY WRITTEN THIS on the page:\n${hw.attempt}\n\nStart from where they actually are. Say what is right about it before anything else, and take them to the first line that goes wrong rather than back to the beginning.`
          : '\nThe page is blank under this question — they have not started it.',
        hw.rubric ? `A correct answer has to show: ${hw.rubric}` : '',
        '',
        `The question is already on the board as card "hw-${step.id}". Connect the`,
        'first card you make to THAT, so the working hangs off the question.',
        '',
        'NEVER WRITE THE ANSWER TO THEIR QUESTION. Not in a card, not in "say",',
        'not as a worked example that happens to use their numbers. A practice',
        'card here sets ONE step of their working and lets them do it — "find the',
        'static lift", not "here is the static lift".',
        stuck
          ? [
              '',
              'THEY HAVE NOW MISSED THIS QUESTION TWICE. Stop setting them pieces of',
              'it. Build ONE "worked" card that solves a PARALLEL problem end to end —',
              'the same method, DIFFERENT numbers, never theirs — with every line shown',
              'and said out loud. Then hand their own question back: "now do yours the',
              'same way". Someone who has missed it twice needs to see it done, and',
              'seeing it done on a different problem is the only way to show them',
              'without handing in their homework for them.',
            ].join('\n')
          : '',
      ]
        .filter(Boolean)
        .join('\n')
    : ''

  // The same idea for an ordinary lesson step, where there is no question of
  // theirs to hand back. Three checks on one step and still not through it means
  // the explanation is not landing, and an eighth question is not the answer —
  // a real learner is long gone by then. Driving a lesson while answering
  // vaguely produced exactly that: seven checks on one step, twenty-three more
  // cards, and the rail never moved.
  // On a station a miss goes back to practice, then the check again; the stage
  // carries what this did.
  const struggling =
    !hw && !stage && asked >= 3
      ? [
          '',
          `THEY HAVE MISSED THIS STEP'S CHECK ${asked} TIMES. Stop explaining it the`,
          'way you have been — it is not landing. Say so plainly, then teach the ONE',
          'idea underneath it a completely different way: a worked example, a',
          'concrete case, an analogy, whatever you have not already tried. Build',
          'that card and stop. Do not emit a checkpoint this turn.',
        ].join('\n')
      : ''

  const given =
    hw && Array.isArray(context.given) && context.given.length > 0
      ? `\nWHAT THE SHEET GIVES THEM (the photo is not attached; this is all there is):\n${(context.given as string[]).map((g) => `  - ${g}`).join('\n')}`
      : ''

  // Montessori mode only, and never on an aside: a follow-up question does
  // not set new work, so it must not be asked to build a material any more
  // than it may open a checkpoint.
  //
  // ONE flag, read twice. The mandate in the system prompt and the contract at
  // the foot of it are two halves of the same instruction, and gating them
  // separately is how they would come apart — an aside turn told "you MUST
  // emit createActivity" with no schema anywhere under it is the failure this
  // whole fix is about, in miniature.
  const montessori = run.mode === 'montessori' && !aside && !stage
  const builds = !!stage && (run.pace === 'run' || stage === 'explore' || stage === 'practice')

  return [
    // Mode-aware: in montessori the card-first mandate is REPLACED rather than
    // argued with, and `createActivity` is listed among the action types. A
    // soft preference has lost to the surrounding instructions every time in
    // this codebase — the zero-activities bug and the words-to-words bug were
    // both this — and an instruction contradicting the authoritative ACTION
    // TYPES list from lower down the same prompt is precisely the arrangement
    // that produced zero materials on five topics out of five.
    stage ? stationSystemPrompt() : systemPrompt(montessori ? 'montessori' : 'classic'),
    '',
    `LESSON: ${String(context.title ?? 'this topic')}`,
    context.subject ? `SUBJECT: ${String(context.subject)}` : '',
    homework,
    struggling,
    given,
    source ? teachSource(source, step) : '',
    '',
    LEVEL_RULE,
    ORIGIN_RULE,
    hw ? '' : OWN_WORDS_TEACH_RULE,
    '',
    'THE PLAN:',
    planList,
    '',
    `CURRENT STEP (step ${stepNo}): ${step.title} — ${step.goal}`,
    `Set "step": ${stepNo} on every card you create this turn.`,
    `BEATS ALREADY SPENT ON THIS STEP: ${run.beats}`,
    '',
    'EXISTING CARDS ON CANVAS (do NOT recreate any of these and do NOT reuse their ids — build on them, and "connect" parent→child to their ids):',
    cardList,
    board.checkedSteps.length
      ? `STEPS ALREADY CHECKED (do NOT emit or announce another checkpoint for these): ${board.checkedSteps.join(', ')}`
      : 'STEPS ALREADY CHECKED: none',
    '',
    'RECENT CHAT (do not repeat a sentence you have already said):',
    recent,
    '',
    pace,
    variety,
    freshOpener,
    '',
    montessori ? materialContract(`${String(context.title ?? '')} ${step.title} ${step.goal}`) : '',
    // A station builds a material where its stage may ask for one.
    builds ? `HOW TO BUILD A MATERIAL, when THE STAGE asks for one:\n\n${materialRules(`${String(context.title ?? '')} ${step.title} ${step.goal}`)}` : '',
    montessori || builds ? advertiseVocabulary() : '',
    '',
    'Reply with JSON: { "say": "...", "actions": [...], "suggestions": ["...","..."] }',
  ]
    .filter(Boolean)
    .join('\n')
}

export interface DraftPlanInput {
  title: string
  subject: string | null
  policy: LessonPolicy
  userId: string | null
  /** Curriculum subtopics available to attribute steps to. May be empty. */
  subtopics: { id: number; name: string }[]
  database?: Database
  requestId?: string
  /**
   * What the learner said when asked. Present on a re-draft, absent on the
   * first pass — the whole point of asking is that the second plan differs.
   */
  answer?: string
  /**
   * A subtopic the plan may not drop, by name. Gap lessons only.
   *
   * Put to the model as well as enforced afterwards, because a plan that keeps
   * the gap willingly reads better than one with a step bolted onto the front.
   */
  mustCover?: string | null
  /** When the route must answer by, as epoch ms. See DispatchInput. */
  deadline?: number
  /** The student's own pages: the plan is an outline of them. */
  source?: LessonSource | null
}

/**
 * A drafted plan and the questions that came with it.
 *
 * The questions are the half that was missing. A plan the learner cannot
 * respond to is not a negotiation, it is an announcement — and an announcement
 * in a sidebar is one nobody reads.
 */
export interface DraftedPlan {
  steps: LessonStep[]
  /** At most two, asked in the chat beside the plan. Empty on a re-draft. */
  questions: string[]
  /** Whether this lesson teaches programming. Gates the code and web cards. */
  programming: boolean
}

/**
 * Drafts the outline, then lets the gap map decide what may be skipped.
 *
 * Attribution is the reason subtopics are handed to the model at all: a step
 * that names its subtopic can be matched against `topic_mastery`, and that
 * match is what turns a measurement into a lock. A step the model cannot
 * attribute simply stays unlocked.
 */
export async function draftPlan(input: DraftPlanInput): Promise<DraftedPlan> {
  const { min, max } = input.policy.planSize
  // Only offered when there is something real to attribute to. Asked for an
  // id with no catalogue in front of it, the model numbers the steps 1, 2,
  // 3 — and those collide with real subtopic ids belonging to entirely other
  // subjects.
  const catalogue = input.subtopics.length
    ? `\nCURRICULUM SUBTOPICS (attribute each step to one by id where it fits):\n${
        input.subtopics.map((s) => `  ${s.id}: ${s.name}`).join('\n')
      }`
    : ''
  const { source } = input
  const idField = `${input.subtopics.length ? ', "subtopicId": <id or omit>' : ''}${source ? ', "from": <number>, "to": <number>' : ''}`

  // A re-draft has the learner's answer and must not ask again — asking twice
  // is how a setup exchange turns into an interrogation.
  const answering = Boolean(input.answer?.trim())

  const prompt = [
    `Draft a lesson outline for: ${input.title}`,
    input.subject ? `Subject: ${input.subject}` : '',
    `Between ${min} and ${max} steps, ordered so each builds on the last.`,
    catalogue,
    source ? planSource(source) : '',
    answering ? `\nTHE LEARNER SAID: ${input.answer!.trim()}\nShape the plan around that. Drop steps it makes unnecessary, add ones it calls for.` : '',
    '',
    LEVEL_RULE,
    ORIGIN_RULE,
    OWN_WORDS_PLAN_RULE,
    '',
    'Also set "programming" to true ONLY if this lesson teaches writing or reading',
    'source code. A lesson that merely mentions software, or that quotes dialogue,',
    'prose or formulae, is NOT a programming lesson.',
    '',
    answering
      ? `Reply with JSON only:\n{ "steps": [ { "title": "...", "goal": "one line on what this step teaches"${idField} } ], "questions": [], "programming": <true|false> }`
      : [
          'Also ask AT MOST TWO short questions whose answers would change this plan.',
          'Good questions are about their goal or what they already know — "Exam prep or',
          'understanding it properly?", "Have you done simultaneous equations before?".',
          'Never ask something the plan does not depend on. One question is better than two;',
          'none is fine if the plan genuinely does not turn on anything.',
          'These are NOT comprehension questions. Never ask them to explain, define or',
          'justify anything from the topic — the lesson has not started, and being tested',
          'before it does is not a welcome. "Explain why adding the same value to both',
          'sides does not change the solution" is exactly the wrong question here.',
          '',
          'Reply with JSON only:',
          `{ "steps": [ { "title": "...", "goal": "one line on what this step teaches"${idField} } ],`,
          '  "questions": ["...", "..."], "programming": <true|false> }',
        ].join('\n'),
  ]
    .filter(Boolean)
    .join('\n')

  const raw = await callGemma(prompt, {
    maxTokens: source ? 1100 : 700,
    temperature: 0.4,
    model: modelForJob('plan'),
    fallbackModel: fallbackForJob('plan'),
    reasoningEffort: reasoningForJob('plan'),
    noGemmaFallback: true,
    usage: input.requestId
      ? { feature: 'lesson_plan', requestId: input.requestId, userId: input.userId }
      : undefined,
    signal: signalFor(input.deadline),
  })

  let parsed: { steps?: unknown; questions?: unknown; programming?: unknown }
  try {
    parsed = parseJsonRobust(raw)
  } catch {
    // No plan is better than a broken one: the learner is asked again rather
    // than shown an outline built from noise.
    return { steps: [], questions: [], programming: false }
  }

  // The plan card renders these as text, and the model writes them in
  // markdown: "to *do* the technique, or to understand *why* it works?" put
  // the asterisks on screen in the first thing a learner is ever shown.
  const questions = (Array.isArray(parsed?.questions) ? parsed.questions : [])
    .filter((q: unknown): q is string => typeof q === 'string' && q.trim().length > 0)
    .map((q: string) => plainTitle(q))
    .filter((q: string) => q.length > 0)
    .slice(0, 2)

  // Only ids we actually handed over are accepted. Anything else is a number
  // the model made up, and a made-up id matches a real `topic_mastery` row for
  // a different subject entirely — which is how a lesson on Tarantino dialogue
  // came to tell a learner they had scored 29% on it, borrowing a Biology
  // classification score. A fabricated measurement is worse than none.
  const offered = new Set(input.subtopics.map((sub) => sub.id))

  const steps: LessonStep[] = (Array.isArray(parsed?.steps) ? parsed.steps : [])
    .map((raw: unknown, i: number): LessonStep | null => {
      if (!raw || typeof raw !== 'object') return null
      const r = raw as { title?: unknown; goal?: unknown; subtopicId?: unknown; from?: unknown; to?: unknown }
      const title = typeof r.title === 'string' ? plainTitle(r.title) : ''
      if (!title) return null
      const subtopicId = Number(r.subtopicId)
      const pages = source ? clampPages(r.from, r.to, source.section) : undefined
      return {
        id: `s${i + 1}`,
        title,
        goal: typeof r.goal === 'string' ? plainTitle(r.goal) : '',
        status: 'pending',
        cardIds: [],
        ...(Number.isInteger(subtopicId) && offered.has(subtopicId) ? { subtopicId } : {}),
        ...(pages ? { pages } : {}),
      }
    })
    .filter((s): s is LessonStep => s !== null)

  const programming = parsed?.programming === true

  if (steps.length === 0 || !input.userId) return { steps, questions, programming }
  return { steps: await applyLocks(steps, input.userId, input.database), questions, programming }
}
