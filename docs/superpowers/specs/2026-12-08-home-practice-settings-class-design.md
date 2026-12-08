# Home, Practice (on-page builder), Settings and the saved class: design

Approved by the owner on 2026-12-08: "i like it go ahead and build it along side the class and curriculum things in the database and stuff".

## The approved mockups (the visual spec)
- Main file: `.superpowers/brainstorm/43-1793726521/content/studysquare-v6-live.html`. Home, Practice and Settings live in one shell.
- Source to port from:
  - `.superpowers/home-v6/`: `practice.js/css`, `paper.css`, `tiles.css`, `classes.js/css`, `home.js/css`, `router.js`, `shell.css`;
  - `.superpowers/settings-v1/`: `settings.js/css`.
- Screenshots: `.superpowers/redesign-shots/v6/` and `.superpowers/redesign-shots/practice-v5/`.
- Real data used by the mockups:
  - `.superpowers/practice-v5/real-grade10-caie.json` and `real-grade10-reb.json`;
  - `real-classes.json`;
  - pictures from `public/gap-art/`.

## Decisions
**Home** is reduced to 4 blocks:
1. A "pick up where you left off" card with the chapter's real picture. It shows the first of these that applies: a paused quiz, homework due within 2 days, Recall cards due, or the weakest gap.
2. "Create an assessment", which opens Practice, with 3 suggestions: retake the lowest recent quiz, quiz the weakest gap, or mix a subject's gaps. Each suggestion opens Practice with that chapter already on the paper.
3. Waiting for you: counts for homework, cards and gaps.
4. Recent quizzes with Retake.

There is no quiz building on Home.

**Practice** is the builder.
- **Ways in:** From my syllabus | Type a topic | Notes or PDF | Past papers | Class work.
- **Syllabus way:**
  - Chips for the most-used subjects, plus "All subjects · N", a grouped picker with search.
  - Chapter tiles with the real picture and the Gap Maps state (Gap, Shaky, Fixed; corner chipped).
  - Tapping a chapter puts the whole chapter on the paper and opens its parts in a row under that line of tiles (mockup option A). Ticked parts narrow it ("Cells · 2 of 4 parts").
- **The sticky paper** shows what's on it, then labelled option rows:
  - Style: Practice | Exam
  - Questions: 10/20/40 for practice, 5/10 for exam
  - Answers: Multiple choice | Written | Mixed | Hands-on | Hands-on mix (practice only)
  - Difficulty: Beginner | Average | Intermediate | Advanced
  - Timer: Set by AI | 15 | 30 | 45 | 60
- **Create** sits in one fixed box. Writing, Ready and Start quiz all appear in that same box.
- **No question preview on the paper.** While the quiz is written, the bar's progress comes from elapsed time against the typical time (`lib/generation-progress`). The generator returns the whole quiz at once, so no per-question count is shown.

**Class.** One class at a time, saved on the profile as class name plus curriculum number (0 REB, 1 Cambridge, 2 NERDC).
- The Practice class button opens a picker: curricula for the student's country, then grades/classes.
- The picker offers "Just for this quiz" (lasts for this tab's session) or "Make it my class" (saves to the profile), and both can be undone.
- Settings has the same Class section.

**Settings** is a section list beside the page:
1. Profile: photo, name, read-only email, read-only student ID.
2. Class.
3. Study: focus and subjects.
4. Appearance: light or dark.
5. Accessibility: larger text, higher contrast, reduce motion.
6. Help: replay tours.
7. Subscription.
8. Password.
9. Sign out.

Toggles save instantly with "Saved". Text fields save with a Save button in a fixed spot. Teachers keep today's Settings.

**Gap Maps.**
- "All subjects" shows the saved class's books.
- Results on other classes' books are kept and shown as one line: "You also have results from Grade 12 · View". View opens that class's map for a look and doesn't change the class.
- "Last quiz" shows whatever was just taken, whatever its class.

**Page moves.**
- The frame stays still.
- Content gets a 200–260 ms crossfade with a small slide in the direction of travel.
- The Home suggestion card morphs into Practice's paper.
- Back and Forward reverse the move.
- Reduced motion, from the OS or `data-a11y-motion="reduced"`, gives an opacity fade only.

**Chapter order.** Chapters keep their stored order (`topic_id`) unless their names carry a number. Alphabetical order is wrong.

**Email changes** need the current password. The new Settings shows email read-only anyway.

## Out of scope
- Recall's redesign (a separate mockup round).
- The website.
- Teacher pages.
- Real session authentication (flagged to the owner separately).
- Cleaning bad textbook rows in the DB (needs the owner's yes).
