/**
 * First-run coach marks, per surface.
 *
 * N1 in the report: every tester was lost at some point, and one abandoned the
 * search for the assessment builder and ended up somewhere else entirely.
 *
 * The first build of this was rejected on sight, and rightly. Two faults, worth
 * separating because only one was a design failure.
 *
 * The first was mechanical: steps were anchored with a selector that walked the
 * shell's markup (`aside a[href=...]`), so an unrelated structural change —
 * making the sidebar a div, for landmark reasons — silently unhooked every
 * coach mark and left four cards floating mid-screen pointing at nothing.
 * Anchors are explicit `data-tour` attributes now, and a step whose anchor is
 * missing is skipped rather than shown adrift.
 *
 * The second was the content. "Watch it move — scores, subjects and grades over
 * time" describes a page; it teaches nothing and asks for nothing. A tour that
 * narrates the menu is the menu read aloud.
 *
 * Hence one tour per surface rather than one tour over the sidebar. A student
 * standing on the Gap Map needs to know what its colours mean, not that
 * Progress exists. Each tour is written from what is actually on that screen,
 * runs once, and is tracked separately so arriving somewhere new still explains
 * itself.
 */

export type TourId = 'home' | 'practice' | 'learnspace' | 'gapmap' | 'progress' | 'recall'

/** The shell-level tour belongs to the dashboard, never to every signed-in route. */
export function showHomeTour(pathname: string): boolean {
  return pathname === '/dashboard'
}

export interface TourStep {
  /** Value of the target's data-tour attribute. */
  anchor: string
  /** Short label for the thing being pointed at. */
  eyebrow: string
  title: string
  body: string
  /** The one thing this step is asking for, or a caveat worth knowing. */
  action?: string
}

export interface Tour {
  id: TourId
  steps: readonly TourStep[]
}

/**
 * Ordered by what a student does on that screen, not by layout position.
 *
 * Each step earns its interruption or it is not here: what this part is for,
 * what it wants from the student, and what comes back. Anything they can work
 * out by reading the label is left out.
 */
export const TOURS: Record<TourId, Tour> = {
  home: {
    id: 'home',
    steps: [
      {
        anchor: 'hero-cta',
        eyebrow: 'Make a quiz',
        title: 'Create an assessment from here',
        body:
          'This opens Practice. Pick a topic from your syllabus, or type any topic you like, and you get a real quiz written from your textbook, with the page it came from shown on every question.',
        action: 'Takes about a minute to build.',
      },
      {
        anchor: '/studylab',
        eyebrow: 'When you get stuck',
        title: 'Ask for a lesson, not an answer',
        body:
          'Name what you are stuck on and LearnSpace writes the lesson for it: explanations, diagrams, worked examples, and checkpoints that quiz you as you go. You can photograph a homework question too.',
      },
      {
        anchor: '/studylab/gap-map',
        eyebrow: 'What to study next',
        title: 'Your weak topics, found for you',
        body:
          'Every topic you have been quizzed on, coloured by how you did. You never have to guess what to revise. Tap a red one and it builds you a lesson on that exact thing.',
        action: 'Fills in after your first quiz.',
      },
      {
        anchor: '/progress',
        eyebrow: 'Proof it is working',
        title: 'Retake anything, and watch it move',
        body:
          'Every quiz you have taken, with the questions you got wrong and why. Retake one after studying and the same topic should come back green.',
      },
    ],
  },

  practice: {
    id: 'practice',
    steps: [
      {
        anchor: 'practice-build',
        eyebrow: 'From your syllabus',
        title: 'Pick a chapter from your textbook',
        body:
          'Choose a subject, then tick the chapters you want. Tick several to mix them, or open one to practise a single subtopic. The questions come from the book your school uses.',
        action: 'Every question shows the page it came from.',
      },
      {
        anchor: 'practice-custom',
        eyebrow: 'Off the syllabus',
        title: 'Type a topic of your own',
        body:
          'Use the Type a topic tab for anything the syllabus does not list. Be specific: a whole subject gives a shallow quiz, but one idea gives a sharp one. The Notes tab does the same from your own notes or a PDF.',
        action: 'Be specific, for a sharper quiz.',
      },
      {
        anchor: 'practice-modes',
        eyebrow: 'Other ways in',
        title: 'Past papers and class work',
        body:
          'Past papers follow real exam style and marking. Class work is whatever your teachers have set. It shows up here, and your result goes back to them.',
      },
    ],
  },

  learnspace: {
    id: 'learnspace',
    steps: [
      {
        anchor: 'learnspace-new',
        eyebrow: 'Start a lesson',
        title: 'Name what confused you',
        body:
          'The narrower the better. "Photosynthesis" gets you a tour of the topic; "why leaves are green" gets you an answer. The tutor lays out explanations, diagrams and worked examples, then quizzes you at checkpoints to see if it landed.',
        action: 'Ready in about a minute.',
      },
      {
        anchor: 'learnspace-notes',
        eyebrow: 'Your own books',
        title: 'Learn from your notes',
        body:
          'Add your slides, a PDF, a Word file or photos of your book. Kana splits it into parts, says what each one covers, and teaches you a part at a time from what is in it.',
      },
      {
        anchor: 'learnspace-homework',
        eyebrow: 'Stuck right now',
        title: 'Photograph the question',
        body:
          'Add a homework question as a photo, a file or a paste. Kana walks you through working it out yourself: the method, not just the answer.',
      },
      {
        anchor: 'learnspace-list',
        eyebrow: 'Come back later',
        title: 'Your lessons stay put',
        body:
          'Everything you build is saved here with how far through you got, so you can stop mid-lesson and pick it up another day. Lessons built from a weak topic say so on the card.',
      },
    ],
  },

  gapmap: {
    id: 'gapmap',
    steps: [
      {
        anchor: 'gapmap-canvas',
        eyebrow: 'The whole picture',
        title: 'Your chapters as tiles',
        body:
          'Your last quiz\'s gaps come first, by subject. All subjects shows every chapter. Tiles sticking up have gaps, and Kana points you to the lowest one.',
      },
      {
        anchor: 'gapmap-legend',
        eyebrow: 'Reading it',
        title: 'Every tile carries a word, not just a colour',
        body:
          'Gap, Shaky, Solid or Fixed sits on each tile\'s corner, and a gap\'s corner is chipped. A faded tile means no quiz has covered it yet, which is not the same as being bad at it.',
      },
      {
        anchor: 'gapmap-canvas',
        eyebrow: 'Acting on it',
        title: 'Tap a tile to fix it',
        body:
          'Each tile opens a path of its sections. Kana can teach you one, then you retake it and watch the tile drop back into its slot. Find the gap, study it, prove it closed.',
      },
    ],
  },

  progress: {
    id: 'progress',
    steps: [
      {
        anchor: 'progress-overall',
        eyebrow: 'Where you stand',
        title: 'Your average, and which way it is going',
        body:
          'Across every quiz you have finished. One bad quiz moves this less than you would think, so judge it over a few weeks rather than after a single result.',
      },
      {
        anchor: 'progress-subjects',
        eyebrow: 'Needs work',
        title: 'Your weakest topics first',
        body:
          'For the subject you picked, the topics that need work come first. Practise opens that topic in Gap Maps.',
      },
      {
        anchor: 'progress-recent',
        eyebrow: 'Go back over it',
        title: 'Every paper you have sat',
        body:
          'Your papers lists them all. Open one to see what you answered, what was right, and why. If you think a question is wrong you can report it, and it goes to a real reviewer.',
      },
    ],
  },

  recall: {
    id: 'recall',
    steps: [
      {
        anchor: 'recall-due',
        eyebrow: 'Today',
        title: 'Only what you are about to forget',
        body:
          'Cards come back just before you would lose them, so a short daily session beats a long one at the weekend. If nothing is due, you are done — that is the system working, not a bug.',
      },
      {
        anchor: 'recall-decks',
        eyebrow: 'Where cards come from',
        title: 'Decks build themselves from your quizzes',
        body:
          'Questions you got wrong become cards automatically, so the deck is always aimed at what you personally struggle with rather than at the topic in general.',
      },
      {
        anchor: 'recall-decks',
        eyebrow: 'Be honest',
        title: 'Rating a card decides when it returns',
        body:
          'Say a card was hard and it comes back soon; say it was easy and it waits longer. Marking everything easy to get through faster only means forgetting it before the exam.',
      },
    ],
  },
}

/** Back-compat for the original single tour. */
export const TOUR_STEPS = TOURS.home.steps

const seenKey = (id: TourId) => `ss-tour-seen-${id}`
/** The key the first version used, before tours were per-surface. */
const LEGACY_HOME_KEY = 'ss-product-tour-seen'

export function hasSeenTour(id: TourId = 'home'): boolean {
  if (typeof window === 'undefined') return true // never auto-run on the server
  try {
    if (localStorage.getItem(seenKey(id)) === '1') return true
    // Anyone who already sat through the old sidebar tour should not be shown
    // the home one again just because the key was renamed.
    return id === 'home' && localStorage.getItem(LEGACY_HOME_KEY) === '1'
  } catch {
    // If storage is unavailable the tour would run on every load, which is
    // worse than never running it.
    return true
  }
}

export function markTourSeen(id: TourId = 'home'): void {
  try {
    localStorage.setItem(seenKey(id), '1')
    localStorage.removeItem(askedKey(id))
  } catch {
    /* a tour that reruns is a nuisance, not a failure */
  }
}

const askedKey = (id: TourId) => `${seenKey(id)}:asked`

/**
 * A tour runs only when the student asked for it. On a first visit six of them
 * stood between a new student and the first thing they tried to press; the first
 * minute (components/studio/WelcomeFlow.tsx) is their introduction now.
 */
export function tourAsked(id: TourId = 'home'): boolean {
  try {
    return localStorage.getItem(askedKey(id)) === '1'
  } catch {
    return false
  }
}

/** Asks for every tour: what the Settings control offers. Each plays on the next visit to its page. */
export function resetTour(): void {
  try {
    for (const id of Object.keys(TOURS) as TourId[]) {
      localStorage.removeItem(seenKey(id))
      localStorage.setItem(askedKey(id), '1')
    }
    localStorage.removeItem(LEGACY_HOME_KEY)
  } catch {
    /* replay is best-effort */
  }
}

export function clampStep(step: number, total: number = TOURS.home.steps.length): number {
  return Math.max(0, Math.min(total - 1, step))
}

/** Where a panel should sit relative to its anchor, given the room available. */
export type Placement = 'right' | 'left' | 'below' | 'above' | 'center'

export function choosePlacement(
  anchor: { top: number; left: number; right: number; bottom: number },
  panel: { width: number; height: number },
  viewport: { width: number; height: number },
  gap = 16,
): Placement {
  if (viewport.width - anchor.right >= panel.width + gap) return 'right'
  if (anchor.left >= panel.width + gap) return 'left'
  if (viewport.height - anchor.bottom >= panel.height + gap) return 'below'
  if (anchor.top >= panel.height + gap) return 'above'
  return 'center'
}
