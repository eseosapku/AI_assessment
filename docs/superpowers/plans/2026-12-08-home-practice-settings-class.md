# Home, Practice builder, Settings and saved class: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to carry out this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the owner-approved v6 designs for the student Home, Practice (now an on-page quiz builder) and Settings, plus a class and curriculum saved on the profile that Practice, Settings and Gap Maps follow.

**Architecture:**
- Pure models live in `lib/practice/*` and `lib/student-class.ts`, with vitest tests.
- A new read-only catalog route returns chapters with their real pictures. Chapter states come from the existing Gap Map payload via `buildRack`, so there is no second state rule.
- Generation is pulled out of FlowForm into one runner that both FlowForm (teachers) and Practice call.
- UI is ported from the mockup source into `components/practice/*`, `components/studio/StudioHome.tsx` and `components/settings/*`.
- Page moves use React `ViewTransition`, following the Next 16 guide.

**Tech stack:** Next.js 16.3 app router, React canary (bundled), TypeScript, Postgres (`lib/db`), vitest (node environment, `**/*.test.ts`), plain CSS files alongside components.

**Spec:** `docs/superpowers/specs/2026-12-08-home-practice-settings-class-design.md`. The visual spec is the mockup `.superpowers/brainstorm/43-1793726521/content/studysquare-v6-live.html`, with its source in `.superpowers/home-v6/` and `.superpowers/settings-v1/`.

## Global Constraints
**Repo and environment:**
- Read `node_modules/next/dist/docs/01-app/02-guides/view-transitions.md` before touching transitions (AGENTS.md: this Next differs from training data).
- Run vitest from upper-case `C:/Users/Stephen/AI_assessment` with explicit paths and `--exclude ".superpowers/**"`.
- `.env` points at the LIVE database. Never run migrations, backfills or writes from scripts. The owner applies `migrations/add-user-curriculum.sql` only after saying yes.
- Code must work while the `users.curriculum` column is missing: catch error `42703` and carry on.

**Words and type:**
- Plain names: Home, Practice, LearnSpace, Gap Maps, Recall, Progress, Classes, Settings.
- Plain buttons: "Create", "Start quiz", "Start review", "Continue", "Retake", "Open", "Save", "Just for this quiz", "Make it my class", "Undo".
- Plus Jakarta Sans only; never Bricolage Grotesque.
- No `text-gray-*`-style numbered palette classes in new `.tsx` (`lib/palette-escapes.test.ts`). No text under 12px (`lib/type-scale.test.ts`).

**Layout and motion:**
- Primary buttons never move between states. Practice's Create, Writing…, Start quiz, Start and Open share one fixed box.
- Animate only transform and opacity, with no looping ambient motion.
- Respect both `prefers-reduced-motion` and `html[data-a11y-motion="reduced"]`.

**Pictures and data:**
- Chapter pictures are `/gap-art/<name>.svg` from `artPathFor` (server-only `lib/studylab/gap-art.ts`). If a picture is missing, fall back to the logo's four squares, as `components/studylab/gapmap/Tile.tsx` does.
- Teachers keep FlowForm, TeacherDashboard and today's SettingsForm. Only the student pages change.

**Delivery:**
- Commit after each task on branch `redesign-live`. Never push. The owner says "push it" for each push.

## Review Focus
1. **A student whose `users.class` doesn't match any class row** ("Year 9", "Grade1", empty).
   - Expected: Practice still opens on the class for the country (`defaultClassFor`) and shows the class button, never a blank grid.
   - Test: Task 2.
2. **A book with 0 subtopics, or a chapter with 26.**
   - Expected: 0 shows only "Whole chapter"; 26 wraps without moving Create.
   - Test: Task 4, the `partsLine` cases.
3. **Generation fails (402, or a timeout).**
   - Expected: the paper's box shows Create again with a plain error line. A 402 opens the subscribe prompt. Nothing is lost from the paper.
   - Test: Task 5.
4. **Exam style chosen while Answers is "Hands-on".**
   - Expected: exam drops the answers setting and clamps the count to 5 or 10. Switching back restores the earlier practice choice.
   - Test: Task 4.
5. **"Just for this quiz" picked, then the page is reloaded or the student goes to Gap Maps.**
   - Expected: the borrowed class lasts for this tab's session only. Gap Maps and Settings keep the saved class.
   - Test: Task 2.

---

### Task 1: Chapter order and the curriculum column (migration file only)

**Files:**
- Modify: `lib/syllabus-order.ts`. Names without a number keep their input order.
- Modify: `app/api/topics/route.ts`. Add `ORDER BY topic_id` to the SQL.
- Create: `migrations/add-user-curriculum.sql`.
- Test: `lib/syllabus-order.test.ts` (create it if missing).

**Interfaces:**
- Produces: `compareSyllabusNames(a, b)` returns 0 when neither name is numbered, so the stable sort keeps DB order.

- [ ] **Step 1: Write the failing tests** in `lib/syllabus-order.test.ts`:
  - `sortBySyllabusOrder([{name:'Cells'},{name:'Biological molecules'},{name:'Enzymes'}])` keeps the order Cells, Biological molecules, Enzymes.
  - `['Chapter 10: X','Chapter 2: Y','Unit 1: Z']` sorts to Unit 1, Chapter 2, Chapter 10.
  - Numbered names come before unnumbered ones.
- [ ] **Step 2: Run and see it fail.** `npx vitest run lib/syllabus-order.test.ts --exclude ".superpowers/**"` FAILs on the first case (alphabetical today).
- [ ] **Step 3: Implement.** In `compareSyllabusNames`, when both names are in group 1, return 0. Add `ORDER BY topic_id` in the topics route.
- [ ] **Step 4: Write `migrations/add-user-curriculum.sql`:**
  ```sql
  -- Owner-approved 2026-12-08; apply by hand only after the owner says yes.
  ALTER TABLE users ADD COLUMN IF NOT EXISTS curriculum SMALLINT NULL;
  COMMENT ON COLUMN users.curriculum IS 'Saved class curriculum: 0 REB, 1 Cambridge, 2 NERDC (lib/curriculum-registry.ts)';
  ```
- [ ] **Step 5: Run** `npx vitest run lib/syllabus-order.test.ts app/api/topics --exclude ".superpowers/**"`. Expected: PASS. Fix any older test that asserted alphabetical order and say so in the commit.
- [ ] **Step 6: Commit** with `fix(topics): keep chapters in book order; add the users.curriculum migration (not applied)`.

### Task 2: The saved class model

**Files:**
- Create: `lib/student-class.ts` and `lib/student-class.test.ts`.
- Create: `lib/hooks/useActiveClass.ts` (client).

**Interfaces:**
- Consumes: `curriculaForCountry` and `CURRICULUM_REGISTRY` (`lib/curriculum-registry.ts`); `buildClassOptionsForCurriculum` and `deriveGradeFromClassName` (`lib/school-class-options.ts`); `normalizeCountry` (`lib/countries.ts`).
- Produces:
  - `type ClassChoice = { className: string; curriculum: number }`
  - `normalizeClassName(raw: string): string`, e.g. 'Grade1' → 'Grade 1' and ' grade 10 ' → 'Grade 10'. Nigerian names (JSS1, SS2, P4) are unchanged.
  - `curriculumOptions(country: string): { numeric: number; label: string; shortLabel: string }[]`, school curricula only, in registry order.
  - `classLabel(choice: ClassChoice): string`, e.g. "Grade 10 · Cambridge IGCSE", "Grade 10 · REB (S4)", "SS1 · NERDC". Use the Cambridge course name from `formatClassLabel`.
  - `defaultClassFor(user: { class?: string|null; country?: string|null; curriculum?: number|null }): ClassChoice`. Use the saved pair when present. Otherwise use the normalised `user.class` and the country's first school curriculum. If the class is empty or unknown: 'Grade 10' for RW, 'SS1' for NG, 'Grade 10' otherwise.
  - `BORROWED_CLASS_KEY = 'ss-borrowed-class'`: the sessionStorage key for "Just for this quiz".
  - `useActiveClass(): { saved: ClassChoice; active: ClassChoice; borrowed: boolean; borrow(c: ClassChoice): void; clearBorrow(): void; makeMine(c: ClassChoice): Promise<void> }`. `makeMine` calls `updateProfile({ class, curriculum })` (Task 9).

- [ ] **Step 1: Write the failing tests.**
  - `normalizeClassName('Grade1')` is 'Grade 1'. `normalizeClassName('SS1')` is 'SS1'.
  - `curriculumOptions('RW').map(c=>c.numeric)` contains 0 and 1; for 'NG' it contains 2.
  - `classLabel({className:'Grade 10',curriculum:1})` is 'Grade 10 · Cambridge IGCSE'.
  - `defaultClassFor({class:'Year 9',country:'RW'})` equals `{className:'Grade 10', curriculum: curriculumOptions('RW')[0].numeric}`, the fallback.
  - `defaultClassFor({class:'Grade 12',country:'RW',curriculum:1})` is `{className:'Grade 12',curriculum:1}`.
- [ ] **Step 2: Run and see it fail.** `npx vitest run lib/student-class.test.ts --exclude ".superpowers/**"`
- [ ] **Step 3: Implement** `lib/student-class.ts` and the hook. The hook reads `useAuth().user`; borrow and clear read and write sessionStorage.
- [ ] **Step 4: Run and see it pass.** Same command.
- [ ] **Step 5: Commit** with `feat(class): saved class model and the borrowed class for one quiz`.

### Task 3: Practice catalog route (books, chapters, pictures)

**Files:**
- Create: `app/api/practice/catalog/route.ts` and `app/api/practice/catalog/route.test.ts`.
- Create: `lib/practice/names.ts` and `lib/practice/names.test.ts`.

**Interfaces:**
- Consumes: the same SQL lookups `/api/class-textbooks` uses (class by name, then textbooks by curriculum); topics ordered as in Task 1; `artPathFor(topicId)`; `cleanChapterName` (`lib/studylab/rack.ts:79`); `isLearningTitle` (as the topics route uses it).
- Produces:
  - `GET /api/practice/catalog?class_name=<name>&curriculum=<n>` returns `{ books: PracticeBook[] }`.
  - `type PracticeBook = { id: number; subject: string; title: string; chapters: PracticeChapter[] }`
  - `type PracticeChapter = { id: number; number: number | null; name: string; art: string | null }`
  - `tidyBookTitle(raw: string, subject: string): string`
  - `tidyChapterName(raw: string): { number: number | null; name: string }`
  - Books with the same normalised title and the same chapter names are merged into one.

- [ ] **Step 1: Write the failing tests** for `tidyChapterName` and `tidyBookTitle`, using real names from `.superpowers/practice-v5/real-grade10-reb.json`:
  - `tidyChapterName('UNIT 1: INTRODUCTION TO BIODIVERSITY')` → `{number:1, name:'Introduction to biodiversity'}`
  - `tidyChapterName('Chapter 3: Stoichiometry')` → `{number:3, name:'Stoichiometry'}`
  - `tidyChapterName('Cells')` → `{number:null, name:'Cells'}`
  - `tidyBookTitle('Core Math S4 SB','Mathematics')` → 'Mathematics'
- [ ] **Step 2: Write the failing route test.** Mock `db.query` in the same style as `app/api/studylab/gap-map/route.test.ts`. Two identical Biology books come back as one. Chapter order follows `topic_id`. `art` is set from `artPathFor`.
- [ ] **Step 3: Run and see both fail.** `npx vitest run lib/practice/names.test.ts app/api/practice/catalog --exclude ".superpowers/**"`
- [ ] **Step 4: Implement.** It's read-only. Return 400 without `class_name` or a numeric `curriculum`.
- [ ] **Step 5: Run and see them pass.** Same command.
- [ ] **Step 6: Commit** with `feat(practice): catalog of the class's books with chapter pictures`.

### Task 4: Paper model (selection, settings, payload)

**Files:**
- Create: `lib/practice/paper.ts` and `lib/practice/paper.test.ts`.

**Interfaces:**
- Consumes: `questionCountChoices` (`lib/quiz-builder.ts`); the FlowForm payload field names (FlowForm `:1009-1031`, `lib/assessment-generation.ts:1371-1391`).
- Produces:
  - `type Style = 'practice' | 'exam'`
  - `type Answers = 'mcq' | 'longform' | 'mixed' | 'interactive' | 'study_mixed'`
  - `type Difficulty = 'beginner' | 'average' | 'intermediate' | 'advanced'`
  - `type Timer = 'ai' | 15 | 30 | 45 | 60`
  - `type PaperSettings = { style: Style; count: number; answers: Answers; difficulty: Difficulty; timer: Timer }`
  - `DEFAULT_SETTINGS: PaperSettings`, which is `{style:'practice',count:10,answers:'mcq',difficulty:'average',timer:'ai'}`
  - `withStyle(s: PaperSettings, style: Style, remembered?: PaperSettings): PaperSettings`. Exam clamps count to 5 or 10 (10 stays 10, 20 and 40 become 10). Going back to practice restores `remembered.count` and `remembered.answers`.
  - `type PaperLine = { bookId: number; subject: string; chapterId: number; chapterName: string; art: string|null; parts: { id: number; name: string }[] | 'whole'; partCount: number }`
  - `type Paper = { lines: PaperLine[]; settings: PaperSettings }`. One subject per paper: adding a chapter from another subject replaces the lines.
  - `partsLine(line: PaperLine): string` gives 'Whole chapter', or '2 of 4 parts' when parts are picked. For `partCount === 0` it is always 'Whole chapter'.
  - `addChapter(p: Paper, line: PaperLine): { paper: Paper; replacedSubject: string | null }`
  - `buildPayload(p: Paper, ctx: { userId: string; classChoice: ClassChoice; curriculumSlug: string; aiModel: string }): Record<string, unknown>`

- [ ] **Step 1: Write the failing tests:**
  - `withStyle(DEFAULT_SETTINGS,'exam').count === 10`
  - `withStyle({...DEFAULT_SETTINGS,count:40},'exam').count === 10`
  - `withStyle(examSettings,'practice',{...DEFAULT_SETTINGS,count:40,answers:'interactive'})` restores 40 and 'interactive'.
  - `partsLine` returns 'Whole chapter' for `parts:'whole'` and for `partCount:0`, and '2 of 4 parts' for 2 picked of 4.
  - `addChapter` with a second subject returns `replacedSubject` set to the first subject.
  - `buildPayload` with one whole chapter gives exactly these fields:
    - `{ style:'Test Style (Textbooks)', questionType:'mcq', difficultyLevel:'average', count:10, customTime:null, textbook_id:<id>, topic_ids:[<chapterId>], subtopic_ids:[], topics:[<chapterName>], subject:<subject>, curriculum:<slug>, class_name:<className>, className:<className>, grade:<number from deriveGradeFromClassName>, user_id, aiModel }`
  - In exam style: `style:'Exam Style (Past Papers)'`, and `questionType` is absent.
  - With picked parts: `subtopic_ids` is the picked ids.
  - With timer 30: `customTime:30`.
- [ ] **Step 2: Run and see it fail.** `npx vitest run lib/practice/paper.test.ts --exclude ".superpowers/**"`
- [ ] **Step 3: Implement** `lib/practice/paper.ts`.
- [ ] **Step 4: Run and see it pass.** Same command.
- [ ] **Step 5: Commit** with `feat(practice): paper model and generation payload`.

### Task 5: One generation runner for FlowForm and Practice

**Files:**
- Create: `lib/practice/generate.ts` and `lib/practice/generate.test.ts`.
- Modify: `components/FlowForm.tsx:1033-1062`. Replace the inline async-job, fetch and top-up block with a call to `runGeneration`. Everything else stays the same.

**Interfaces:**
- Consumes: `createAiJob`, `triggerAiJobExecution` and `waitForAiJob` (as imported in FlowForm); `fetchAssessment` (`lib/assessment-request.ts`); `isPaymentRequiredResponse`; `completeShortQuiz` (`lib/quiz-top-up.ts`).
- Produces:
  - `class PaymentRequiredError extends Error {}`
  - `runGeneration(payload: Record<string, unknown>, opts: { signal: AbortSignal; onTopUp?: (n: number) => void }): Promise<any>`. It resolves to the finished quiz object. It throws `PaymentRequiredError` on 402 or payment-required. It throws `Error(message)` on other failures, and 'Server returned an empty response. Please try again.' on an empty body.

- [ ] **Step 1: Write the failing tests** with `vi.stubGlobal('fetch', …)` and the async-jobs flag off:
  - 200 with a quiz resolves to that quiz.
  - 402 rejects with `PaymentRequiredError`.
  - An empty body rejects with the empty-response message.
  - 500 `{error:'x'}` rejects with 'x'.
- [ ] **Step 2: Run and see it fail.** `npx vitest run lib/practice/generate.test.ts --exclude ".superpowers/**"`
- [ ] **Step 3: Implement** the runner and switch FlowForm to it. FlowForm keeps its own `setShowSubscribeCta` and `handlePaymentRequired` in a `catch (e) { if (e instanceof PaymentRequiredError) … }`.
- [ ] **Step 4: Run and see it pass,** plus the generation tests. `npx vitest run lib/practice app/api/generate-assessment lib/quiz-top-up.test.ts lib/generation-progress.test.ts --exclude ".superpowers/**"`
- [ ] **Step 5: Commit** with `refactor(quiz): one generation runner shared by FlowForm and Practice`.

### Task 6: Practice page, syllabus way (subjects, chapters, parts, paper, Create)

**Files:**
- Create: `components/practice/PracticeBuilder.tsx` (page body), `SubjectBar.tsx` (chips plus the All subjects picker), `ChapterGrid.tsx` (tiles plus the parts row), `Paper.tsx` (lines, option rows, the fixed Create box) and `practice.css`.
- CSS: port the styles from `.superpowers/home-v6/practice.css`, `paper.css` and `tiles.css`, renamed under a `.pb-` prefix.
- Create: `lib/hooks/usePracticeCatalog.ts`.
- Modify: `app/(studio)/practice/page.tsx`. Students render `PracticeBuilder`; `PracticeHub` is no longer used by students.
- Modify: `components/issue-22-practice-mobile-fold.test.ts` to assert the new markup's phone paper bar class (`pb-paperbar`).
- Test: `lib/hooks/usePracticeCatalog.test.ts`, covering the pure merge function `mergeStates`.

**Interfaces:**
- Consumes:
  - `useActiveClass` (Task 2);
  - `GET /api/practice/catalog` (Task 3);
  - `GET /api/subtopics?topic_id&textbook_id` (existing, loaded when a chapter opens);
  - `GET /api/studylab/gap-map?user_id` → `buildRack` → `chapterTileLabel` (`components/studylab/gapmap/model.ts:37`), for states;
  - Paper model (Task 4) and `runGeneration` (Task 5);
  - `progressFor(elapsed, typical)` and `typicalGenerationTime` (`lib/generation-progress`), for the writing bar.
- Produces:
  - `mergeStates(books: PracticeBook[], trays: RackTray[]): (PracticeBook & { chapters: (PracticeChapter & { label: TileLabel | null; gap: boolean })[] })[]`
  - URL prefill read by `PracticeBuilder`: `?chapter=<topicId>&textbook=<bookId>` puts that chapter on the paper and opens its parts; `?mix=<subject>` puts up to 5 of that subject's gaps on the paper; `?way=type|notes|past|class` selects the way in.
  - Tour anchors: `data-tour="practice-build"` (syllabus panel), `practice-custom` (Type a topic tab), `practice-modes` (Past papers and Class work tabs).

- [ ] **Step 1: Write the failing test** for `mergeStates`. A chapter with a gap tray entry gets `label.tone==='gap'` and `gap:true`. An untested chapter gets `label:null`.
- [ ] **Step 2: Run and see it fail.** `npx vitest run lib/hooks/usePracticeCatalog.test.ts --exclude ".superpowers/**"`
- [ ] **Step 3: Implement the hook and the components,** matching the mockup at 1707×960, 1440×900 and 390×844.
  - Subject chips show the 3 subjects with the most results first, then "All subjects · N", which opens a grouped picker with search.
  - "Gaps first" and "Mix my gaps".
  - The parts row opens under the tapped tile's row, with "Whole chapter" plus part tick boxes.
  - The paper's option rows match the spec copy.
  - Create, Writing…, Ready and Start quiz sit in one box. Start quiz writes `sessionStorage.currentAssessment` and does `router.push('/assessment')`, as FlowForm does.
  - On `PaymentRequiredError`, call `handlePaymentRequired('assessment')` from `useSubscription`.
- [ ] **Step 4: Run and see it pass,** plus `npx vitest run components/issue-22-practice-mobile-fold.test.ts lib/product-tour.test.ts lib/palette-escapes.test.ts lib/type-scale.test.ts --exclude ".superpowers/**"`.
- [ ] **Step 5: Check it in the browser** against the dev server at localhost:3000, signed in as Kana through `/?auth=login` with playwright-core and installed Chrome, never the Playwright MCP browser.
  - Screenshot `/practice` at 1707×960 and 390×844 into `.superpowers/redesign-shots/build/`.
  - Compare side by side with `.superpowers/redesign-shots/v6/p-1707-idle.png`.
  - Measure Create's box in the idle, writing and ready states (identical rects).
  - Generate one real 10-question quiz on one chapter and confirm `/assessment` opens.
- [ ] **Step 6: Commit** with `feat(practice): the on-page builder, from my syllabus`.

### Task 7: Practice, the other ways in

**Files:**
- Create: `components/practice/TypeTopic.tsx`, `NotesOrPdf.tsx`, `PastPapers.tsx` and `ClassWork.tsx`.
- Modify: `components/practice/PracticeBuilder.tsx` to add the tabs.
- Test: `lib/practice/paper.test.ts`, extended for custom papers.

**Interfaces:**
- Consumes:
  - `/api/quiz-topic/match` and `/api/quiz-topic/scope`, plus `normalizeTopic`, `isUsableTopic`, `normalizeNotes` and `NOTES_MIN_LENGTH` (`lib/quiz-topic.ts`);
  - `/api/extract-pdf`;
  - `ExamPrepForm` (render it inside the middle area unchanged for now; it keeps its own submit);
  - `/api/assignments/student?student_id&student_email` (start a quiz with `/assessment?assignment=<id>`).
- Produces: `buildPayload` accepts `paper.custom?: { kind: 'topic'|'notes'|'pdf'; topic?: string; scope?: QuizScope; notes?: string; pdf?: { filename: string; text: string; figures: unknown[] }; prompt?: string }` and emits FlowForm's custom fields: `subjectDomainHint`, `sourceText`, `sourceName`, `sourceKind`, `sourceFigures`, plus the PDF trimmed at `PDF_TEXT_MAX_CHARS`.

- [ ] **Step 1: Write the failing tests.** A custom notes paper gives `sourceText` equal to the normalised notes and `sourceName` equal to `scope.topic` or 'My notes'. A PDF paper gives `sourceKind:'pdf'` and prefixes "Focus: …" when there's a prompt.
- [ ] **Step 2: Run and see it fail.** `npx vitest run lib/practice/paper.test.ts --exclude ".superpowers/**"`
- [ ] **Step 3: Implement the four panels.**
  - The paper stays on the right for each.
  - For Class work, the paper shows the picked assignment and the fixed box says "Start".
- [ ] **Step 4: Run and see it pass,** then check in the browser as in Task 6 Step 5. Cover a typed topic with a match, 120+ characters of pasted notes, and a class assignment opening.
- [ ] **Step 5: Commit** with `feat(practice): typed topics, notes and PDFs, past papers and class work`.

### Task 8: The class picker on Practice

**Files:**
- Create: `components/practice/ClassPicker.tsx`. Port the styles from `.superpowers/home-v6/classes.css`.
- Modify: `components/practice/PracticeBuilder.tsx`. The header class button opens it.

**Interfaces:**
- Consumes: `useActiveClass`, `curriculumOptions`, `classLabel` (Task 2); `/api/classes?country=` (existing).
- Produces: none for later tasks.

- [ ] **Step 1: Implement the picker.**
  - Curriculum cards for the country, then grades grouped Primary/Secondary (Nigeria: P, JSS, SS), with the book count of the picked grade.
  - "Just for this quiz" calls `borrow()`. "Make it my class" calls `makeMine()`.
  - A 6-second note with Undo appears at the top of the grid, not over the subject chips.
- [ ] **Step 2: Check it in the browser.**
  - Switch to REB Grade 10, see its books, then Undo.
  - Borrow Grade 12, reload, and see the class return to the saved one (sessionStorage persists per tab, so test it in a new tab).
  - Screenshot into `.superpowers/redesign-shots/build/`.
- [ ] **Step 3: Commit** with `feat(practice): pick grade and curriculum, for one quiz or as my class`.

### Task 9: Profile API saves class and curriculum, and returns the whole user

**Files:**
- Modify: `app/api/auth/update-profile/route.ts`, `components/AuthProvider.tsx:13-31` (add `curriculum?: number | null`) and `lib/auth-user.ts` (`mapAuthUser` maps `curriculum`).
- Test: `app/api/auth/update-profile/route.test.ts`.

**Interfaces:**
- Produces:
  - `POST /api/auth/update-profile` accepts `curriculum` (0, 1 or 2; anything else gives 400) and `class` (normalised with `normalizeClassName`).
  - The response `user` is built with `mapAuthUser`, so `gender`, `avatarUrl`, `profileComplete` and `curriculum` survive a save.
  - A changed `email` needs `currentPassword` to match, or the route returns 403 `{error:'Enter your current password to change your email.'}`.

- [ ] **Step 1: Write the failing tests.**
  - A save with `{curriculum:1, class:'Grade1'}` writes `curriculum=1, class='Grade 1'` and returns a user whose `gender` equals the stored value.
  - `curriculum:7` gives 400.
  - An email change without `currentPassword` gives 403.
  - When the update fails with `42703` (column missing), the route retries without `curriculum` and still saves the rest.
- [ ] **Step 2: Run and see it fail.** `npx vitest run app/api/auth/update-profile --exclude ".superpowers/**"`
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see it pass.** Same command.
- [ ] **Step 5: Commit** with `feat(profile): save class and curriculum; keep the whole user after a save; email changes need the password`.

### Task 10: The new student Settings

**Files:**
- Create: `components/settings/StudentSettings.tsx` (section list plus page), `ProfileSection.tsx`, `ClassSection.tsx`, `StudySection.tsx`, `AppearanceSection.tsx`, `AccessibilitySection.tsx`, `HelpSection.tsx`, `SubscriptionSection.tsx`, `PasswordSection.tsx` and `settings.css`. Port the styles from `.superpowers/settings-v1/settings.css`.
- Modify: `app/(studio)/settings/page.tsx`. Students get `StudentSettings`; teachers keep `SettingsForm`.
- Modify: `components/studio/MobileNav.tsx`. Settings is reachable on phones from the account menu, as the mockup shows.
- Test: `components/settings/settings-copy.test.ts`. This is a source-string test that the section headings exist, in order: Profile, Class, Study, Appearance, Accessibility, Help, Subscription, Password, Sign out.

**Interfaces:**
- Consumes:
  - `updateProfile` (Task 9) and `useActiveClass` (Task 2);
  - `/api/user/avatar`;
  - `lib/a11y-preferences.ts`, `ThemeProvider`, `resetTour` and `useSubscription`;
  - focus from `lib/onboarding.ts` (it stays on the device; note this in the UI copy only if the mockup did).

- [ ] **Step 1: Write the failing copy test.**
- [ ] **Step 2: Run and see it fail.** `npx vitest run components/settings --exclude ".superpowers/**"`
- [ ] **Step 3: Implement.**
  - Toggles save at once and show "Saved".
  - Name and password each have their own Save in a fixed spot.
  - Email is read-only.
  - The Class section uses the same picker parts as Task 8, without "Just for this quiz".
- [ ] **Step 4: Run and see it pass,** plus `lib/palette-escapes.test.ts lib/type-scale.test.ts components/issue-15-profile-class.test.ts`.
- [ ] **Step 5: Check it in the browser as Kana, without saving a password or a photo.**
  - Toggle the theme and reduced motion, and see them apply.
  - Change class only after the owner has applied the migration. Before that, check that the 42703 path keeps the rest of the save.
- [ ] **Step 6: Commit** with `feat(settings): the new student Settings with Class`.

### Task 11: Home, four blocks

**Files:**
- Modify: `components/studio/StudioHome.tsx` (rewrite the student body). Create `components/studio/home/ResumeCard.tsx`, `CreateCard.tsx`, `WaitingFor.tsx`, `RecentQuizzes.tsx` and `home.css`, porting styles from `.superpowers/home-v6/home.css`.
- Create: `lib/home/next-up.ts` and `lib/home/next-up.test.ts`.
- Modify: `components/issue-31-loading-totals.test.ts` and `components/issue-25-dashboard-text-layout.test.ts` for the new loading copy and markup.

**Interfaces:**
- Consumes:
  - `useStudentDashboard` (recent assessments, classroom counts, paused quiz);
  - `/api/studylab/persona` (gaps) and `/api/next-step`;
  - `/api/recall/summary` at git HEAD (`due_today`);
  - Practice URL prefill (Task 6).
- Produces:
  - `pickResume(input: { paused: PausedAssessmentState | null; homework: { id: string; title: string; dueAt: string }[]; recallDue: number; gaps: { topicId: number; textbookId: number; name: string; subject: string; art: string|null; score: number }[]; now: Date }): ResumeItem | null`
    - `ResumeItem` is a `kind` of 'paused' | 'homework' | 'recall' | 'gap' plus display fields and `href`.
    - Order: paused, then homework due within 48 h, then recall > 0, then the lowest gap.
  - `pickSuggestions(recent, gaps): Suggestion[]`, at most 3: retake the lowest recent score, quiz the weakest gap, mix the subject with the most gaps. Each has an `href` into `/practice?…`.

- [ ] **Step 1: Write the failing tests.**
  - Paused beats homework.
  - Homework due in 72 h loses to recall due.
  - No data gives `null`.
  - The suggestion hrefs equal `/practice?chapter=<id>&textbook=<id>` and `/practice?mix=Biology`.
- [ ] **Step 2: Run and see it fail.** `npx vitest run lib/home/next-up.test.ts --exclude ".superpowers/**"`
- [ ] **Step 3: Implement the four blocks.**
  - Keep `data-tour="hero-cta"` on the Create card's button. It is the home tour's first step.
  - Keep the "Loading recent quizzes" and "Loading progress summary" live-region copy, or update issue-31 to the new copy.
- [ ] **Step 4: Run and see it pass,** plus `lib/product-tour.test.ts lib/issue-19-single-tour.test.ts components/issue-31-loading-totals.test.ts components/issue-25-dashboard-text-layout.test.ts lib/study-loop.test.ts`.
- [ ] **Step 5: Check it in the browser as Kana** at 1707, 1440 and 390, compared side by side with `.superpowers/redesign-shots/practice-v5/h-today-1707.png`. Click a suggestion and land in Practice with the chapter on the paper.
- [ ] **Step 6: Commit** with `feat(home): resume, create, waiting and recent`.

### Task 12: Gap Maps follows the saved class

**Files:**
- Modify: `components/studylab/GapMap.tsx` (pass the class books into the 'all' view) and `components/studylab/gapmap/Home.tsx` (the "You also have results from …" line).
- Modify: `components/studylab/gapmap/model.ts` (add the split).
- Test: `components/studylab/gapmap/model.test.ts`.

**Interfaces:**
- Consumes: `useActiveClass().saved`, and `GET /api/practice/catalog` for the class's book ids.
- Produces: `splitByClass(trays: RackTray[], classBookIds: Set<number>): { mine: RackTray[]; other: { label: string; count: number }[] }`. 'Last quiz' still uses `quizView` on all trays.

- [ ] **Step 1: Write the failing test.** Trays for books 10 and 99 with the class books {10} give `mine` = the book-10 tray and `other` with one entry.
- [ ] **Step 2: Run and see it fail.** `npx vitest run components/studylab/gapmap/model.test.ts --exclude ".superpowers/**"`
- [ ] **Step 3: Implement.**
  - The 'all' view shows `mine`.
  - The line reads "You also have results from {label} · View". View shows the other trays in a read-only state until "Back to my class".
- [ ] **Step 4: Run and see it pass,** plus `lib/studylab/rack.test.ts tests/learnspace/gap-map-return.test.ts app/api/studylab/gap-map/route.test.ts`.
- [ ] **Step 5: Commit** with `feat(gap-maps): all subjects follows the saved class`.

### Task 13: Smooth page moves

**Files:**
- Create: `types/react-view-transition.d.ts`, declaring `ViewTransition` on `'react'` (the repo pins `@types/react` 18.3).
- Modify: `components/studio/SideNav.tsx` and `components/studio/MobileNav.tsx`. **Add Recall to the student menu** between Gap Maps and Progress (owner, 2026-12-08: "it has to be added to the sidebar as well"). Use the mockup's envelope icon. The phone nav moves from `grid-cols-6` to `grid-cols-7`; update `components/issue-23-mobile-nav-labels.test.ts`.
- Modify: `components/studio/AppShell.tsx` (wrap `<main>` children in `<ViewTransition>`), `components/studio/SideNav.tsx` (`<Link transitionTypes={[dir]}>`, where dir is 'nav-down' or 'nav-up' by menu index), `app/globals.css` (the `::view-transition-*` rules), `components/studio/home/CreateCard.tsx` and `components/practice/Paper.tsx` (`<ViewTransition name="quiz-paper">`).
- Test: `lib/nav-direction.test.ts` for `navDirection(from: string, to: string): 'nav-down' | 'nav-up' | 'none'`.

**Interfaces:**
- Produces: `navDirection` in `lib/nav-direction.ts`, using the SideNav order Home, Practice, LearnSpace, Gap Maps, Recall, Progress, Classes, Settings.

- [ ] **Step 1: Write the failing test.**
  - `navDirection('/dashboard','/practice')` is 'nav-down'.
  - `navDirection('/progress','/dashboard')` is 'nav-up'.
  - An unknown route gives 'none'.
- [ ] **Step 2: Run and see it fail.** `npx vitest run lib/nav-direction.test.ts --exclude ".superpowers/**"`
- [ ] **Step 3: Implement,** following the Next 16 view-transitions guide.
  - Old content: opacity 1 → 0 with a 6px move in the direction of travel.
  - New content: from 8px offset to 0. Each takes 220 ms with `cubic-bezier(.2,.8,.2,1)`.
  - Reduced motion (OS or `html[data-a11y-motion="reduced"]`): opacity only, 120 ms.
- [ ] **Step 4: Run and see it pass,** then check in the browser:
  - Make filmstrips of Home → Practice through a suggestion, and Practice → Gap Maps from the sidebar.
  - With CDP CPU throttling at 4x, record the longest frame.
  - Back and Forward replay the move.
- [ ] **Step 5: Commit** with `feat(shell): calm page moves; the quiz paper carries from Home to Practice`.

### Task 13b: Ask every student for their class and curriculum (owner, 2026-12-08)

Owner, verbatim: "make sure users are prompted to choose their class and curriculum so the changes take effect on their accounts and theyre not confused". All 973 existing users have `users.curriculum = NULL`.

**Files:**
- Create: `components/studio/ClassPrompt.tsx` and `lib/class-prompt.ts`, plus `lib/class-prompt.test.ts`.
- Modify: `components/studio/AppShell.tsx` (mount it for students only).

**Interfaces:**
- Consumes: `ClassPicker` in `mode="settings"` (Task 8), `useActiveClass` (`saved`, `makeMine`) and `defaultClassFor` (Task 2).
- Produces: `shouldPromptForClass(user: { role?: string; curriculum?: number | null } | null, snoozedUntil: number | null, now: number): boolean`. It returns true for a student with `curriculum == null` who isn't snoozed.

**Behaviour:**
- Once per session, a friendly overlay appears in the Kana first-visit style: Kana plus one line, "Pick your class so I can show your books." The class is preselected from `defaultClassFor`, so confirming is one tap.
- "Save my class" calls `makeMine` and closes the overlay.
- "Not now" snoozes it until the next session (sessionStorage).
- It shows before any product tour and never on top of one.
- It never shows for teachers, or once `curriculum` is set.

**Steps:**
- [ ] Write a failing test for `shouldPromptForClass`. It's true for a student with null curriculum, false for a teacher, false when the curriculum is set, and false while snoozed.
- [ ] Run it and see it fail. Implement. Run it and see it pass.
- [ ] Check in the browser as the test student. Use stubbed saves, or set the profile back afterwards. Screenshots go to `t13b-*.png`.
- [ ] Commit with `feat(class): ask each student once for their class and curriculum`.

### Task 14: Whole-branch check

**Files:**
- Modify: `lib/product-tour.ts`. Rewrite the home and practice tour copy for the new pages, keeping the anchor ids.

- [ ] **Step 1: Run the full suite.** `npx vitest run --exclude ".superpowers/**"`, then `npx tsc --noEmit`. Expected: everything passes, apart from failures known before this branch (list them).
- [ ] **Step 2: Production build.** Run `npm run build`, then `npx next start -p 3005`. Sign in as Kana and walk through: Home, a suggestion, Practice, Create, Start quiz, finish, Results, Gap Maps, Settings. Screenshot each into `.superpowers/redesign-shots/build/prod/`. Stop the server by the node PID on port 3005 (`Get-NetTCPConnection -LocalPort 3005`), not with TaskStop.
- [ ] **Step 3: Teacher check.** Sign in as a teacher test account, if the owner provides one, or read the code paths. The TeacherDashboard FlowForm still builds a draft through `runGeneration`.
- [ ] **Step 4: Commit** with `chore: tour copy for the new Home and Practice`. Report to the owner. Pushing waits for "push it". Applying the migration waits for "yes".
