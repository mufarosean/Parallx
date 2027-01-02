# Study: rework it into what it was meant to be

**His words, 2026-11-16:** "I want us to focus on the study extension."
"The vision for it was that a person could drop files on any topic and
be able to generate content and study and learn a topic. Think of google
notebooks, but better. Except, it is currently unusable, my attempts at
using it when studying for exam 7 showed big issues." Earlier the same
session: "study is another thing that we need to rework."

**What the record holds** (found 2026-11-16 by reading his cloud session
of 2026-10-12, which quotes his local session of 2026-10-10; that local
session itself cannot be reached from the cloud, and his message in it is
cut off mid-sentence in the quote):

- 2026-10-10, three days after Study was built: "We built the study
  extention, but I think that was a watse of time, it does not work. what
  we do instead is build a canvas database of conceptual questions where
  we track which part of the syllabus the relate to, the apper, and we
  also track the number of times I attempt the conceptual quetsion, and
  the number of times, I go t it corretc, and when reuslt last time. This
  would allow me to discuss actively with Ai as I get things wrong, and
  the Ai can thinka nd know hwo to help me best, using tools to pullr
  eosurces and all. This is teh vision I had for study. Study was
  suppsoed to" (cut off there).
- What he used in its place, and still does: a canvas database, "Exam 7
  Conceptual Questions" (296 questions, 90 flagged as his confusion
  points, each with a model answer or a source), and a chat skill,
  `/concept-quiz`, that asks, grades against the model answer, records
  attempts, correct and last result on the row, and talks it through
  when he is wrong. Built 2026-10-10 to 12. The note left with it said
  not to touch Study without his say, and that his verdict on the quiz
  was owed.
- From his sessions of 2026-10-22 to 27 (`IMPROVEMENTS_2026-10-29`, item
  7): mark a question to come back to; Previous without undoing; a list
  of study notes he can tell the AI to add to, for making cards later;
  quiz answers that are lists.
- Related and unbuilt: the Lesson Builder brief (material turned into
  lessons), which he called "what I actually need" on 2026-09-05.

**Not in the record:** what exactly went wrong when he used Study for
Exam 7. "It does not work" and "big issues" are all there is; the
specifics were either in the cut-off message or said nowhere. To be
asked, not guessed.

**What exists** (`ext/study`, about 10,000 lines, built 2026-10-07 to the
brief in `docs/STUDY_MODES_BRIEF.md` and `docs/STUDY_BUILD_SPEC.md`): it
writes multiple-choice, typed and essay questions from a PDF or his own
bank, anchors each to its page, checks each before keeping it, grades
answers against the text, keeps mastery per concept and draws weak
spots. Its own pane, its own sidebar, its own route to the model.

**Claude's reading, for him to correct, nothing agreed:** what he built
to replace Study is the opposite shape. Study is a machine that writes
questions and scores answers in a pane of its own; what worked for him
is his material, a record of what he knows, and a conversation with the
AI over both. That is also what Google's NotebookLM is at its core:
sources in, a grounded conversation, and study forms made from the
sources on request. So the rework may be less "fix the quiz" and more
"Study is the notebook": the files, what was made from them, what he got
right and wrong, and the chat as the tutor that reads all three. Not
checked against Study's code yet.

**Assessed 2026-11-16** by an agent that used it in the built app as a
newcomer and read its code. No model runs in the cloud, so the app ran
against a scripted one: what is marked "his model" below is read or
counted, not timed on his machine. Study's own probe passed (0 failures),
which is the point: every flow works, and it is still unusable.

Why it could not be used, most likely first:

- Nothing can be answered until all 20 questions exist, and making them
  is about 60 model calls one at a time when nothing is dropped, 108
  when checks drop some (one call to map the chapter, one per concept to
  write, one support check per question, three distractor checks per
  multiple-choice question). At 10 seconds a call that is 10 to 18
  minutes before the first question; at 40 seconds, 40 to 72 minutes.
  The first question exists after 6 or 7 calls and is not shown. Stop at
  "6 of 20 ready" says "Stopped before any question was ready". (Seen in
  the app; the minutes need his model.)
- One unreadable answer from the model on the chapter's first call marks
  the chapter as mapped with no concepts, for good: "No questions could
  be made", and no further call is ever made for it. The only way back
  is to remove the material. (Seen in the app.)
- Every call carried a token cap that counts the thinking, the cap the
  house rule forbids because a thinking model then answers cut-off JSON,
  which feeds the two above. (Read in the code; the effect needs his
  model.) **Removed 2026-11-16**, on his word: "why do we cap the
  thinking? We shouldn't. I have said this again and again and again.
  Why does an extension put a thinking restraint on the model. Why are
  we rebuilding the harness there?" Why it was there: Study was built on
  2026-10-07, before Act broke on the same mistake and the rule was
  written; nobody went back over what was already built, and the rule
  was a sentence that nothing checked. Now a test checks it
  (`tests/unit/modelCapCompliance.test.ts`): no extension and no
  built-in tool may set a token cap or a thinking budget, except to pass
  on a limit the user set. Study was the only one that did. Still there,
  and part of the rework: Study keeps its own call to the model
  (`stChat`), with its own context size chosen call by call, its own
  temperatures and its own thinking switch. That is the harness built a
  second time; it should ask the core for a model answer and leave the
  rest to the core.
- The context size asked for changes on about half the calls, and a
  change makes Ollama load the model again. (Counted in the app; the
  cost needs his model.)
- It is a quiz machine and not a notebook: no asking the sources a
  question, no talking to the AI inside a session (Explain is one shot),
  no summary, guide or notes of his own.
- Sources are PDFs already in the workspace, or canvas pages. A .md,
  .txt or .docx is never offered; there is no drop and no file dialog.
- He cannot correct it: no editing a question, no overruling the grader,
  no Previous, no mark to return to. A failed grade discards the answer.
- The chat sees only concept titles and counts, not the question, his
  answer or the model answer. History is in Study's own database file;
  his 296-question canvas database cannot feed it.
- A 20-question session on a short chapter asks the same few concepts
  three ways, with the concept's name printed above each question.
- Smaller: Enter after Explain runs Explain again; each failed start
  leaves an empty session and a tab; Escape does not close the setup
  sheet; a half-typed answer is lost when the tab closes.

Worth keeping: the quote found on its page and Show Source beside the
question; marking an essay point by point; mastery per concept and the
weak-spot draw; import of past-exam questions and the examiner's report;
resuming at the same question after a restart; turning off and on
cleanly.

Not assessed: the quality of the questions and the fairness of the
grading with his models, real timings, the numeric check, Windows.

**Proposed by Claude, nothing agreed.** Two things are wrong and they
are separate. One is mechanical (the wait, the chapter that dies, the
cap, the reloads) and is why it "does not work". The other is the shape
(a closed quiz machine) and is why, even working, it is not what he
meant. What he built in its place has no wait because its questions were
made beforehand and checked once. So: making questions and studying them
come apart. A bank is built from the sources in the background, or
overnight on his machine, and shown as it grows; a session draws from
what is ready and starts at once. Then the notebook: any file dropped
in, the chat as the tutor inside a session and able to read the
question, his answer and the model answer, his own questions living in
it, and every question his to edit or overrule. First piece proposed: a
first question within a minute, and nothing that can kill a chapter;
without that, nothing else can be judged on his machine.

**Built 2026-11-16: Study made usable** (his ask: "can you run full
assessment and fixes, including ui and functionality"). An acceptance
probe was written first by an agent that did not build
(`tests/probes/study-usable-acceptance.mjs`, 59 checks, 52 failing on the
app as it was); four builders made it pass without editing it; Claude ran
it on the final code: 59 of 59, 0 page errors. Whole unit suite: 9,444
pass. All checked against a scripted model only: nothing here has run
against his models.

- Getting to a first question: the session opens on its first question
  (after about 6 model calls, not 60) and fills while he answers, with
  "N of M ready" and the time; Stop keeps what is ready; a garbled reply
  is asked again and no chapter can die; Auto leaves the context size to
  the core, so the model is not reloaded between calls; no model gives a
  message with Try Again and Open AI Settings, and no stray session.
- In a session: Enter after Explain moves on; Previous; mark to come
  back to, kept, with a Marked set in the sidebar; Mark as Right / Mark
  as Wrong over the grader, the concept following his verdict; Edit
  Question…; a failed grade keeps the answer, with Grade Again; a
  half-typed answer survives closing; Escape closes setup; the concept's
  name hidden until answered; no two questions in a row on one concept;
  Weak Spots in the sidebar.
- The card: every text at 4.5:1 or more (hints and his graded answer
  were 2.8:1, now 8.9:1); one reading measure of about 70 characters;
  after answering, the verdict is the largest thing; Next stays in one
  place; raw values in Study's styles replaced by tokens.
- Sources: `.md`, `.markdown` and `.txt` are material (headings become
  chapters); Study This Document… on them; Show Source scrolls to the
  passage (a core fix: the text editor now scrolls to a revealed
  passage, for every tool).
- The chat: `study_results` and `study_weak_spots` give the question, his
  answer, the right answer, the points missed and the quote; Discuss in
  Chat (key D) stages all of it in the chat with the source attached,
  for him to send.
- Core, generic: text and code editors show tools' `editor/title`
  entries (a More Actions button in their status line, only when some
  tool has one); `when` clauses can read the pane's own file.

Reviewed after the build by agents that did not write it. Modularity:
no breach; the authoring guide was not updated for the new editor
actions (fixed), and Show Editor Actions did nothing silently (fixed).
Correctness: six defects, five reproduced and fixed with a failing test
first: a genuinely empty chapter asked again on every start; one
unreadable chunk making a long chapter re-read in full with duplicate
concepts; an edited notes file moving concepts into the wrong chapters;
a restart mid-making leaving a short session with no way on (now Make
the Rest); feeding after Stop. One (Stop not sticking after a Refresh)
did not reproduce and was not changed.

Decided by Claude, for him to overrule: More Actions on text files sits
in the status line, since those editors have no toolbar; Discuss in
Chat stages the message and waits for him to send it; Auto lets the
core pick the context size (it may choose up to 65,536 for his model).

Left: the Study home page has no kit page header; the results screen's
bar and list disagree in their counts and its dividers vanish in light
mode; Discuss in Chat is not on the Previous view; Quiz This Selection
does not work in text editors; a page left out after two unreadable
starts is retried only when edited. Not done and not agreed: the
notebook shape (a bank built in the background or overnight, summaries,
guides, his own notes), for mock-ups and his pick.

**First thing on his machine:** open Study on a real chapter with his
model and see how long the first question takes, whether the questions
are good, and whether grading is fair. None of that can be judged here.

#### Study as the study system: learning, planning and tracking in one

**His words (2026-11-17, spelling corrected, shortened):** "I want us to
formalize the study extension into something substantive." Coaching
Actuaries "first gathered all the content", and "you could set an exam
date, set a start date, choose the days you want for the learn phase,
practice phase, choose the days you study and the ones you don't, and it
would help you come up with a plan. Since Exam 5 I have had to use other
vendors and have not had this. I believe Parallx can be that." With Rising
Fellow he would download the guides, summaries, the master problem
workbook and the cookbook and load them in, "then use what we already
have, with the study extension as a harness for the study campaign."

- How he studies: "The objective is to see the content as many times as
  possible." His spring sitting failed because he read files and forgot
  them, so with 6 or 7 weeks left he relearned everything and never
  learned "the mechanics of solving problems and pattern recognition in
  problem types". The fall sitting paired conceptual quizzes with the
  practice-problem campaign and "felt a lot calmer". Making Friday a rest
  day was "exactly what I needed"; plans that span weekends with no rest
  ended in reshuffling.
- What he used: Planner for what to study each day, canvas pages for
  notes, Flashcards for cards of sections, Worksheets for problems, the
  PDF editor to read, chat when stuck; flashcards and the conceptual quiz
  ported to a claude.ai artifact to do on the fly. "It is not inventing
  new notes surfaces or pdf surfaces." Think of the campaign dashboards,
  gamifying, tracking.
- Hours: 130 hours of work study time; a full day each sitting spent
  building the plan, counting work and personal hours toward 400 to 500;
  "very bad at tracking how much of that time I actually use". Mornings
  5:30 to 7:30 personal, 7:30 to 9:30 work; an evening hour budgeted
  (flashcards, conceptual questions, discussions) that he rarely keeps
  until the last 6 weeks. "Some days I study more, some less, so we need
  margin of error. Best case, worst case."
- Plans and rewards: a bare minimum plan that still reaches 400 hours, a
  standard plan above it, an ambitious one. "It isn't just about time. We
  have to somehow incentivize studying more. Going above and beyond.
  Currently all my studying has been motivated through will power and
  panic." "A legitimate XP structure, even for the chat discussions."
  Maybe only the standard plan is shown, with review items and questions
  suggested for extra XP, and extra work done unprompted rewarded too.
- Generic: "if I decided to learn more about GLMs (not tied to any exam),
  I would set my start date, end date, how many hours, what days, the
  location of sources and guides, the location of notes (maybe a
  database of notes). We generate a study plan. It automatically creates
  planner tasks, populates a dashboard." The practice problems may be
  the one part that stays exam-shaped. "Before we build anything we plan,
  design."
- Added the same day: "It is likely that I take the week before my exam
  fully off. Generally we are allowed to use the paid study time to get 4
  hours of study per day in the two weeks leading up to our exam. We can
  use a max of 20 hours a week. I will usually pair this with PTO for
  the secondary 20 hours, so my final week I am off from work and the
  week prior to that I am on half days. This has helped me a ton. I
  generally aim for two hours each day otherwise for the work study
  time. I also increase my hours in the last 6 to 8 weeks, including
  more studying in the evening. I want us to do a similar thing to the
  question campaign we did as well."

**What was read for it (2026-11-17).** The app, by an agent: Worksheets'
study program, Planner, Flashcards, Study, the dashboard, chat, canvas
databases, the PDF pane, the Exam 7 handoff. The vendors and the
research, by two agents. This session's network is the Parallx
environment's, so no vendor page, paper or product blog could be opened:
everything about them below is from search excerpts of the URLs named in
this session, and the bar is to be read again from the Default
environment before a surface is drawn.

- *Coaching Actuaries:* the planner (now CheckPoints) takes the exam
  date, study days and rest days and works backward; each lesson carries
  points for its time and its weight (50,000 per course); a daily goal;
  "recalculates instantly" on a missed day, a rest day studied or a goal
  beaten; Learn Pacing shows days left until the practice phase. It plans
  points, not hours, and records no time. Earned Level (0 to 10) moves
  only on scores of its generated practice exams. No badges or streaks.
  No Exam 7 course.
- *Rising Fellow (Exam 7):* video lessons, a guide per topic, summaries
  by paper, the Cookbook (75+ recipes), 500+ problems, past CAS problems
  in Excel, ProblemTrack (a macro workbook that builds quizzes and tracks
  self-graded scores by paper), 450+ cards, 3 practice exams. Everything
  is organised by syllabus paper. No planner: a free hours tracker (20
  weeks, 300+ hours, logged in quarter hours against a plan) and phase
  advice (review and practice from 6 weeks out, a first full exam 4
  weeks out). TIA redistributes missed tasks over study days;
  BattleActs gives hours per article.
- *Hours:* the CAS's own surveys say candidates report 250 to 345; "100
  hours per exam hour" is a rule of thumb in a CAS newsletter, not a CAS
  rule (about 400 for Exam 7).
- *Learning science:* retrieval beats rereading and learners do not feel
  it (Dunlosky 2013; Karpicke 2009); interleaving problem types took a
  4-month classroom trial from 38% to 61% (Rohrer 2020), the direct cure
  for "pattern recognition in problem types"; successive relearning (a
  correct recall in each of 3 to 4 spaced sessions) for concepts, with a
  smaller effect on procedures; worked example, then completion problem,
  then unaided problem, fading.
- *Motivation:* points and levels raise quantity, not mastery (Mekler
  2017); a badge and leaderboard course lowered exam scores (Hanus & Fox
  2015); effects fade after about 4 weeks; reward inputs that are
  learning (Fryer), not time; a broken streak lowers what follows
  (Silverman & Barasch 2023); range goals keep people going (Scott &
  Nowlis 2013); 2 skip days in a 7-day goal beat both a 5-day and a
  strict 7-day goal (Sharif & Shu 2017); a planned weekly lapse kept
  self-control (Coelho do Vale 2016), which is his Friday; fresh starts
  at week and month landmarks (Dai, Milkman & Riis 2014); positive
  feedback on competence raises intrinsic motivation where rewards lower
  it (Deci 1999); people underestimate how long work takes, even in
  their worst case (Buehler 1994).

**What exists (verified in the code 2026-11-17).** Most of a harness is
already built, in the wrong place and shaped to Exam 7:

- Worksheets holds a campaign (problems in N days, rest weekdays, pace,
  a daily draw spread across papers), an imported day-by-day plan (the
  Campaign tab: blocks of quizzes, exams and other tools' commands,
  done when the activity journal shows a line), the roster, XP (10 a
  problem with bonuses for an Easy rating and a full day, XP on each plan
  block, 300 a level, ten titles), 17 milestones (three of them for daily
  streaks), Cash Out at dollars per 100 XP, and an idle-aware study clock
  (`studyClock.ts`) that counts only time on Worksheets' own screens and
  is summed by day and by paper on its dashboard. Flashcards sums review
  time (capped at 60 s an answer) and Study keeps seconds per session.
  Nothing sums time across tools and nothing plans hours: a plan block's
  times only order the day.
- Planner: a route for other tools to make tasks (`planner.getRegistry`
  then `data.createTask`), used by none yet; the day-load badges
  Flashcards and Study feed.
- Flashcards: FSRS-6 per card, a review log with time taken, the
  `parallx:card-rated` event, `flashcards.addCards` and `studyTag`, a
  journal line when a session ends.
- Study: concepts with mastery, the question bank, sessions (a timer
  that is not idle-aware), `study_results` and `study_weak_spots` for the
  chat, the question-provider registry it reads, a weak-spots widget.
  It writes nothing to the journal.
- Missing: a named API for an extension to read the activity journal
  (it can reach the journal's `query` today only as a raw core service,
  `api.services.get`, which no extension does); one ledger of study time
  across tools; a plan or campaign seam other tools register into; any
  word from chat about which topic a conversation was on; a typed
  canvas-database API for extensions (today the raw canvas data service,
  or chat tools behind a permission prompt); any event from the PDF pane
  about pages read (the journal records only a PDF opened, viewed and
  closed).

**Worked out with him, 2026-11-17 (his spring 2027 plan, the first real
run of the arithmetic).** The sheet and the script that makes it are on
`exam7-campaign` in `campaign/spring-2027/` (every day, three plans,
running totals). What he settled in the discussion:

- The exam: the 2027 CAS window for Exams 5 to 9 is April 13 to 20; he
  sat on April 21 in 2026, the last day of that window, so the plan takes
  Tuesday April 20. Start December 7 if results are out, else January 4;
  Christmas week and New Year's week are off.
- Hours goal: "not 400, a more conservative estimate, closer to 500."
- His week: Monday to Thursday 5:30 to 7:30 personal and 7:30 to 9:30
  work; an evening hour, two in the last 8 weeks; Saturday and Sunday 4
  hours each; Friday off, for work study too.
- Work study: 130 hours; 2 a day Monday to Thursday, starting only when
  that can run unbroken to the final two weeks ("acceleration and
  momentum"), which is Thursday January 14; then 4 a day Monday to Friday
  for the last two weeks (20 a week), the first of them on half days with
  PTO, the last fully off at 8 hours a day.
- Phases, as passes over the whole syllabus: read only; read and notes;
  read with that chapter's problems and recipes; every problem mixed; the
  hard ones, with source review "somewhere in the middle toward the end";
  practice exams and mixed quizzes. Fixed day lists early, dynamic
  (quotas over what is left) from the middle to the end.
- Slack, his words: "a plan with no built-in contingencies is built to
  fail." Rest weekends between phases (Friday to Sunday: January 22,
  February 12, March 19), a rest Saturday April 3, a catch-up Thursday at
  the end of each phase, and a range of hours.
- The three plans differ only in personal hours; work study is the same
  in all. Floor 385 (mornings, 3-hour weekends, evenings only from the
  ramp), standard 486, stretch 557 (2-hour evenings, 5-hour weekends).
  Over 97 study days of 134.
- How he wants to see a plan: every day from start to end with its exact
  hours, and a summary of hours per day by number of days. Weeks alone
  hide too much.

**What it is for now (his words, 2026-12-16, found again 2027-01-02).** He
passed Exam 7. "I played around with an exam 7 plan because I only had
those files and info at the time. I have to sort out how to plan for exam 8
or 9, depending on what is offered in the spring. It will be a new one
workspace completely." So the phases, week and slack above are his way of
studying and carry over; the Exam 7 papers do not.

**Corrected by him, 2027-01-02.** The sitting starts Monday 4 January
(results were late): the December weeks are gone. "The recipes are
problems. So phase three is capturing the cookbook problems", the model
problems, a handful a chapter, "not the actually big workbook of practice
problems", which is met first in phase 4. All study material is to be in
Study before the plan is made, and the plan is not to be hardcoded: a file
he can load. "User should be able to set their phases, is that not what we
discussed?" It was (above, and piece 3 below); the rebuild of 31 December
gave every plan Study's own five instead. Not built: under discussion.

**The system, planned (2026-11-18).** His words on the drafts before it:
"No, lets not use dashboard. We want it to live in study. We are
essentially moving the tracking and planning to study extension." "Study
still also keeps the ability to generate questions and study." "Rethink.
Think system." Then: "plan it accordingly." This replaces Claude's
earlier proposals in this entry; the spring 2027 numbers above stand.

*What it is for.* What is known on exam day must cover what the exam
asks. Hours are the input; the stock that matters is what he knows of
each paper, which grows with every time he works the material and leaks
every day he does not. Study runs the loop that keeps it rising with the
time there is: a goal, a plan, the work (in Study and in the other
tools), a measure of what was done and what is known, a comparison, a
correction (catch-up, a replan, weak spots, extras). Each past failure
was a broken link of that loop: spring measured nothing, so the leak
went unseen; hours were never measured; the plan took a day by hand;
nothing corrected a plan but reshuffling; nothing fed back, so it ran on
willpower and panic.

*Four stocks:* time (personal, work study, PTO; a day unused is gone);
material (papers, their sources, the items made from them); knowledge
(his state on each item and paper); energy (rest and the range of plans
keep it, visible progress feeds it).

*Study is both halves, in one tool.* It keeps what it was built for:
sources in, questions made from them and anchored to their page,
sessions graded against the text, mastery by concept, weak spots,
Discuss in Chat. It adds the campaign: the plan, today, progress, hours,
and later rewards, taking over what Worksheets holds now. The other
tools are where the rest of the work is done (reading in the PDF editor,
notes on canvas, cards in Flashcards, problems in Worksheets, chat,
tasks in Planner); Study sends him into them and counts what was done.
No dashboard: Study's own views.

*Subject and campaign.* A subject (Exam 7, GLMs) holds the papers, the
items and the notes, and outlives a sitting. A campaign is one stretch of
time over a subject (spring 2027): its dates, week, phases and days. A
retake is a new campaign on the same subject, with what he knows carried
over.

*Two records, which everything else is read from.*

- Item state: an item is anything he can be tested on, tied to a paper
  and the page it came from: a conceptual question (Study's), a problem
  (Worksheets), a card (Flashcards), and, for the reading phases, a
  section of a guide. Each keeps its latest result where it lives.
  Study's own items keep attempts, correct, last result and last date on
  their row, the shape of his 296-question database. Progress and memory
  are read from item state.
- The work log: one row per stretch of work, not per card (a row per
  review would be some 10,000 rows a campaign, each a page): when, how
  long, which paper, which tool, what kind, how many items, how it went,
  confirmed or not, and whether it came from the app, his hand or the
  artifact. Hours, the plan against what was done, and later rewards are
  read from the work log.

*Where the data lives: canvas databases Study creates and reads, visible
and editable, kept when Study is off.*

| Database | Belongs to | One row per | Holds |
|---|---|---|---|
| Papers | subject | paper | order, weight (exam points), sources, guide pages, card tag, problem paper; counts by kind and colour, last worked (Study's) |
| Items | subject | Study's question | question, model answer, kind, paper, source and page, origin, marked, confusion point, attempts, correct, last result, last date |
| Notes | subject | note | his database, with a Paper relation |
| Campaign | campaign | campaign | subject, exam date, start, hours goal, account rules |
| Week | campaign | block | weekday, start, end, account, floor / standard / stretch hours, the dates it holds |
| Phases | campaign | phase | dates, the rule (which items, in what order, how many passes); hours rolled up from Days |
| Days | campaign | date | phase, type (study, rest, catch-up, holiday, half day, off), planned personal and work hours for each plan, actual hours rolled up from the work log, running totals, kept-as-edited, a note |
| Work log | campaign | stretch of work | as above |

Edit a rule (Week, Phases, rest dates) and the days not edited by him are
worked out again; edit a day and it is kept. Rows rolled up into Days and
Phases move Study's views at once (the databases fire row and cell
changes). Items is his conceptual database adopted, not copied: Study
adds the columns it needs, his 296 keep their history, and
`/concept-quiz` keeps working on them.

*The plan is a schedule of work on items, paid for in hours.* Each of his
phases is a rule over items: read only (every guide section, in order);
read and notes (again, with a note per paper); read with problems and
recipes (each chapter's problems, kept by chapter); every problem mixed
(all of them, shuffled across papers, which is the fall question
campaign as one phase); the hard ones (last result yellow or red); exams
and mixed quizzes. Hours and items meet through his minutes per item,
measured from the work log (and from Worksheets' clock for the fall), so
the plan checks a phase fits before it starts ("560 problems at 9
minutes is 84 hours; the phase has 70"). Early phases give fixed day
lists; later ones a quota, what is left over the study days left. Rest,
catch-up and the three plans sit on top, as in his spring draft.

*Questions are made ahead of the plan, not on demand.* The plan knows the
next paper and how many items it has; what is short is made the night
before on his machine and marked for him to keep or drop. Weak spots ask
for more on the concepts missed. Nothing waits at the start of a
session, which is what made Study unusable.

*What he sees in Study, every day:* what to do now (Today, each block
opening the right tool already set up); whether he is on track (hours
and items against the plan, floor to stretch); what he knows and what is
fading (a bar per paper and kind, green, yellow and red per item, the
counts attempted: the fall dashboard that drove him, made general).

*Built in the core, for any tool:*

1. A door to canvas databases for tools: create one a tool owns by role,
   keep its columns, read and write rows, hear row and cell changes. The
   service exists (`databaseDataService.ts`, with change events and
   roles) and no tool can reach it.
2. Columns a tool computes: marked as that tool's in the column's
   config, read-only to the person, put back if deleted.
3. Study work providers, a contribution point like the question
   providers: a tool answers "the state of this paper's items" and
   reports work done. Worksheets, Flashcards, the PDF editor, canvas and
   chat register; a tool turned off adds nothing and nothing else
   changes.

*Pieces, one to a session, each by the ship-piece order (acceptance
probe first, reviewers who did not build it):*

1. The record: the database door and tool-owned columns; a subject in
   Study (name, sources folder proposing the papers, his notes database
   linked); his conceptual database adopted as Items; Study's sessions
   drawing from Items and writing results back; the work log, written by
   Study's sessions. Done when his 296 keep their history and
   `/concept-quiz` still works, a Study session on a paper writes item
   results and one work row, a deleted owned column comes back, Study off
   leaves every database whole, and 2,000 item rows open in a measured
   time.
2. Progress: providers in Worksheets (Easy, Medium, Hard as green,
   yellow, red) and Flashcards (last rating: Again red, Hard yellow,
   Good or Easy green); the Progress view. Mock-ups first. Done when it
   shows his bank with the counts the Worksheets dashboard shows today, a
   rating moves its bar without a reload, and Worksheets off takes only
   its bars.
3. The plan: the setup form writing Campaign, Week, Phases and Days; the
   three plans; the fit check; the Plan view (every day, and hours per
   day by number of days); edits kept, rules regenerated; Planner tasks
   when Planner is on. Mock-ups first. Done when his spring 2027 draft
   gives 385, 486 and 557 and the same days as the sheet, a new exam
   date reworks it, an edited day survives, and the mixed-problem phase
   is flagged if it does not fit.
4. Today and the loop: Today with the day's items (a list early, a quota
   later), each block opening its tool set up; catch-up days; the Monday
   look back offering ways to absorb what slipped, never re-spreading it
   silently. Mock-ups first.
5. Hours: work rows from every provider, reading in the PDF editor, and
   chat; a session rebuilt with the idle cut-off and confirmed once; the
   accounts and their rules; actual against plan; the artifact's export
   and import (items out, results and time in).
6. Questions ahead of the plan, overnight on his machine.
7. Rewards, after the XP discussion; the chat skill that credits
   discussions.
8. Worksheets hands over: its campaign, dashboard, day plan, roster,
   rewards and clock retire once Study shows his data and he says so;
   the `worksheet.*` commands keep working.

Kept from Study as built: materials and their outline, the question
maker and its checks, grading, mastery by concept, weak spots, examiner's
report import, Discuss in Chat; all pointed at Items. The bar for the
Progress, Plan, Today and setup views is read again from the Default
environment before their mock-ups (this session could read the vendors
and papers only through search excerpts).

*Risks:* each database row is a canvas page, so the size of Items is
measured in piece 1; a rule regenerating days must never overwrite a day
he edited; a PDF's reading is credited to a paper only through the
sources folder's mapping; ratings differ between tools and are mapped,
not compared.

**Settled in the same discussion:** videos are not used; hours per paper
from the guide's length and Rising Fellow's guidance, corrected by his own
pace; what drove him in the fall was the count of questions attempted and
the bars by paper in green, yellow and red, not the XP; XP is "valuable"
and needs its own discussion; chat credit can be a skill that reads the
day's chats and awards it; progress goes back and forth with the claude.ai
artifact he uses at the library (an export and an import, with time);
Worksheets' campaign moves into the harness ("that was then, this is
now"); notes in a canvas database; no log of work hours needed.

**Piece 1 shipped: the record (2026-11-18).** Commits `1c5756a6` (the
acceptance probe, before the build), `5a63c9a9` (the core door),
`81c8f02b` (Study's subjects), `0e81fc13` (what review found, fixed).

*What is built.*
- The core has a door to canvas databases for any tool,
  `api.canvas.databases` (list, get, create, a page, columns, rows,
  changes, open), and a column can be kept by a tool: only that tool
  sets its cells, and the cell says "Kept by" and the tool's name while
  the app knows the tool. The person can still rename or delete such a
  column. Authoring guide §4.17.
- In Study, New Subject… makes a page with three databases: Units,
  Questions and Work Log. An existing questions database is used where
  it is, its columns matched in the same sheet; only columns it lacks
  are added.
- Study reads the questions from the database. A unit's session asks
  that unit's questions; each result is written to its row (Attempts,
  Correct, Last Result, Last Answered); Units carries Questions,
  Answered, Right Last Time and Last Worked, kept by Study; each session
  writes one row in the Work Log.
- Study's sidebar has a Subjects section: each subject and its units
  with "N of M" answered, and Open Units, Open Questions, Open Work Log,
  Study… and Remove Subject….
- With Study off, nothing of it runs and the page and databases stay.

*How it was checked.*
- The acceptance probe `tests/probes/study-record-acceptance.mjs` was
  written from the request before the build and not edited after: 72 of
  72 on the real app. 2,000 questions: counts shown 9.3 s after New
  Subject, an answer on its row in 0.3 s.
- Typecheck, 9,516 unit tests, the build, `study-usable-acceptance` (59
  of 59) and the touch-drag probe pass.
- Four reviewers that did not see the build read or drove it, and a
  skeptic tried to refute the bug findings and could not. Fixed, each
  with a test seen failing first: no write-back from a session over the
  marked set; a unit renamed in Units splitting; a unit named by a page
  id; a mapped column of an adopted database, renamed, getting an empty
  twin; a session finished just
  before quitting never written; a database in the Trash read as empty
  and its questions made new on restore; "Kept by" shown to the mouse
  only; Study's setup sheet letting Tab out and losing focus on Escape.
- After the fixes a verifier drove the eight fixed cases on the real app
  and could not make one fail.
- Grading in every run used a scripted stand-in for the model.

*Found and left.*
- A result is counted twice if the app is killed in the few milliseconds
  between writing the row and noting it.
- A select, status or tags column kept by a tool can still be changed
  through Edit options…, and another tool can add options to it. Study
  keeps only numbers and a date.
- A session already open does not follow edits made to its questions;
  the next session does.
- A unit renamed in Units while Study is off still splits (the rename is
  followed only while Study runs).
- A question with no answer is counted and never asked.
- A question naming two units is counted in both and asked only in the
  first.
- A column renamed in a Questions database Study made, in Units or in
  the Work Log comes back empty under its old name; in Units the renamed
  one keeps its last numbers and is no longer updated.
- Notes in New Subject… is stored and not yet used.
- When a Units row is deleted, its questions sit under no unit in the
  sidebar (the subject's total still counts them) and their Unit cell
  reads "Untitled".
- After a unit is renamed, the old name stays as an unused option in a
  select column.
- The results screen of a marked-set session read "0 of 1 concepts
  clean" straight after a right answer.
- "Kept by" shown on a tap goes after half a second if a mouse pointer
  is resting on another control.
- In a sidebar about 125 px wide, subject names are cut to a letter.
- A session over two subjects puts its whole minutes on each subject's
  Work Log row.
- Work Log's Date, Items and Right are not kept, so dragging a row on a
  calendar re-dates it.
- Removing a subject and adopting its questions again makes a second
  page, Units and Work Log; the first stay.
- The full keyboard audit does not finish in the cloud container. The
  screens it reached read 0 except one missing focus ring on the
  terminal's command input, which this piece did not touch.

*Decided for him to overrule.* The kit dropdown's arrow is drawn in CSS
(every dropdown); the column matching is inline in the one sheet;
Sources folder is a list of the first workspace folder's folders (three
levels, 300 at most), not a typed path; a
unit shows a state icon and no bar (bars are piece 2); a Work Log row
is written at the first answer and updated; a row with no Kind is asked
as a short answer; after Create the subject's page opens.

*Only his machine can show.* His own conceptual database adopted with
its real columns; grading by his model; the full keyboard audit.

**Piece 2 shipped: Progress (2026-11-19).** His word on piece 1's
report: "go ahead. I will check everything at the end." Commits
`cde23e2c` (the acceptance probe, before the build), `74df56d0` (the
core seam), `e96c45ff` (the kit bar), `9fc71afd` and `35cf94ac`
(Worksheets and Flashcards report), `c46f2541`, `8a1f1c97`, `e4e6b07b`
(Study's Progress), `d3637fcc` (two probe checks corrected by the
verifier), `ac54cd16` and `7fd210cd` (what review found, fixed).

*What is built.*
- The core has a registry any tool reports progress into,
  `progress.getRegistry`: a provider names its kind of item, its own
  words for four states, and its groups with counts. It names no tool.
  Authoring guide §4.11c.
- The kit has one stacked bar, `api.ui.createStackedBar` (guide §6.3):
  four states told apart by colour and by texture (solid, hatched,
  ticked, an outline), the whole bar named in full for a screen
  reader, a part with an action a button with its own name.
- Worksheets reports its workbook problems by paper (Easy, Medium,
  Hard, Not rated) from the same function its dashboard uses, so essays,
  custom-bank and practice-exam problems are in no bar, as there.
  Flashcards reports its cards by tag and by deck from each card's last
  rating (Good or Easy, Hard, Again, Not reviewed), leaving out
  suspended cards and archived decks.
- Study has a Progress tab per subject (More Actions > Open Progress,
  or "Study: Open Progress…"): a totals card with a bar and the counts
  in words per kind, then a row per unit with a bar per kind and
  "N of M". Questions are Study's own, by Last Result (Right, Partly,
  Wrong, Not yet).
- A part of a Questions bar starts that unit's setup on just those
  questions; a part of a Problems bar opens Worksheets' quiz builder on
  those problems. Cards parts are plain.
- In Order / Weakest First, remembered. An answer, a database edit, a
  rated problem or a rated card moves an open tab without a reload.
- A tool's group belongs to the unit of the same name (case, spaces,
  punctuation and accents ignored) or one named in the unit's Also
  Called, a column Study adds to Units for him to fill. Groups matching
  no unit are listed under the rows, each with its total.
- Each unit in Study's sidebar carries a thin bar over all kinds.
- A tool turned off takes only its bars, at once.

*How it was checked.*
- `tests/probes/study-progress-acceptance.mjs`, written from the request
  before the build: 87 of 87 on the real app. Two of its checks (9.7,
  9.8) were corrected by the verifier that wrote it, not the builder: a
  click in the window's corner pressed Home, so they measured the wrong
  tab; 9.7 gained an assertion and both fail on a build with the focus
  ring and Enter removed. Piece 1's probe still passes 72 of 72.
- Typecheck, 9,653 unit tests, the build, `study-usable-acceptance` (59
  of 59), the touch-drag probe and the keyboard audit on Study's screens
  pass.
- In the real app the Problems counts equalled Worksheets' dashboard
  after each rating and re-rating; live changes showed in under 0.3 s;
  20 units with three kinds opened in 0.07 s.
- Four reviewers that did not see the build read or drove it; a skeptic
  upheld the count findings. Fixed, each with a test: a card counted
  once per matching tag or deck; a part opening only one of two matched
  papers; Worksheets' open quiz builder ignoring a new selection;
  "Not yet" in his own result column drawn red before any attempt; a
  tool's bars emptied by one failed read; states told apart by hue
  alone and gone in high contrast; a part's word and count shown to the
  mouse only; sidebar names cut to a letter in a narrow sidebar; the
  sidebar's spoken count and tick disagreeing with the visible count;
  parts 23 px tall to a finger when stacked; focus left behind when the
  tab is opened from the palette.
- After the fixes a verifier drove nine fixed cases on the real app:
  eight held; the sidebar still loses its names in a 900 px window at
  200% zoom (below).
- Grading in every run used a scripted stand-in for the model.

*Found and left.*
- The sidebar's "N of M" is questions with an attempt plus each tool's
  rated items, over all of both; its bar and the tab count questions by
  result. They differ where a result was typed without an attempt, and
  where an attempt has no result Study can read; then a unit can show
  the done tick over a bar with a not-yet part. Piece 1's probe pins the
  sidebar's count; which he wants is his call.
- A question naming two units shows in both units' bars and is asked
  only under the first.
- With two subjects, each tab lists the other subject's groups as not
  matched; a catch-all deck is always listed.
- On the thin sidebar bar the texture is a line style (solid, dashed,
  dotted), the weakest of the cues; in a sidebar row of 136 px or less
  the bar is not drawn. In greyscale and in high contrast, partly and
  wrong are hard to tell apart on that thin bar. At 200% zoom the
  subject's own name is cut, and in a 900 px window at 200% the app
  gives the sidebar 53 px, where no unit name shows at all.
- Two units whose names start alike read the same when cut; the full
  name is in the tooltip. The sidebar bar cannot be pressed or asked for its numbers; a
  screen reader is told them.
- Unit rows show per-state numbers only in a part's words (hover,
  focus, tap, long press); for a plain bar (Cards) only hover and tap,
  so a sighted keyboard user cannot read them there. The totals card
  shows them plainly. The legend is in Study's words only; a tool's
  words are on its totals line.
- A provider that forgets to register through its tool's subscriptions
  would outlive its tool; the seam does not tie the two (the question
  providers have the same shape).
- Also Called is added to every subject's Units, of use only with a
  reporting tool on.
- The app's older hand-made bars were not moved to the kit bar.
- The full keyboard audit was not compared with the commit before; on
  Study's screens it reads 0.

*Decided for him to overrule.* No mock-ups were drawn first, on his
"I will check everything at the end"; the look was held to the measured
criteria and the reviewers. Built in the same session as piece 1.
Hatch and ticks as the second cue on the bar. The sidebar bar runs
under the unit's name with the count at its end. Problems parts open
the quiz builder set to those problems, not the quiz itself. A tool's
totals are over its matched units. One sort choice for all subjects.

*Only his machine can show.* His own database, problems and cards
matched to his units; whether the bars feel like the fall dashboard.

**Piece 3 shipped: a unit is one place for all its material
(2026-11-19).** His words: "Think of study as a harness, one stop shop to
access all your study material across all the extensions. A user can
click and the editors open." "Just let me select the files that are my
notes. ... Build something that can handle any and all layouts."
Commits `d34f8e57` (the acceptance probe, before the build), `16a0d4a3`,
`970d0b6c`, `0e505282` and the ones after them.

*What is built.*
- A unit in Study's sidebar opens its tab "<Subject> · <Unit>" (one per
  unit: pressed again after a restart, still one; a tab coming back by
  itself with the app is read in code, not seen); Study… is the tab's main action and the
  unit row's own More Actions. The tab: Notes and files (each item one
  line, its icon, title and where it lives; the row opens it in its own
  editor; Remove takes it off the unit), Questions (counts in his words;
  Study Questions…, Open Questions, a bar whose parts start those
  questions), then one group per tool that reports progress, in its own
  words, whose bar, when the tool can open its items, opens the tool on
  them through its provider.
- What is attached is his: a column Material (files type) in Units,
  which he edits like any column; Study also writes to it on its own (a
  page renamed, a file moved) and adds it back if he deletes it; a page is held by its link (parallx-page:<id>), a file
  by the canvas's workspace link, so the table shows each by name and an
  edit there shows in the tab. A page renamed is named again in the
  tab, and in Material the next time that unit's tab is drawn. A file
  renamed in the Explorer is followed (seen); one moved by its cut and
  paste or drag goes the same way (read in code, not run); a file moved
  while Study is off is not followed and reads Missing. A page in the
  Trash or a file gone says Missing, with Remove.
- Add Notes or Files…: every page (the subject's own Units, Questions
  and Work Log aside) and every workspace file outside hidden and
  machinery folders (up to 20,000; 200 drawn until the search narrows
  them), searched by name and place, several at once. Find Matches… (the subject's More
  Actions) proposes pages and files named like a unit or an Also Called
  of it (Progress's own matcher), all unticked; Attach Selected.
- The core, generic: the quick pick of several (checkboxes, Cancel and a
  confirming button that run quickPick.cancel / quickPick.accept,
  `confirmLabel`, a search over every word); `workspace.listFiles()`;
  `workspace.onDidMoveFiles` (the file service says where a moved file
  went; the Explorer's moves go through it). The Explorer's Rename no
  longer draws its field in a row a refresh replaced.
- New Subject has no Notes choice. A subject made with one keeps its id
  in Study's store, but nothing shows those notes in the unit's tab
  unless they are attached; `study.newSubject` now ignores a `notes`
  argument.

*How it was checked.* The acceptance probe (74 checks) on the real
app (seeded Linux workspace, a scripted model, a stand-in third tool),
unedited: 56 of 74. The verifier measured that with 44 tabs open, 43 of
the probe's tab points land on another tab or nothing, and 10 of 59
choice points miss their box; the 18 pass once the probe re-reads each
point before its click (a patch to `tabs()`, `choices()` and `click()`
waiting on his approval; no assertion changed): 74 of 74, after the
review fixes too. The verifier also drove it with a script of its own
(9 checks, before the review fixes): attach a page and a file, open each
with one press, rename the page (the tab lists the new name, and again
after a relaunch), Flashcards off (its group goes in 0.09 s) and on. Typecheck, 9,795 unit tests and the build
pass; keyboard audit 0 on the unit tab, its picker and Find Matches (the
audit does not measure a box's outline; the 3:1 outline is read from the
tokens for the default dark only). Piece 1's probe builds its workspace
with the Notes choice, so it gives 29 of 72; with only its seed line
changed, 70 of 72, and 1.1 and 2.5 fail because they ask for the Notes
choice this piece removed. He approved both probe changes (2026-11-22,
"approved"); with them, on the final build: unit 74 of 74, record 72 of
72, progress 87 of 87, usable 59 of 59.

*Review* (the reviewers' and skeptic's reports were in the session, not
saved as files). Modularity: no breach (two core comments named Study; reworded).
Correctness: seven findings, six reproduced by the skeptic; fixed the
one he would meet: Add Notes or Files… from the palette opened the
unit's tab instead of the picker (`021b9593`). Left, reproduced but not
met in his use: a file outside the workspace reads Missing (the picker
offers only workspace files; a typed outside path is the only way in);
in a workspace of several folders, files outside the first do not follow
a move; a Material column he retypes to text breaks attaching; a slow
page read can leave the tab without its "where" lines until the next
change; Find Matches stops silently if one attach fails. Not reproduced:
a retitle write can land over a newer edit in the same instant. Access:
fixed a missing item not said to a screen reader, the picker's unticked
box outline under 3:1, and Enter with nothing ticked saying nothing
(`a19fd6b8`). Left: a one-item More Actions menu on a unit row.

*Decided for him to overrule.* The Notes choice in New Subject, which
piece 1's probe asks for, is removed: notes are attached to units from
any layout instead. Material is one files column (pages and
files together) rather than a relation plus a files column. Find
Matches proposes exact name matches only (a title that merely contains a
unit's name is not proposed). Questions has its own Study Questions…
beside the header's Study…. A unit row's More Actions shows on hover,
focus or touch and keeps a slot of its own, so long unit names are cut
a little sooner in a narrow sidebar.

*Only his machine can show.* His Exam 7 workspace's pages and files in
the picker, and Windows paths.

**The plan shipped (2026-11-23).** His words: "a study harness like the
Coaching Actuaries planner: exam date, start date, study days and rest
days, a generated plan." "Three plans: bare minimum, standard,
ambitious." "A plan with no built in contingencies is built to fail."
"Changes made to a database reflect in Study automatically." Commits
`d3d1042d` (the acceptance probe, before the build), `e747e1bb` (the day
arithmetic), `4914e441` (many rows at once in the core), `7915b994`,
`f8f5eee3`, `d6654f73`, `bcb341b6`, `31dbe9a1`, `b813c51b`, `f04097f2`, `1b99f710`, and the review's fixes after them.

*What is built.*
- New Plan… in a subject's More Actions and the palette ("Study: New
  Plan…", `study.newPlan`): a sheet for Name, Exam date, Start date, Hours
  goal, the usual week (a personal and a work field per weekday, in the
  Standard plan's hours) and how many hours less the Floor and more the
  Stretch (both 1). As he types it says the dates in words and what the
  week comes to in each plan. An exam on or before the start is refused in
  words. Create makes a page named for the plan under the subject's page
  with Plan, Week, Phases and Days, one Study phase "Start to exam", works
  out every day and opens the tab.
- The tab "<Plan name>": the exam date and the days left; Open Days, Open
  Week, Open Phases, Open Plan Settings; the three plans as cards side by
  side ("Standard · Following 486 h, 14 under 500"), choosing one writes
  Following; hours per day by number of days with the study days and all
  days counted; the phases in date order (kind, dates, days, hours), and a
  study phase with Items and Minutes per Item says "Needs 84 h, has 72 h"
  or that it fits, its switch "All plans" showing Floor, Standard and
  Stretch; "Rules that disagree" naming a Week block with no days, a span
  that ends before it starts, two Study phases over one date; then every
  day as a table (caption, column headers, a header cell per row), a
  tbody per week, today marked (aria-current), Done beside Total on days
  gone by, Rest italic, Catch-up and Holiday a filled word, rest days and
  holidays on the inset ground; days he edited outside new dates listed
  under "Outside the plan".
- Live: any change to the four databases or the subject's Work Log is read
  again and Days made to agree: the cells that differ in one write, days added or removed in one more each. A day
  whose Type, Phase or hours he changes is ticked Edited and kept; unticked
  it goes back to the rules. A database in the Trash or gone is said in the
  tab and nothing is written. Study off: nothing runs; on again the days
  catch up.
- Under the subject in Study's sidebar, over its units: the plan whose
  exam has not passed and is soonest, with its days left; it opens the
  tab. More Actions has Open Plan once there is one (`study.openPlan`,
  "Open Plan…" in the palette, asks which when there are several).
- The core, generic: `api.canvas.databases.create` takes a `width` per
  column (and for the title column), written into the new table view; the
  plan's databases use it so the cells he types into are on screen. The
  door's `addRows`, `updateRows` and `removeRows` (many rows in one
  write). The kit's segmented control as cards (`detail` under a label).

*How it was checked.* The acceptance probe (92 checks, written before the
build by a verifier) on the real app, Linux, zone America/Chicago, with a
no model (the chat's tools are called directly). Unedited it gave 22 to 32 of 92, by timing. The verifier
traced every failure to the probe, seen on the app: its step that opens
the New Plan sheet took the Explorer's Open Editors row "Exam 7" for the
subject pick and so hid the sheet; 4.6 could not pass on a right app (the
rules gave the hand-typed 5 again); 6.6 found "overlap" in the phase's
own name "Overlapper"; and 1.6 read Week's headings before they were
drawn (1 run in 3). He approved those four changes (2026-11-23, "sure";
`0fb63174`); none loosens a check. With them, the committed probe: 92 of 92 (134 days from Create to
the tab in 1.9 s; a rule change in the Days rows after 0.11 s, the tab
after 0.66 s; Study on again caught up after 0.18 s). Earlier probes on the
final build: record 72 of 72, progress 87 of 87, usable 59 of 59, unit 74
of 74. Typecheck, the build and 9,805 unit tests pass; the builder reports the
new unit tests failed first (no log kept). Keyboard audit 0 on the Plan tab and the New Plan
sheet, with a seeded plan that has a rest span, a catch-up day, a
holiday, a study phase that does not fit and a day he changed. On the final build: touch drag all ok; visual probe on Study nothing
rose against the baseline, and the Plan tab 0 on every count (it has no
baseline of its own yet). The verifier also drove it
with a script of its own, on the build before the access fixes, its log
not kept, its screenshots looked at (seen on the app): New Plan from the palette, a
Week row's hours typed in the database (Days followed in about 0.1 s,
the tab when next looked at, 0.6 s later), a day typed by hand marked Edited and kept through a rule
change, the exam moved later (days added) and earlier (removed, the
edited day kept), unticking Edited, a relaunch.

*Review.* Modularity: no breach (three core comments used the plan as
their example; made neutral). Correctness: eight findings; the skeptic
reproduced and these were fixed: a Days column deleted or renamed marked
every day with hours Edited for good (`28949522`); a sync stopped between
writing Days and saving Study's record froze every changed day as Edited
(`c96e9306`); nothing redrew at local midnight (`09b9359b`). Left,
reproduced but not met in his use: a day he types in the tens of
milliseconds while Study writes that same cell is overwritten; an edited
day counts the followed plan's Work in Floor and Stretch (New Plan always
gives the three plans the same Work); "Its databases could not be read"
shows only at the next redraw, after 30 s of failures; a deleted Planned,
Running or Done column comes back at his next edit. Refuted: a cleared Date doubling every day; but while one row's Date
is empty, that day has a second row beside the dateless one (one again
once the Date is back). Access: fixed (`8b58248e`, `6b058b87`) every
phase's switch named only "All plans"; Edited explained only in a hover
tooltip; the week heading heading no cells; the audit's seeded plan
having no rest, catch-up, holiday, phase that does not fit, or edited day. Left: a hovered Catch-up word
at 4.2:1 in light; the sheet's dates read back in words are not tied to
their fields. Refuted: the chosen card shown by colour alone (it also
says "· Following"); doubled landmarks. A noted gap, not asked for: the
phase "Start to exam" that Create makes keeps its end when the exam moves.

*Decided for him to overrule.* The dates are typed (YYYY-MM-DD, the date
said in words beside), not picked from the kit's month grid. Weekdays
with the same hours share one Week row ("Personal, Mon to Thu"). Days'
first cell is the date in words; Phase is text, not a relation; Planned,
Running and Done are columns Study keeps (read-only to him). A day with no
hours in the plan he follows is Rest (so Type can change with Following). Only the soonest plan shows in the
sidebar. Following is marked on its card with "· Following". New core
options: a column width for tool-made databases, many rows in one
write, and segmented choices as cards.

*Only his machine can show.* Windows' own time zone (the probe sets the
zone on Linux only); his spring plan entered from his real draft; the
tables' widths at his screen and scaling; the speed of his machine.

**After the student walk-through (2026-11-23).** His words: "Have you
tested the full workflow. Think like a student. How else can you make
life easier for them?" "how student sets everything up, and sets up the
plan, and executes it, tracks it, changes it over time. The xp system.
The gamification." On the list below: "fix all. execute."

*What the walk-through saw* (the real app, a new workspace of six papers,
real mouse and keys, a stand-in model, zone America/Chicago): nothing
says what to study today (today's row reads "2 h", no unit, no Start;
Planner's Today is empty); Flashcards and Worksheets time never reaches
the plan's Done, Study's clock counts an idle tab, today's Done shows
only tomorrow; a missed day only recomputes; a Week change rewrites days
gone by; a moved exam leaves the week off behind; New Subject with a
sources folder and a bank made 12 units for 6 papers and the PDF units
did not hold their PDF; Find Matches found nothing for real file names
(about 50 presses to attach by hand); XP lives only in a Worksheets
campaign with its own exam date and plan; Personal, Work, Floor,
Standard, Stretch and the phase kinds are never explained. *What the code
map saw:* time is counted four ways (Worksheets' idle-aware clock,
Study's visible tab, Flashcards per card, the Dashboard timer) and no
tool can read another's; two streaks; a missed day is never stored; no
shared key for a paper.

*The order he said go on:*
A. Fix what shipped: days gone by never rewritten; a phase that follows
   the exam and "Days off before the exam"; units merged by name and
   holding their file, Remove Unit…; Find Matches proposing names that
   hold a unit's name (reverses the unit hub's exact-only choice);
   today's Done today; Study's clock without idle time; the words
   explained; Enter starts a session.
B. One record of study work for every tool: a contribution point where a
   tool reports minutes and items by unit, one idle-aware clock in the
   core (from Worksheets'), Flashcards, Worksheets, Study, PDF reading
   and chat all counting toward Done. Before Today and XP, which read it.
C. Today, made from his state: the day's hours filled with what is red
   or fading from the phase's units, mixed; one Start per block opening
   its tool set up; tomorrow's questions made overnight; a weekly look
   back that offers ways to absorb what slipped and never re-spreads it
   silently.
D. The plan corrected by his pace: the phase fit uses his measured
   minutes per problem, card and question once the record holds them.
E. XP for learning, across tools, shown in Study: a question turned from
   wrong to right, a card kept, a problem worked, a day at Floor or more;
   rest days never break a streak; a chat skill credits discussions;
   Worksheets' campaign, exam date and XP fold in; Cash Out stays.
Set aside: leaderboards, badges for time, strict daily streaks, nagging
reminders, silent re-spreading, an XP per tool.

**A shipped (2026-11-23).** Fix what shipped, the eight points of the
request, in Study alone (no core code changed). Commits `6f6ec764`,
`3a841f70`, `f2693a31`, `3e89321b`; the acceptance probe
`tests/probes/study-walk-acceptance.mjs` was written before the build
(`8ab15202`) and is unedited.

*What shipped.*
1. Days gone by are never rewritten. A Week row, a Phases row or the
   plan's dates changed: today and the days after follow, a day before
   today keeps its Type, Phase and hours, unmarked; Planned, Running and
   Done still follow, and a day he changes is still his (Edited). A past
   row is never removed. A past day with no row (a plan just made, a
   start moved earlier) is worked out once. The tab says "Changes apply
   from today on."
2. Phases has Follows (Whole plan, Before exam). Create's "Start to exam"
   follows Whole plan. The New Plan sheet asks "Days off before the exam"
   (0 to begin with); more makes the Rest phase "Days off" that follows
   Before exam. Study writes a following phase's Start and End when the
   dates move, and keeps what it left there (`st_plans.follows_json`,
   migration `study_007`) to tell that from his own edit. His edit of
   those dates clears Follows (his ruling). Rules that disagree names a
   dated phase the dates leave outside the plan, and the study days from
   today on that no Study phase holds.
3. New Subject with a sources folder and a bank makes one unit per paper
   when the folder holds the files themselves (a folder of subfolders is
   as before: one unit per subfolder, not merged with the bank, holding
   no file):
   the bank's units in its order, then one per file that belongs to none.
   A file whose name holds a bank unit's name as whole words joins it (in
   Material, its name in Also Called); every unit made from a file holds
   that file. A unit row's More Actions has "Remove Unit…": it asks, the
   row goes to the Trash, questions and files stay, and Study keeps the
   name (`st_subjects.removed_units`, migration `study_008`) so the
   questions do not make the row again. A tab of a unit that is gone says
   so after a restart too.
4. Find Matches… also proposes a page or file whose name holds a unit's
   name or an Also Called name as whole words, any letter case, after the
   exact names, unticked, each row with its unit and why ("name holds
   Mack"). It opens whenever there is something to propose.
5. Done shows on today's row; under six minutes it is said in minutes.
6. A session's seconds count only while its tab is showing and he pressed
   a key, clicked, tapped or scrolled in the app within ten minutes; a
   stretch that ends idle is taken back (`16-clock-model.js`, modelled on
   Worksheets' clock; it differs in not counting mouse movement and in a
   fixed ten minutes).
7. One line each for Personal and Work hours, Floor, Standard, Stretch
   (sheet and tab), Rest, Catch-up, Holiday (the tab's Phases), and that
   the hours less and more fill Week's columns once.
8. Enter in the Study setup sheet does what Start does.

*How it was checked, and what kind of seeing each was.*
- Seen on the real app (hidden, real mouse, keys and finger, zone
  America/Chicago, the cloud's Linux): the walk probe in full, 74 checks,
  72 ok. The 18 of the ground hold; of the 56 of the new behaviour 54
  hold. The earlier Study probes, unedited: record 72 of 72, progress 87
  of 87, usable 59 of 59, unit 74 of 74, plan 92 of 92. The keyboard
  audit on Study's seven seeded screens (its home, Progress, a unit, the
  picker, Find Matches, a plan, the New Plan sheet): 0 in every count,
  contrast in dark and light too; its dialog pass was not run (the walk
  probe's 9.2 and 9.3 drive Remove Unit…'s question by keys and finger).
  The touch drags: all ok. The visual probe, `--only=Study`: nothing rose
  against the baseline (Study's front page has no kit page header, as
  before). Screenshots of each changed surface in dark and light were
  looked at.
- Two existing expectations were changed by the build, both named in
  their commits: `studyPlans.test.ts` (Phases gains the column Follows,
  and "Start to exam" has Follows: Whole plan) and
  `studyUnitModel.test.ts` ("Mack and Clark Compared" is now proposed
  for Mack, the exact-only choice reversed on purpose).
- Seen with a stand-in: his edit of a following phase's dates clearing
  Follows, and a plan made before the piece gaining the column, are unit
  tests on the door kept in memory, not checks of the walk probe. Every
  session in the probes is graded by a
  scripted model (the plumbing, never the grading). Idle time and "two
  days on" were seen on the page's own clock moved by the probe
  (Playwright's), not on a real hour. The finger is Chromium's touch
  events. In the unit tests the door is a stand-in kept in memory.
- Read in code only: Enter starting from a single-line field of the
  material setup sheet (the probe's sheets have none); a file that holds
  two units' names joining the longer one, and a comma in a file's name
  (unit tests, not the app); the minimised or hidden window stopping the
  clock (`document.visibilityState`).
- Assumed: that migrations `study_007` and `study_008` run once on his
  real workspace as they did on the probes' (which restart the app on
  the same workspace four times).
- Unit tests: `studyWalkModel` (37), `studyWalkSubjects` (8), six more
  in `studyPlans`, one in `studyPane`, each run on the code before its
  change. Of the 52 new tests, 47 failed on the code before the piece;
  five of the nine for point 1 passed, as they pin
  what must stay (a plan made, the exam date moved, a day he changes,
  Done, no today given). `npm run typecheck`, `npx vitest run`
  (9857 passed, 18 skipped as before) and `npm run build` pass.
- Run again by the session, not by the builder, after the review's
  fixes (`454169c0`): typecheck, the unit tests (9860 passed), the build,
  all six Study probes with the same counts, the keyboard audit on the
  same seven screens (0 in every count, 0 dialogs checked), the touch
  drags (all ok) and the visual probe `--only=Study` (nothing rose).

*The independent review (`454169c0`).* Three reviewers who did not see
the build returned 18 findings (bugs 7, modularity 1, the UI rules 10);
a skeptic was given 11 of them (the 7, the 1, and the UI review's three
rule breaks). Fixed:
- A day gone by he unticked Edited on: Study ticked it again one run
  later. It now stays as he left it, unticked, and the tab's note says
  unticking is for a day still to come. The same cause could mark a day
  Edited that he never touched (a write that did not land before
  midnight); both have a unit test that fails on the code before.
- A session tab closed while it loads left the idle clock's four
  listeners on the window until a reload, Study off or not. Unit test.
- `studyPlans.test.ts` used the machine's date: eight tests would have
  failed from January 2027. Its date is now held; no expectation changed;
  seen passing with the clock at 2027-02-10.
The skeptic ruled only the third as mattering to him; the first two were
fixed as well because the tab's own words were untrue and "off means
off" is the first principle. Left, for him to overrule (the first two
reproduced by running, the other four read in code):
- Remove Unit… on a subject whose questions are in Study's own Questions
  database (Unit is a relation there): a new row of the same name comes
  back with no questions, so the question's words are untrue there. They
  are true for a bank that names units in words, which is his.
- Floor and Stretch totals drift by a day's difference each midnight when
  a Work row's hours differ by plan (the sheet writes them the same; only
  a hand edit of Week makes it), and after Following is switched, past
  days' Planned and Running are off by the same difference. Edited days
  already did this.
- Remove Unit… removes the row before it records the name: the app
  closed between the two makes the unit again.
- The idle stop is not shown or said anywhere, and no line tells him the
  ten-minute rule. Reading for ten minutes with no key, click or scroll
  loses those minutes (a drag of the scrollbar does count). Not
  confirmed: that a screen reader's reading keys, voice control or eye
  gaze send none of the four events, which would lose that reading time.
- Study gives the kit's text field its accent ring inside its sheets, so
  one field focuses two ways in the app; the ring belongs in the kit
  (no written rule forbids it; the style ratchet passes).
- The new explaining lines use the secondary text colour where the hints
  beside them use muted, and a 2px gap off the space scale.
- Not put to the skeptic, from the UI review: Done mixes "4 min" and
  "1.6" under one header; the plan tab's body is redrawn whole when
  today's Done moves; "Rules that disagree" appears unannounced; the Days
  off hint is not tied to its field; Enter does not start from a Mode or
  Answer choice and Start does not name the key; Remove Unit… asks a
  question where the authoring rules call for an undo toast when a
  removal has a way back, and its words do not say that Restore does not
  bring the unit back or what an open tab of the unit then reads; "This
  unit is no longer in Units." is drawn after a wait, unannounced.

*Two probe checks believed wrong, left as they are: 1.5 and 1.7.* Both
fail only on "a row too many" in the tab, while what they are about holds
(no past row changed, went or was marked; the days from today followed).
Check 1.6 changes the day eight days back by hand, the probe then leaves
that day out of what it compares (its line 2033), and the comparison
counts any day of the tab it was not given as a row too many: his own
edited day, which must be in the table. 1.5 also counts the three new
past days of a start moved earlier, which its header says are not
checked. Proposed: one line (1656), compare the tab's past days only on
the dates it was given. With it, phases 0 and 1 are 24 of 24 on the
final build (`454169c0`). The evidence and the
copy are in the session's scratchpad; he decides.

*Decided for him to overrule.*
- A start date moved later leaves the earlier days' rows in Days. They
  are outside the plan: their Planned, Running and Done no longer move,
  and nothing on the tab says they are there (reproduced in review). A
  start moved past today leaves them too, while the days between go. A past day he unticks Edited on stays as it is, unticked.
- A plan made before this piece is not changed: its "Start to exam" keeps
  its dates until he sets its Follows to Whole plan (the column is added).
- "Study days in no Study phase" is said only when the plan has a Study
  phase, and counts from today on. A dated phase is named only when it is
  wholly outside the dates.
- Whole words are matched in any letter case, accents aside, for New
  Subject as for Find Matches. A file that holds two units' names joins
  the longer. Units are ordered bank first, then files by name.
- Remove Unit… removes the row the door's way: its page is in the Trash,
  but its cells (Material, Also Called, Order) are not kept, so the unit
  comes back by adding a row of its name to Units, not by Restore. A row
  put in the Trash in the table itself is still made again from its
  questions, as before.
- An item can be proposed for more than one unit; exact rows now say
  "name is Mack".
- A day with no work reads "0", today too; six minutes or more read as
  hours ("0.1").
- Moving the mouse alone is not being at the desk (the request names a
  key, a click, a tap, a scroll); a scroll the app makes by itself is not
  his. Ten minutes is not a setting.
- A field of a Study sheet reached by the keys shows the accent ring
  besides the kit's border colour, at once. The walk probe's 9.1 asked
  for a ring on the field itself; the kit's text field shows focus by
  its border colour only, which the keyboard audit accepts.
- Days off is a whole number, fewer than the plan's days. The words of
  the explaining lines (nine in `ST_PLAN_WORDS`, with the Days off
  hint and "Changes apply from today on.").

*Only his machine can show.* Windows' own time zone (the probe sets the
zone on Linux only). A real idle hour on the real clock, the lid closed,
the window minimised or behind another program. A pen or a real touch
screen, and what a screen reader says. Real PDFs with long names from his
folders, and his model's grading. His Exam 7 plan after the two
migrations, and its phases once he sets Follows.

**Still open:** closing the 14 hours between the standard and 500 (a
start on November 30, or 5-hour weekends); whether the week off runs
through Monday April 19; the phase lengths once the guides are sized;
XP. Piece 1 was built on two choices his "execute plan" was taken to
approve: his conceptual database adopted rather than copied, and a work
row per session, not per review. It makes subjects only; campaign as a
second level is not built.

**B built (2026-11-24/25): one record of study work for every tool.**
His words on the order: "fix all. execute." Built by a builder agent in
two commits (`ef741159`, `0957c62b`), then checked by Claude directly
after his word of 2026-11-25 ("Build first, test after"): no reviewer
agents, no skeptic, no claim check were run on it.

- *The core:* one idle-aware clock (`src/services/workClock.ts`), one
  setting for the whole app (`clock.idleMinutes`: 5, 10, 15, 30; 10 to
  begin with; its description is the rule), a work-provider point
  (`src/services/workProviders.ts`, `api.work`), a line that says a
  clock stopped and went on again (`src/ui/clockStatus.ts`), and what
  is showing for any tool (`isShowing` on open editors,
  `api.chat.shownSession`). The core names no tool.
- *Worksheets and Flashcards* count on that clock and report their work
  by day and paper or tag. Worksheets' own clock file and setting are
  gone; Flashcards keeps its time in `fc_work_time`, not the gap
  between showing and grading a card.
- *Study* writes one Work Log row per tool, unit and local day (Kind
  Problems, Cards, Reading, Discussion), which grows with the day; a
  row he changes or adds is his. Reading counts for a PDF of a unit's
  Material while it shows; a chat opened from a unit (Discuss in Chat on
  the unit's tab) counts as Discussion. Study's own clock copy is gone.
  The subject's Progress tab has Time worked by kind, today and this
  week.

*Checked (2026-11-25, on `dev` after the look and Home):* the
acceptance probe `study-work-acceptance.mjs`, unedited: 71 of 79. The
eight that fail (2.4, 5.7 and the six that wait on 5.7) fail on two
errors in the probe, read in its code: 2.4 looks for the class
`ws-sessionbar__dot--cur`, and the app's class is, and was before the
probe, `ws-sessionbar__dot--current`; 5.7 reads every visible list
option in the window as the setting's choices, so the Explorer's Open
Editors row ("Welcome ×") is counted as a fifth choice. With those two
lines corrected in a copy (kept in the session's scratchpad, not in the
repository), phases 2 and 5 are 22 of 22. Correcting the probe is his
call. Also: typecheck, the unit suite (9,910), the keyboard audit on
Study's Home, Progress, unit and plan (0, but for one run in two where
Escape did not close what a Progress bar's part opened; not reproduced
alone).

*Decided, for him to overrule:* mouse movement alone is not being
there (Worksheets counted it before); time Worksheets had already
counted on past days appears as rows of those days; work for a paper or
tag that matches no unit is in no Work Log; the Dashboard timer stays
out.

*Not checked:* a Flashcards deck matched by name (only tags were
driven); a Worksheets paper matched through Also Called; a chat beside
a PDF of the same unit; Windows; his model.

#### Study redesigned around the day: Today, weeks, a plan made with its breaks

**His words, 2026-12-01** (from his notes "Parallx Issues", spelling
corrected, shortened): "there is no setting to allow a user to select
specific dates as break days. For example ... I will be on PTO for the
second half of December ... I would want a way to do that in plan at the
beginning as plan is being created." "We force the user to pre-select
breaks and we can build our time around them." "There will also be a
need for us to allow edits to be made to plan ... we need a written guide
for users to know how to edit the plan efficiently." "The new plan menu
needs to be robust, it can't account for some things while ignoring
others." "The UI looks good, but it is unintuitive. You need to research
how study tools typically look." "The sidebar for the study tool is too
busy. We need a clear navigation ... some things are in sidebar, others
in home, others in subjects. A lot of what you have in sidebar should be
on home. For example, the subjects should be on home. The sessions should
also be on home. Think linearly." "To see open each individual week, and
see that associated material, questions, notes, etc for each. To see the
phase it is in." "You could group things by paper ... but grouping by
weeks and days allows the creation of tasks." "What the user needs is a
daily task list that is based on the plan. Imagine, I log in, and it says
Week 1, Day 1 and it shows the things I have for that day ... These
become tasks we track and use to track progress." "Have the user set a
robust plan with controls for flexibility and then they do not have to
think about it and they can just execute. Our design has to be that. We
need to mock up a new design that understands this goal at its core."

**Checked in the code the same day:** the new-plan sheet
(`ext/study/src/64-plan-sheet.js`) asks for "Days off before the exam"
only; its summary says "Rest, holidays and phases are rows you add
after." The sidebar (`50-sidebar.js`) holds Home, Subjects with units,
plan and progress, Materials with chapters, sessions and banks.

**Agreed 2026-12-01 ("Yes I agree with proposal"):** this session reads
the bar (study tools and task lists, from their own pages) and draws
mock-ups for his pick, nothing built: Today (Week N, Day N, the phase,
the day's tasks from the plan, each opening its tool, checked off as
progress); a week view (its material, questions, notes and phase); a
new-plan wizard (dates, his week and hours, breaks and PTO picked on a
calendar, phases, a preview of every day and its hours before anything is
made); a sidebar that is navigation only, subjects and sessions on Home;
changing a plan afterwards inside Study, with a short written guide for
the databases.

**Mock-ups drawn 2026-12-01, for his pick:**
https://claude.ai/artifact/WQ9Lxh1T8K8uKVb5aTDjTm (source
`docs/mockups/study-around-the-day.html`). The premise drawn under every
option: the plan places his material on the days (papers in order, his
pace, early phases as fixed lists, later as a share of what is left), so
Today is a task list and not hours filled with weak spots. Choices:
1 what Study opens on (1A Today in his blocks, morning, work study and
evening, Claude's pick; 1B one checklist; 1C one task at a time); 2 the
sidebar (2A the plan as an outline, Today, Plan, Progress, Library, then
weeks by phase, pick; 2B six places; 2C no sidebar); 3 a week opened (3A
its days then its papers, pick; 3B a calendar); 4 making a plan (4A six
steps, breaks third, papers and pace fifth with a fit check, every day
checked before Create, pick, with 4C's Fill From Description… on step 1;
4B one form with the plan drawn beside it; 4C describe it in chat); 5
changing a plan (5A in the views; 5B the views and a Study tool in chat,
same change behind both, pick). Asked as yes or no: missed work moved on
automatically (as CA and TIA do) or kept asked (his word of November).

*The bar, read 2026-12-01* by `bar-researcher` from the vendors' own
pages (hosts added to the Parallx environment for it): TIA's Clear
(Today with minutes per task, a day strip, "Miss a day? Today
automatically redistributes", marketing screens only); Coaching
Actuaries' CheckPoints (exam date, study days, then rest days "like
weekends or vacation time"; recalculates instantly; points); Rising
Fellow (hours by week, surplus or deficit); Todoist and Things (Today,
This Evening, overdue rescheduling); Duolingo (the path, Streak Freeze);
Windows NavigationView and CalendarView; Apple's sidebar rules (two
levels, nothing critical at the bottom). Not read: CA's and RF's help
centres and UWorld's planner (refused or 404), Material 3 (JavaScript
only), TIA's setup (not public).

**His word on the first drawing (2026-12-01):** "Your picks are fine
directionally, but you are doing this thing where you flood the pages
with an insane amount of information. Do you remember the UI redesign
done recently to follow this claude-like theming?" Why: the mock-up kit
still held the old blue-grey and Inter look, not Studio, and every screen
carried totals, ranges and next steps at its edges. Redrawn the same day
at the same link (version 2): the picks only (1A, 2A, 3A, 4A with Fill
From Description, 5B), in Studio, one job per screen; Floor and Stretch,
phase totals and what comes next moved to Plan and Progress. The kit is
now Studio and the mockups skill has a rule against filling the edges.
Waiting on: his go, and the one question (missed work kept on Today
marked "from Monday", or moved on by itself and said).

**His word on version 2 (2026-12-01, spelling corrected, shortened):**
"This is better, but not there yet. The weeks section of the sidebar does
not look good. I already laid out my vision for this a while back."
"Study connects the materials in Explorer, the notes in Canvas, the
problems in Worksheets, the word problems in canvas databases, and the
flashcards." "Adding a new subject and adding a new plan should be
synonymous." The workflow, in his order: the latest syllabus is the first
thing uploaded and read (for the CAS it gives what is expected, the
objectives, the material and its sources); with Rising Fellow he is
guaranteed a PDF study guide per paper, recipe PDFs (how to approach each
type of problem), the Cookbook (PDF and Excel; the Excel is the useful
one, worked in Worksheets), the Problems Workbook (past CAS and Rising
Fellow problems), 2 or 3 practice exams, and a PDF of flashcards, all in
a folder in the workspace; he has also pulled the source papers the
syllabus links. "So creating plan and subject is essentially pointing
Study to the correct resources", with "a good balance between what the
user does in planning and what we do for them". "We group things by
paper": from the syllabus and the guides Study makes a notes database
for the subject with a page per paper (properties to be set later),
brings in the Cookbook and the Problems Workbook. "Study is a way to
connect them and to bring insights, control, and pivot ability. The idea
is to frontload a lot of the set-up work, so the rest of the study time
can be dedicated to execution rather than re-planning."

**Version 3 drawn the same day, same link:** New Subject is one flow in
four steps: 1 the syllabus (read by his model; name, sitting, papers by
section, sources); 2 the materials (folders pointed at; each file matched
to its paper: guide, recipes, source; the whole-exam files: Problems
Workbook, Cookbook, flashcards PDF, practice exams; only what could not
be placed is asked); 3 what Study sets up, a line per tool that is on (a
notes page per paper in an Exam 7 Notes database; problems by paper and
recipe and the Cookbook's recipes in Worksheets, through its existing
import; cards tagged by paper in Flashcards, through its PDF import; his
conceptual questions database by paper); 4 time (week, breaks, phases
sized from what was found, with the fit check). After setup the sidebar
is Today, Plan, Progress, then the papers by syllabus section (weeks
live on Plan); a paper's page links its guide, source, notes, recipes,
problems, cards and questions in their tools. Asked: practice exams only
in the last phase or one per pass; missed work kept on Today or moved.
Modularity, for the build: Study asks each tool through a contribution
point (a tool says which kinds of file it takes in for a subject and
what it made), so a tool that is off is a line that is not there.

**His word on version 3 (2026-12-01):** "I don't think it matters when
exams are scoped, let the user choose. Sure task whatever. You are worried
about the wrong things. The core is what we should focus on." "One of the
things I did for Exam 7 was generate 15 or so quizzes with randomized
questions aimed at full exam coverage; these were super helpful in the
second to last phase of study." So: practice exams are placed by him; a
task not done stays on Today until he moves it (Claude's call, his "sure").

**The core, in the order it is built (Claude's, 2026-12-01):**
1. *A subject from its syllabus.* The syllabus read by his model into a
   Papers database (section, paper, source link); a notes database with a
   page per paper; his folders matched file by file to papers (guide,
   recipes, source) and to the whole exam (workbook, cookbook, cards,
   practice exams). Study's Units become these papers.
2. *The materials brought into the tools, by paper,* through a contribution
   point each tool registers (Worksheets: the Problems Workbook and the
   Cookbook through its existing import; Flashcards: the cards PDF through
   its existing import). Each tool's items carry their paper.
3. *The plan places the work.* Phases as rules over each paper's material
   (read the guide, notes, recipes and problems, everything mixed, the hard
   ones, practice exams where he puts them), sized from what was brought
   in, making each day's tasks.
4. *Today.* The tasks, each opening its tool at the right place; done
   writes back to the plan and the Work Log.
5. *Coverage quizzes.* About 15 quizzes of randomized problems that
   together cover the whole bank, every paper in each, drawn without
   repeats until the bank is used; placed in the second-to-last phase and
   worked in Worksheets' quizzes. Worksheets today shuffles a set filtered
   by paper (`practiceSession.ts`); a series built for coverage is new.

**Piece 1 shipped: a subject from its syllabus (2026-12-02).** Commits
`95f727c1` (the acceptance probe, before the build), `6bb9034e` (the
build), `d50a2cdc` (the commands reference), `1c8e4043` (what review
found), `1d83804d` (sheets kept inside their pane), and the claim
check's two fixes after it.

*What is built.* New Subject (the same sheet) now starts from the
syllabus:
- Syllabus: a file of the workspace (PDF, Markdown or text). The list
  offers the files named like a syllabus; Choose Another File… offers
  any PDF, Markdown or text file four folders down (at most 600; a
  .docx syllabus is not offered). Study's model route reads it into the readings, by
  section, each with the link the syllabus gives; the name it reads
  fills Name unless he typed one. An answer that lists nothing: a
  sentence and Try Again; nothing is made by the read (Create still
  makes a subject without a syllabus when he presses it).
- Materials: folders added one at a time (removable). Every PDF,
  spreadsheet, Word, Markdown or text file under them (six folders
  down, 3,000 at most; other kinds and dot files are not looked at) is
  placed by its name: a reading's Guide, Recipes or Source (a
  file whose name holds the reading's names; two readings of one
  author told apart by the year), or the whole exam's Problems
  workbook (a spreadsheet with "problem" in its name), Cookbook,
  Flashcards (a PDF of cards) and Practice exams. Files it cannot
  place are listed with Place…; every placed file has a Place control
  too, to move it to another reading or the whole exam, or change its
  kind on its reading (As Guide, As Recipes, As Source); Leave Out
  keeps it under Left out to bring back.
- Create: the subject page with Units (one row per reading in the
  syllabus's order; Section and Source filled, Material for each
  reading with placed files), a Notes database with a page per reading,
  a Materials database of the whole-exam files by kind (when any were
  found), Questions and Work Log as before. The
  syllabus's path and the Materials database are kept with the subject
  (migration study_011) for piece 2.
- Without a syllabus New Subject works as before: the first folder
  gives the units, and further folders are not used (the sheet does
  not say so yet).
- Every Study sheet now stays inside its pane and scrolls its body (a
  long one was centred above the window's top). Seen on New Subject
  only; the other sheets share the rule, read in code.

*How it was checked.*
- The acceptance probe `tests/probes/study-syllabus-acceptance.mjs`,
  written from the request before the build by an agent that did not
  build: 26 of 26 on the real app, with a scripted stand-in for the
  model. It was corrected twice by its verifier: E3 focused a part of
  the kit's select that cannot take focus, and now counts focus inside
  the control (`7bb3d4e7`, a looser condition, judged right for the
  kit's select); a click did not scroll its target into view inside a
  scrolled sheet (`4478fa44`, how it drives only).
- Typecheck, the unit suite (784 files), the build. New unit tests
  `studySyllabus.test.ts` (10). Seen failing on the code before their
  fix: Leave Out kept (left undefined before), and the Syllabus list's
  own reader finding a syllabus past 700 images (failed on the 600
  cap). The correction test passes on the old model too: it shows the
  model can move a file, not the control. Two tests changed with the behaviour, not for a pass:
  `studySubjects` counts the Units columns (Section and Source added),
  `studyPane` counts the declared commands (three added).
- Reviewers that did not see the build: modularity (no breach),
  correctness (five findings), the UI rules (six and three notes). A
  skeptic reproduced or traced each. Fixed: a syllabus past 600 other
  files missing from the list; Create during a folder read making the
  subject without its files (Create now waits); overlapping folder
  reads (the last change now has the last word); no way to correct a placed file or undo
  Leave Out; the syllabus overwriting a typed name; focus lost after
  Place or removing a folder; a screen reader re-reading the whole list
  on every change; a nested scroller in vh. The touch-drag probe: all
  ok.
- Earlier Study probes on this build: study-record 69 of 72,
  study-usable 58 of 59, study-plan 90 of 92; the same six fail on
  Study before this piece (7.3 to 7.5; 19.2; 10.3, 10.4), so they are
  not from it. Looked at the same day by a verifier that did not build:
  all six were the probes, not the app, and each probe was corrected
  with every condition kept: the Days table's Note column and a session
  row in the sidebar were clipped by their scrollers and the click landed
  on nothing (`f389a9e1`, `ac682f11`; a person scrolls first); the .txt
  was opened within 60 ms of Cancel, before Study gave the focus back to
  the sheet's opener (`62ec6b23`; a person is slower). After: the plan
  probe's phases 0, 3, 4 and 10, 34 of 34; study-record 72 of 72;
  study-usable phase 19, 3 of 3. Not rerun: the plan probe's other
  phases and study-usable's other phases.

*Reported and left (skeptic: real, minor):* chips keep their indent on a
narrow sheet; the chip is drawn by Study (the kit has no removable
chip); Choose Another File… with no documents does nothing; the
links are text, not openable; the prompt's comment says it names no
exam while its example is "Exam 7".

*Decided by Claude, for him to overrule:* a reading's own spreadsheet of
problems goes to the whole exam's Problems workbook (he moves it with
Place); a PDF of problems for a reading is its Source; the syllabus list
shows only syllabus-named files first.

*Only his machine can show:* a real syllabus PDF read through Docling
and his model (the quality of the reading, how long it takes), his own
Rising Fellow folder's names, Windows paths.

**Piece 2 shipped: the whole exam's files go into the tools (2026-12-02).**
Commits `95acf2de` (the acceptance probe, before the build), `29cad450`
(the build), `9fd1cc3f` (what review found).

*What is built.*
- The core: `api.fileActions` (src/services/fileActions.ts, its bridge,
  authoring guide §4.17c). A tool that takes files in offers what it
  would do with one; a tool that shows files lists the offers. Neither
  names the other; a tool turned off takes its offers with it at once.
  The showing tool may say in a plain word what the file is ("problems",
  "recipes", "cards", "exam").
- Worksheets offers Import into Worksheets… for a spreadsheet (not one
  said to be an exam): its own Import Workbook opens with the file read,
  where the problems are chosen by paper as before.
- Flashcards offers Import Cards into Flashcards… for a PDF or an Anki
  package (.apkg, .colpkg) said to be cards, or said to be nothing (so a
  Materials row he adds with no kind gets it even for a guide; its own
  import also reads .txt, .tsv and .csv decks, not offered here): its own Import opens with the file read (its import
  view now opens on a file; asked again, it reads it again).
- Study's subject page has For the whole exam: each file of the
  subject's Materials database, its kind, and every offer of the tools
  that are on, with Open Materials. It follows edits to that database.

*How it was checked.* The acceptance probe
`tests/probes/study-intake-acceptance.mjs`, written before the build by
an agent that did not build: 15 of 15 on the real app, with the
syllabus read by a scripted stand-in for the model and small real .xlsx
and PDF fixtures standing in for his files. Flashcards' check requires
the PDF read (its pages); Worksheets' check also passes on Worksheets'
own failure message, and the run showed the cookbook read ("2 sheets, 1
items detected"). Each tool off and on, Study off and on, a restart; and
a narrow static check: the core lines this piece added that register
something name no tool. Piece 1's probe again: 26 of 26. Unit
suite (785 files, `fileActions.test.ts` new), typecheck, build.
Reviewers that did not see the build: modularity (no breach; one
concern and three small points), the UI rules (no rule broken; four
low points), correctness (two defects). The skeptic took twelve of them
and judged three as mattering to a person, fixed: the list did not
follow Materials edits; asking Flashcards again did not read the file
again; commands that need their row showed in the palette doing nothing
(four hidden, among them Read the Syllabus Again, which works only with
the New Subject sheet open). Also fixed: the buttons are known by their
file, not their place. The first two fixes rest on reading the code:
no probe or test edits Materials or asks Flashcards twice.

*Reported and left (skeptic: real, minor):* the kind words are a shared
vocabulary only Study fills today (Worksheets refuses "exam", Flashcards
takes only "cards"; an unknown word is read oppositely); `group` in the
API is unused; the authoring guide's closing API summary lacks the new
line; a button's screen-reader name differs from the kit's declared one
(the kit has no option for it); a file's folder is shown on hover only.

*Not done of piece 2:* the import is the tool's own screen, chosen and
confirmed by him; Study does not yet hear what was made (how many
problems, which deck) nor tag cards by paper. Only his machine can show
his real Problems Workbook and cookbook read by Worksheets, and the
Rising Fellow cards PDF read by Flashcards.

**Piece 3 shipped: the plan places the work (2026-12-02).** Commits
`f4579b4a` (the acceptance probe, before the build), `94c3323b` (the
build), `ec05eb88` (what review found).

*What is built.*
- Phases has a column Work: Read, Notes, Problems, Mixed, Hard Ones,
  Practice Exams. Units has Guide Pages: Study fills it from the guide
  PDF's page count (the first PDF of the unit's Material whose name says
  guide, summary, outline, notes or manual) while it is empty; a number he types stays.
- Days has Tasks, kept by Study. For each study day of a Study phase
  with Work (a Study day with hours whose Phase is the phase's name):
  Read and Notes cut each unit's guide pages into ranges, Problems each
  unit's problems (as the tools report them to Study's Progress), units
  in their order, each day's share following its planned hours in the
  plan he follows; Mixed and Hard Ones give a number a day ("Problems,
  mixed" or "The hard ones" without one while the tools report none; a
  day whose share rounds to nothing gets none); practice exams (the
  subject's Materials) are spread over the days still free, one to a day
  while there are enough days, more than one a day when there are not. Words: "Read Mack (1994), pages 1 to 9",
  "Notes on …", "Mack (1994), problems 1 to 12", "12 mixed problems",
  "Practice exam: Practice Exam 1"; a single page "p. 8"; a unit with no
  count named whole ("Read Clark (2003)", the next day "…, continued").
- What a day gone by or a day he changed holds counts as placed; the
  rest is shared by the days still to come that are Study's. A day he
  changed keeps the Tasks it had and takes no new work, even with more
  hours (so in a plan with days he edited before this piece, those days
  stay without Tasks). A day before today takes no
  new work. A day he takes the hours from holds no tasks. A change of a
  rule, of Units, of Materials or of what the tools report re-places the
  work. A plan made before gets Work, Tasks and Guide Pages at start.

*How it was checked.* The acceptance probe
`tests/probes/study-placing-acceptance.mjs`, written before the build by
an agent that did not build: 24 of 24 on the real app (4 ground checks,
19 of the piece, no page errors; a scripted model for the syllabus;
fixture guide PDFs of set page counts; the clock moved a day by time
zone; Study off and on). It does not check a day he took the hours
from, a unit with no count, a Materials change or the tools' reports
re-placing the work: those rest on unit tests or on the code. The plan
probe 92 of 92 after the review fixes; the syllabus 26 of 26 and intake
15 of 15 on `94c3323b`, before them. Unit suite (786
files; `studyPlacing.test.ts` new, 13 tests). Found while building: a
Days cell was compared as hours unless Type or Phase, so Tasks text
never differed from an empty cell (fixed, a test first). A bug review
(no UI and no core change in this piece, so no UI or modularity review)
found five; four reproduced by running and fixed with a test seen
failing first, the fifth (problems arriving after the start) fixed by
re-placing on what the tools report (and, found by the claim check,
the plan now asks for the tools' reports itself: they were read only
once a progress view had been opened; read in code, not run). Two tests changed with the
columns: studyPlans (Work, Tasks), studySubjects (Guide Pages).

*Decided by Claude, for him to overrule:* a day he changed keeps its
Tasks and takes no new work; shares follow the planned
hours of the plan he follows; a unit with no page count takes an average
share; a catch-up day gets no new work; tasks are one line per day
joined by "; ".

*Not done:* Problems, Mixed and Hard Ones placing is checked only as
arithmetic by unit tests (counts handed in); where the counts come from
(Progress, "hard" as its poor state) is not tested, and "problems 1 to
12" are positions in that count, not the tool's own numbers. The new
columns were not looked at by a UI review; a phase's
fit (hours against the work at his pace) is not yet said; Today
(piece 4) shows none of it yet. Only his machine can show his real guide
PDFs' page counts and his Problems by paper.

**Piece 4 shipped: Today (2026-12-03).** Commits `847e8ed6` (the
acceptance probe, before the build), `30e875af` (the build), `b5fea28d`
(what review found), and the claim check's fixes after them.

*What is built.* Study's Home, on each subject's card with a plan:
- "Week N, Day M" (weeks counted Monday first from the week of the
  plan's start; the day today's place among this week's study days)
  and the phase, then today's tasks from Days' Tasks, a line each.
- Each task has a tick (kept by Study in st_task_marks, migration
  study_012; it survives a restart and Study off and on) and, when it
  names something, Open: a reading opens the unit's guide PDF at the
  task's first page (page 1 for "…, continued"), notes the unit's page in
  the Notes database, a practice exam its file, problems the unit in
  Study (that last one never driven by a probe). When there is nothing to
  open, it says so. "k of n done" counts today's.
- Tasks of the last seven days left unticked show too, marked "from
  yesterday" or with their weekday; ticked, they leave.
- A tick is kept by what the task is (reading Mack, notes on Venter, the
  hard problems), so it outlives the plan moving a range or a count, not
  a change of the work; a second part of the same work on one day (two
  runs of one unit's pages) has its own tick. With today's tasks shown,
  the weakest-first list steps aside (not when only leftovers show).

*How it was checked.* The acceptance probe
`tests/probes/study-today-acceptance.mjs`, written before the build by
an agent that did not build: 24 of 24 on the real app (6 ground checks;
keys, mouse and Space and Enter on the ticks; a restart; Study off and
on; the clock moved a day by time zone; Open landing on the guide at
page 4). The placing probe 24 of 24 after the fixes; the plan probe 92
of 92 and intake 15 of 15 on `30e875af`. Unit suite (787 files;
`studyToday.test.ts` new). A bug review and a UI review that did not see
the build, then the skeptic: fixed what it reproduced or traced and said
matters (Home kept old task words when only the Tasks changed; a tick
was lost when a range or count moved; Open said nothing when there was
nothing to open; ticking off the last leftover took the focus out of
the page). Of these, only the tick change has a unit test; the others
rest on the code. A first fix that held a ticked day's words was undone:
the probe showed it kept reading on a day made a rest day. The claim
check then found that keying ticks by what a task is merged two parts of
one unit on one day into one tick: fixed, with a test. studyPane changed
with the piece (18 tables, 43 commands); studyToday is new.

*Reported and left (UI review, judged look only):* the phase is said
twice in the card; "Week N, Day M" is as large as the subject's name; an
"Open" on every line; "from yesterday" sits at the line's right edge;
the count covers only today's tasks; on a day that is not a study day,
leftovers show without a heading and the weakest-first list shows too;
"k of n done" is likely not announced (its live region is drawn anew).
These belong to the card's look, to be drawn again with him.

*Found on the way:* study-walk-acceptance failed ten more checks since
piece 1 (its New Subject step looked for "Sources folder", renamed
Materials) and five older ones. A verifier corrected the probe where it
was wrong, conditions kept (`8c06eedb` the folder control's wider name,
`ea05298f` past rows compared only on the dates the probe holds,
`873af07c` a finger's tap made after the app is in touch mode): 74 of 74.
Two app problems it found: New Subject opened within a second of closing
another Study sheet came up behind the old tab (a focus return still
trying pulled it forward; fixed: a new sheet stops it; phase 0 then
passed three runs of three); and the first touch after using the mouse
reflows the sidebar's rows under the finger, so the tap can land on
another row (core frame, reported, not fixed). getting-around-study:
78 of 78.

**Piece 5 shipped: coverage quizzes (2026-12-04).** Commits `db70964d`
(the acceptance probe, before the build), `6a75db3c` (its verifier's
correction of one check), `d8b1c65f` (the build), `2a53a483` (what review
found).

*What is built.* In Worksheets, Quizzes has "New Coverage Quizzes…" (also
a command, `worksheet.newCoverageQuizzes`, which the AI may call). It asks
how many quizzes (15 to begin with), then how many problems in each (the
bank over that count, rounded up); a bad entry keeps the box open with a
reason. It saves "Coverage 1 of N" to "Coverage N of N", listed in order,
each a quiz like any other, and says what it made. Every paper is in every
quiz that has room for one of each; the rest of a quiz follows a pass of
the bank in which each paper is spread by its size, so the whole bank is
used before a problem comes again (a paper too small to last the series
repeats sooner, as it must to be in every quiz); no quiz holds a problem
twice. A new series replaces an earlier one's quizzes not yet begun
(nothing rated, skipped or marked, and not the one open); begun ones stay.
In Study, a phase's Work can be Quizzes: it places "Coverage quiz k of N" on the phase's study days, spread
like the practice exams, N the phase's Items or 15. A new plan, or a plan
opened while Worksheets is on, offers Quizzes only when Worksheets'
command `worksheet.newCoverageQuizzes` exists; a plan that already offers
it keeps it when Worksheets is turned off, and placed quiz tasks stay.
After a problems workbook import, the Problem Bank now opens at once (it
waited on the notice); the other Excel import no longer waits either and
opens Worksheets' home as before.

*How it was checked.* The acceptance probe
`tests/probes/coverage-quizzes-acceptance.mjs`, written before the build
by an agent that did not build: 24 of 24 on the real app after the review
fixes. Its verifier corrected A5 (it read the size's default against 15
when the boxes come one after the other; it now reads it against the count
typed). The placing, Today, intake and syllabus probes
passed 24, 24, 15 and 26, run again after the review fixes on
2026-12-04 together with this probe ("24 checks: 24 ok, 0 FAIL", and so
on for each; the output is not kept in the repo). Unit suite 789 files passed, 3 skipped (792), after the review fixes;
`worksheetCoverageQuizzes.test.ts` new, `studyPlacing.test.ts` grown. A
bug review, a modularity review and a UI review that did not see the
build, then the skeptic, which reproduced: quizzes lacking a paper when
papers differ in size, or at the end of a pass (fixed; a test over 200
draws on the reviewer's banks, which fails on the first draw); a begun
quiz with marks deleted by a new series, and an open one coming back as a
duplicate (fixed on the code, with no unit test; a quiz only looked at, with time
logged but nothing rated, still counts as not begun and goes, its time
rows kept by problem); Quizzes offered with Worksheets off (offered now
only while Worksheets' command exists, as audit item 15a gates
Flashcards' review; unlike 15a nothing redraws when a tool turns off). It refuted that study time was lost. The
UI review found no rule broken; its two notes (a bad entry closed the box
silently, nothing said what was made) were taken.

*Reported and left:*
- Today has no Open for a coverage quiz task: Study cannot open a
  Worksheets quiz without a contribution point for it, which is not built.
- The two halves meet by words and one command name: Study checks for
  `worksheet.newCoverageQuizzes` (as it checks `flashcards.addCards`) and
  writes "Coverage quiz k of N"
  from its own Items (or 15), not from the series Worksheets made, and
  counts a quiz placed, not finished. Worksheets offering its series
  through a contribution point (the work-provider seam) would join them.




**Piece 6 shipped: breaks and PTO when the plan is made (2026-12-04).**
Commits `a406dcc4` (the acceptance probe, before the build), `f6652e92`
(the build), `6684be83` (a date can be typed in the calendar), `bd7fd017`
(the probe's verifier fixed a fault of the probe's own), `306e2028`, and
`b8f666fd` (what review found).

*What is built.* New Plan has a Breaks box: Add a Break gives a row with
its name ("PTO") and its first and last day, each picked on the app's
calendar (arrows, Page Up and Down, Enter) or typed into the calendar
(YYYY-MM-DD, Enter); Remove Break N takes it away. Any number of breaks.
The line under the week counts them as he picks: the days off before the
exam and the days of breaks, each day once however they overlap, and each
plan's hours. Check Every Day lists every day of the plan before anything
is made: its date, Study, Rest, Days off or the break's name, and its
hours. A wrong break (ending before it starts, outside the plan's dates)
is said in words naming it, as soon as it is picked and again at Create,
and nothing is made. Create writes each break as a dated Rest phase under
his name (it keeps its dates when the exam moves; the days off before the
exam still move with it), and Days has those dates as rest with no hours.
In the core, for every tool: extensions can use the kit's date field
(`api.ui.createDateField`), its calendar takes a typed date, and Tab stays
inside an open date or time picker.

*How it was checked.* The acceptance probe
`tests/probes/study-breaks-acceptance.mjs`, written from the request by an
agent that did not build, while the build was being written (the builder
read it only once it was committed, 37 seconds before the build's
commit); its commit message gives its run on the app before: the 3
ground checks passing, the piece's 22 failing. 25 of 25 on the build after
the review fixes (output not kept) (keys and mouse, the calendar's keys
and typing, two breaks added and one removed, the totals as numbers,
every day listed, nothing made before Create, four wrong breaks refused,
overlaps counted once, the plan's Phases and Days after Create). After the fixes the plan probe passed 92 of 92 and the keyboard audit on the sheet gave 0 of every kind (output not kept). The audit's seed opens the sheet with no break and the day list closed, so it did not reach the break rows, the calendar's typed field or the day list; the probe's A4 walks those by Tab. touch-drag-probe was not run (the piece adds no drag). Its
verifier changed it once, for a fault of its own (it clicked a control it
had read without its place on screen, which fails on any build); no check
or expected value changed. F3 (a day both in a break and among the days
off shows the break's name) was met by the build, not by loosening it.
Unit tests: `studyPlanBreaks.test.ts` new; `dateTimeField.test.ts` grown
(typing a date, Tab kept inside: the second seen to fail on the code
before; it runs without layout, so it shows Tab does not leave the picker,
not that it goes round its controls). studyPane's command count went 43 to 46 (the sheet's three
hidden commands). Reviews by agents that did not build (bugs, modularity,
UI), then the
skeptic: fixed what it reproduced and said matters (the line under the
week counted a break over the days off twice; two breaks could share a
name after a removal; Tab left an open calendar and the sheet). The name
fix has no test: A4 adds two breaks without removing one first. The
reviews' output is in their commits' messages only. Not tested at all: a
break keeping its dates when the exam moves (read in code: breaks are
written with no Follows, which the plan leaves where they are).

*Reported and left:* a date typed with a year under 100 ("0027-04-20")
is taken and shown as 1927 (refused anyway as outside the plan); a wrong
typed date is marked but not announced; two unnamed breaks are both
"Break" in a refusal; the break dates have no visible "First day" and
"Last day" words (their names say so); a removed break's controls stay
registered until the sheet closes; the sheet's own Exam and Start dates
are still typed fields while breaks use the calendar. Check Every Day
shows "Study" on a study day, not its phase (piece 7 adds the phase).
PTO is written as a Rest phase, as the plan for this piece said; the
Holiday kind gives no hours either and was not used.

**Piece 7 shipped: phases at the start, sized from the material (2026-12-04).**
Commits `393f3d80` (the acceptance probe, before the build), `94a4224d`
(the build), `be41efa4` (the fix for the probe's first 9 failures),
`3056538f`, `302cce3a`, `7d680f12`, `5a8a8f2c`, `aa624b13` (review fixes
and the box's layout), `3e866b26` and `e599badb`
(the probes' verifier fixed faults of the probes' own).

*What is built.* New Plan has a Phases box after the week and the breaks.
It reads what the subject holds (its units' guide pages, the problems a
tool reports for it, its practice exams) and proposes the phases in study
order: Read the guides, Notes, Problems, Every problem mixed, The hard
ones (the problems he rated hard, never fewer than a quarter of the
problems), Practice exams,
back to back over the study days (breaks and days off at none), each run
of days in proportion to the hours it needs. Each phase is two lines of
labelled fields (Name, Work; First day, Last day, Minutes each) and a line
of its numbers: what it holds ("36 pages"), the hours it needs and the
hours it has, and Fits or "N h short" (semibold, with a bar in the warning
colour). A day two phases share counts for the one that starts first, as
the plan's days give it. He changes any of it, removes a phase or adds one
(named by its Work, "Problems 2" when taken); Work offers what the subject
holds. While he has changed none, the phases are proposed afresh as the
dates, the week or the breaks change, never under him while he is in a
phase. A screen reader hears when a phase turns short or fits again, once.
Check Every Day names each study day's phase. Create writes his phases as
the plan's Study phases (Work, Items, Minutes per Item); with no material
found the sheet says so and the plan keeps one phase from start to exam.
From piece 6's leftovers: break dates now have visible First day and Last
day labels and read in full.

*How it was checked.* The acceptance probe
`tests/probes/study-phases-acceptance.mjs`, written from the request by an
agent that did not build and committed before the build: 31 of 31 on the
final build, twice (`test-results/piece7-runs/phases-e3.txt`,
`phases-e3-run2.txt`; not committed). On the first build it failed 9
(Check Every Day said "Study", an added phase had no name), seen in this
session's run (its output was overwritten by later runs); `be41efa4`
fixed them. Its verifier changed it twice, for faults of its own:
it clicked fields hidden under the sheet's fixed footer (which also made
the plan probe fail 52 checks when the box first sat above the week:
seen in this session's runs, output overwritten; the box was then moved
below the week, where it belongs, and the plan probe passed before the
verifier's fix), and
it clicked the Work list while its own scroll was still landing, which
closed the list (E3). No assertion, check or expected value changed. The
breaks probe 25 of 25 and the plan probe 92 of 92 on the final build,
after the footer fix (`3e866b26`) and before the E3 fix, which changed
only the phases probe. The keyboard audit: 0 of every kind, except 3 low-contrast
spots in light mode that are Budget's and Flashcards', not Study's; its
seed opens the sheet with no exam date, so nothing is proposed and the
audit saw no phase rows: the rows' contrast (the warning bar included),
focus and names were not audited there (the phases probe's A1 checks
their focus and names). touch-drag-probe: all ok, but its seed made no
Study subject, so it covered nothing in Study. Typecheck, the full suite (10308 passed) and
the build pass (seen in this session; output not kept). Unit tests:
`studyPlanPhases.test.ts` new (10 tests; the shared-day fit seen to
fail on the code before; the name test failed before only because its
function did not exist). studyPane's command count
went 46 to 48 (Add and Remove a Phase, hidden). The breaks test's
expected sentence under the week changed with the copy ("Phases are rows
you add after." taken out); no assertion dropped. Two rounds of review by
agents that did not build (their output is in the fix commits' messages
only) (bugs, modularity, UI), then the skeptic: fixed
what it reproduced and said matters (overlapping phases said Fits while
short; "guide guide pages"; phase numbers that climbed with every
proposal; the summary line saying phases come after; the box redrawn
under him; every phase announced on every keystroke; the warning colour
below 4.5:1 on light palettes) and, as he asked to finish every case,
what it reproduced and said does not matter (the Work lists rebuilt on
every keystroke; a stale material read; the row controls never disposed;
fixed label spacing). Read in code and unit tests only, not seen in a run: the announcement
when a phase turns short (and it is not said again if the same phase
turns short twice with the same words), the proposal held while he is
in a phase, phases proposed afresh as the week or breaks change before
he edits one (the probe checks the proposal once), "Problems 2" naming,
the Work list offering what the subject holds, the two-line layout and
the break dates read in full (seen in a screenshot, not measured), and
the narrow two-column layout (not seen at all).

*Reported and left:* removing a phase redraws the others, so a minutes
field he had emptied shows 0 (it already counted as 0); the small field
labels use a different grey from the sheet's row labels (secondary text,
not muted). No coverage-quiz
phase is proposed: quizzes join through a contribution point first.

**The rest, in the order it is built (asked 2026-12-04: "Plan the rest of
that work from my notes and execute").** Pieces 6 and 7 shipped (above).
The order of what is left was reset the same day, after his ask: "ensure
that you have done enough to make a system that is aligned with itself and
the app at large. That it is intuitive for the user, easy to use,
practical, flexible ... if it makes no sense to our user how to use it,
then we have nothing", and "why do we have all these gaps if I already
shared my vision with you before". The answer given: each piece was checked
only against itself, never against his journey; the agreed core's "done
writes back to the plan and the Work Log" and "each opening its tool at the
right place" were not finished; small leftovers piled up. A newcomer walk
on the built app (2026-12-04, screenshots in
`test-results/study-walkthrough/`, not committed) found: no task list for
the day and no tick; reading a guide records nothing; the Study button on a
reading day opens an empty question session; the plan changed only in raw
tables with no guard (a Saturday of 56 h taken silently); missed work moved
quietly; the workbook and practice exams placed nowhere; one word for
several things; a new tab for every action.

**His decisions (2026-12-04):** a tick logs the task's planned minutes to
the Work Log, the number his to change on the task; the older
per-document side (Materials, Sessions, Question Banks, Weak Spots, Marked)
goes under each paper of a subject, and the sidebar shows places, not
lists; the words are Paper (was unit, reading), File (a paper's or the
exam's files, was material) and Break (PTO, a holiday, the days before the
exam), Floor, Standard and Stretch kept and explained where shown.

**From now on every piece also keeps a journey acceptance probe passing**
(`tests/probes/study-journey-acceptance.mjs`, written from his words by an
agent that builds nothing, before piece A): a subject made with its plan,
Week 1 Day 1 with its tasks, each task opened in its tool and ticked, the
tick counted, an undone task still there the next day, the plan changed in
Study. A leftover is fixed or put on this list with his words, never only
in a piece's record.

A. *The day loop.* Today lists the day's tasks under "Week N, Day N" and
   the phase; each opens its tool at the right place (the guide at its
   page, the problems or a coverage quiz in Worksheets, the practice exam);
   a tick logs the planned minutes (his to change) to the Work Log and
   counts in progress and the plan; an undone task stays on Today, marked
   with its day, until he moves it; Study's button and the app Home card
   open today's tasks. (Takes in old 11, the tasks in his blocks with
   minutes, and old 12's Open on a quiz task.)
B. *A subject in one go.* New Subject brings the workbook, the cookbook
   and the practice exams into their tools by paper (through the
   contribution point of piece 2) and makes the plan in the same flow
   (old 8); papers in the syllabus's order; it ends in Study, on the
   subject. Coverage quizzes join through a contribution point, so Study's
   count follows the series made (old 12).
C. *Changing the plan in Study* (old 9): the New Plan sheet reopens on the
   plan (dates, breaks, phases, the week) with its checks (no 56 h day
   unasked, a break longer than a week asked); a short guide reached from
   the plan; the same changes through a Study AI tool in chat.
D. *Places and words* (old 10): the sidebar is places (Today, Plan,
   Progress, the papers by section, Settings); a place reuses its tab; the
   older per-document side lives under each paper; the words Paper, File,
   Break everywhere, and the plan's own words explained where shown.

**Piece A, the day loop, built 2026-12-04** (commits 406109d6 and
635659e8 on `dev`). What changed for him on Study's Home:

- *Minutes on each task.* Every task says its minutes: its share of the
  day's planned hours by its size (pages, problems, a count; an exam, a
  quiz or a paper named whole counts as the average of the day's sized
  ones), so the day's tasks ticked come to about the day's hours (each is
  rounded on its own, at least a minute; a task carried or moved keeps its
  own day's minutes and counts on the day it is ticked).
- *A tick is logged.* Ticking a task writes one row to the subject's Work
  Log (Tool Study, Kind Reading, Notes, Problems, Practice Exam or Quiz;
  the paper related for a Read, Notes or a paper's problems task, none for
  an exam, mixed, hard ones or a quiz; dated the day he ticked it), so the
  plan's Done and
  Progress follow. On the ticked task the minutes become a field; what he
  types there is what the row holds. Unticked, the row is taken out,
  unless he changed the row in the Work Log himself (then it is his).
  A Read tick's minutes come off the reading clock's time for that paper
  and day, so a minute is not counted twice and the clock's time beyond
  the tick stays as Reading. A Notes tick takes nothing from it.
- *Undone tasks stay.* A task not ticked stays on Today, marked with its
  day ("from yesterday", the weekday within a week, the date after), for
  as long as it is undone: the seven-day limit is gone. Move to Today puts
  it among today's tasks without the mark (kept in Study's own table
  `st_task_moves`; its tick stays its own day's).
- *Open lands in the tool.* A Read task opens the guide at its page (as
  before); a practice exam its file (as before); a problems task, mixed
  problems, the hard ones and a coverage quiz now open in Worksheets on
  just that work: a paper's problems in its range started as a quiz under
  the task's words, a count drawn from every paper, the problems rated
  hard, the quiz of the series. This goes through a new optional method
  on the core's progress providers, `openWork` (described in the
  extension authoring guide); Worksheets implements it, Study asks each
  provider in turn and names no tool.
- *The main buttons.* Study's button on a subject opens the first task not
  done (the oldest carried first) in its tool, or says it cannot and
  lists what may be missing (the message Open gives); with no task it
  starts a session as before. The app Home's Study card says Open Today and opens Study's
  Home when the plan placed tasks.
- *Progress* shows each paper's logged time beside its name.

How it was checked:

- The journey probe, runs 0 and 1 (ground and A1 to A8), on the real app
  (Linux, the probe's fixtures, a scripted model for the syllabus only, a
  time-zone switch standing in for the next day): 16 of 16 ok on the
  final code (635659e8), and 16 of 16 on an earlier uncommitted tree. It
  was written before the build by an agent that built nothing and has
  one commit (9cc5b336). What it saw: Week 1, Day 1 with minutes on each
  task; a tick's Reading row and Days' Done; untick and re-tick; the
  minutes field; the main button and Open Today; from yesterday with
  Move to Today; a Read task at its page, the practice exam's PDF, a
  paper's problems (that paper's only) and quiz 1 of the series of 15;
  the paper's time on Progress. Not seen on the app: the range of a
  problems task, mixed and hard tasks opened (no run sets that Work),
  rows of other kinds than Reading, the focus fixes (read in code).
- Unit tests: task minutes, carry with no limit and moves, what each
  task's words parse to (studyToday; what Study then opens, stTaskOpen,
  has no unit test); the tick's row, untick removal, the reading clock
  less the tick, minutes by paper (studyWork); Worksheets' range, draw,
  hard ones and series quiz (worksheetProgressProvider). Full suite (791
  files), typecheck and build passed in the session on the final code;
  the output was not kept.
- Reviews by correctness, modularity and access reviewers that did not
  see the build; the skeptic tried each finding. Fixed, as confirmed and
  mattering: a Read or Notes tick wiped the reading clock's measured time
  (C1); the Study button did nothing when the next task could not open
  (C3); focus fell out of the page after Move to Today (A1) and left the
  minutes field after Enter (A2).
- Sibling probes: study-plan, study-phases, study-breaks and touch-drag
  passed on the build before the review's fixes and again on the final
  build (2ccd3e78, the code of 635659e8): 92 of 92, 31 of 31, 25 of 25,
  touch drags all ok. The keyboard audit's first run hit a 25-minute cap in its touch
  part; the rerun on the final build reached 162 screens, none of
  Study's with a finding, touch 0. Its seed ticks no task, so the
  minutes field and Move to Today were not on any audited screen: those
  two are unchecked by the audit.

Checks changed, with the reason (the stop hook names them):
`tests/unit/studyToday.test.ts`, the carry test now expects a task older
than seven days (his decision: it stays until moved), mixed, hard and
quiz tasks now open (they had none), and a problems task's target carries
its range (from, to; extended, nothing taken out); `tests/unit/studyPane.test.ts`, 19
Study tables (st_task_moves) and 51 commands (Move a Task to Today, Change
the Minutes of a Ticked Task, Open the Next Task of a Subject).

Reported and left (the skeptic found them real but not mattering in his
use): an old tick (before this change) shows its planned minutes but has
no Work Log row until he types a different number; a non-whole number in
the minutes field is put back with no message (the extension kit's
createInput has no validation or change hook: a kit gap); typed minutes
can be lost if Home redraws in the second after a tick; the paper's time
on Progress sits inside its button, so it is read as part of the
button's name; a tick whose day is past and whose paper has that day's
Reading row could count twice (no ordinary path reaches it). The modularity
reviewer's point that `openWork`'s kinds are Worksheets' two: an extension
in JavaScript can take any kind, but the core's type and the guide name
only problems and quiz, so a typed tool or a documented new kind needs
the core changed; left as it is until a second tool wants a kind.

Found and not of this piece: the plan's Quizzes phase placed "Coverage
quiz k of 36" while Worksheets made a series of 15, so a quiz task opens
quiz k of the series that exists (piece B makes Study's count follow the
series); the keyboard audit's two unfocusable segments in Media
Organizer's place and three light-mode contrast spots in Budget and
Flashcards; four older probes stop in their own setup (study-today,
study-placing and coverage-quizzes look for the phase "Start to exam",
which New Plan makes only when it proposes no phases, and it now
proposes them; study-work fills a Sources folder field New Subject no
longer has), and study-progress fails 4 of 87 (7.2 to 7.8, Also Called).
study-today and study-progress fail the same way on the build before
this piece (9cc5b336: 23 of 24, 4 of 87); the other three were not run
there, so that they are the probes' own is read from their messages; study-progress's may be the app's:
Units' Also Called cell opens an editor but what is typed is not kept
(not looked into in this piece; a leftover for him to order).

Only his machine can show: the time zone shift for "the next day" stands
in for a real night on Windows; the reading clock against a real PDF read
for an hour; his own model.

**Study as built is rejected; redrawn as five choices, 2026-12-05.**
Nothing below is agreed until he gives a letter for each choice. No code
changes until then.

His words, 2026-12-05 (spelling corrected): "I do not like the way Study
is currently built. It still feels unintuitive." "The work you have done
is unusable as it is. Maybe basing it off canvas databases was the wrong
thing. You seem to have created surfaces that are just showing
information, they are not interactible. The only interactible thing is
the database pages. Home looks underwhelming. Plan looks overcomplicated."
"Did you even research how other study app UIs are built?" Then: "you
have heard the complaints, let's work."

What the app is today (read in code by an Explore agent, not run): Plan
has one in-place control (which of three plans); the New Plan sheet is
editable only before Create; exam date, weekly hours, breaks, phases,
paper order and names change only in database rows; Progress has one
control (the sort); Home has ticks, minutes, Move to Today and the
calendar chip, but no way to add, edit or reorder a task. Likely bug,
read not reproduced: swapping two days on Home's calendar does not move
their tasks. About 1,300 lines in Study exist only to keep Study and its
tables in step (`27-subjects.js`, `29-plans.js`, the reconcile parts of
`13-plan-model.js` and `12-subject-model.js`), plus the core's
`databaseDoor.ts` and `canvasDatabasesBridge.ts`, which only Study uses.
Nothing outside Study reads those databases. The pure models (10, 11, 17,
18 whole; 13 to 16 and 19 mostly) would survive a change of record.

The bar, read 2026-12-05 from each vendor's own help pages or manual:

- A day: Sunsama (opens on today; planned and actual time; a timer from
  the task; planned counts when no timer ran; rollover), Things (an
  ordered list, "pick whatever is at the top", drag to reorder), Todoist
  (an overdue row with one Reschedule), TickTick (Start Focus from a
  task), RemNote (one Practice button carrying the number; each row has
  its own Practice; each count is a door), Anki (deck counts, Study Now),
  Duolingo (one path).
- A plan: Shovel (time available first; "cushion", signed spare hours;
  Replan), Rising Fellow (hours per week, surplus and deficit, first
  pass, second pass, final month), The Infinite Actuary (plan from the
  exam date; headings as questions; a panel beside the lesson), Sunsama
  (moves with a message and Undo), Reclaim (a preview before a replan is
  applied), Notion and Todoist (drag to move, drag an edge to resize),
  RemNote (the exam plan "answers one question: are you on track?"; a
  banner that proposes a fix when behind).
- Structure: Coaching Actuaries (exam date, study days, rest days;
  section scores that drill down), Microsoft (five or fewer top-level
  places; list with details), Apple (two sidebar levels at most), NN/g
  (direct manipulation with a non-drag route; progressive disclosure;
  empty states that give a way to start; dashboards are for reading).
- Not read: Motion and My Study Life (unreachable); the help centres of
  Coaching Actuaries, Shovel and UWorld (not allowed from the cloud
  environment; public pages read instead); Notion's help; RemNote's two
  exam scheduler articles; Anki's browser page.

The page of choices: https://claude.ai/artifact/UVNG5Z6NX9vW3BuTzvoHyo
(source kept only in the session's scratchpad; the exam date drawn is an
example). Claude's picks, none of them his yet:

1. What Study opens on. **1A** today as a list worked down, the top task
   Next with Start, tick, reorder, minutes, move and add in place
   (Things, Sunsama, Todoist). 1B one next step. 1C a week of columns.
2. Starting a task. **2A** Start opens the paper under a Study bar with a
   timer; the task ticks itself from the page reached or the problems
   done, and what is left moves on (Sunsama, TickTick; the self-finishing
   part is judgment, no product read does it, and it needs a
   contribution point from the PDF viewer and Worksheets). 2B today in a
   side panel. 2C as built.
3. The plan. **3A** a calendar changed directly, plan settings beside it,
   one spare-hours figure, Undo, Replan with a preview (Shovel, Sunsama,
   Reclaim, Rising Fellow, NN/g). 3B a phase line and a row per week.
   3C three questions with forms.
4. A subject. **4A** papers in a list with the chosen one beside it,
   every figure a door, Progress folded in (RemNote, Coaching Actuaries,
   Apple, Microsoft). 4B one path by phase.
5. The record. **5A** Study keeps its own record and a database is an
   export (judgment, from the code). 5B tables stay the record with
   editing screens on top. 5C own record with read-only tables.

Navigation that follows: Today, Plan, Papers. Set aside: streaks and
daily goals; three plans side by side; a plan made by the local model.
If he picks these, pieces B to D above are replaced, and each pick is
built as its own piece by `ship-piece`, acceptance probe first. No
drawing has been tried by a person.

**The first drawing rejected too; redrawn as one system, 2026-12-05.**
His words on the five choices (spelling corrected): "I want a combination
of both on 1A and C." Of the "146 days to the exam" pill: "This looks
unprofessional." "Something that is missing is how connected everything
is to the other tools. For example the calendar planner, how is that
connected to our actual calendar/planner extension?" "Study at its core
is a harness. It takes information that already exists and maps it to the
plan. Your mock-ups lack any unifying feeling. They feel like you are
overcomplicating." "You have two possible views, a view by plan and a
view by paper/content. We know that each paper will have study material,
flashcards, worksheet problems, notes." "I am in my first week of
studying, I open the app, navigate to Study, and I am taken to the home
page. Home page lays out information about the exam, week X out of X
weeks, phase 1, days to exam, progress so far, today's work. Maybe today
I am studying Mack Chain Ladder, so the information needed is set up. I
can click notes and be taken to the notes page, I can click material and
be taken to the source/Rising Fellow material. I can click practice
problems ... or click cookbook." "If a quiz is for a specific paper, not
several, it should be tied to that paper." "We are not patching, we are
building a user experience." "Think what will make a user want to come
back tomorrow." "You could even probe an ideal user experience, see if
what you have built aligns."

The second drawing, at the same link (it replaces the five choices):
one object, a paper with its doors (Guide, Source, Notes, Flashcards,
Problems, Recipes, Quizzes), drawn the same on Home, Plan and Papers.
Home: the exam set as type (week 1 of 22, phase, days, hours this week),
a line of the weeks to the exam, the week as a strip of days, today's
paper with its doors and its tasks, and "so far". Plan: the weeks to the
exam as a list, an open week being Home's strip, time off read from
Planner. Papers: a list, the chosen paper's doors as tiles, quizzes on
one paper kept on that paper, and a "Whole exam" group for the Cookbook,
coverage quizzes and past exams. A day that closes with one line and
tomorrow's. Nothing in it is agreed.

What each door can be tied to (read in code by an Explore agent, not
run): files open at a page (`editors.openFileEditor` with `reveal`);
notes are a canvas page per paper (`canvas.openPage`); Worksheets
problems carry `paper` and open through `openWork`; quizzes are
`ws_quiz_session` and only the coverage series exists, across the bank;
the Cookbook is whole-exam, with `recipe_paper` on problems; Flashcards
cards carry tags and a source file, decks open by place address, and its
progress provider has no `open`; Planner has events with `sourceProvider`
and `sourceId`, and a registry (`planner.getRegistry`) with sync
providers and its data service, of which Study uses only day-load
badges. To build: the viewer reporting the page reached, a quiz saved to
one paper, a paper's recipes, a paper tied to its cards, Planner events
read as time off and study days written as events, each through a
contribution point.

Asked of him: whether this is the system; calendar both ways (Claude's
pick) or read only; Study's own record (5A). Proposed: the route on the
page becomes the acceptance probe.

**He said go on the second drawing, 2026-12-05.** His words (spelling
corrected): "I am fine with this plan, just make sure the plan creation
and all that is updated to the format you suggested. If we can make this
more streamlined by not relying on canvas pages for this, then we do
that. Logic for adding breaks, moving unfinished things, and even adding.
For example, I will often plan to study a specific topic on a day, user
should have full control of that. The system should not fight the user."
So agreed: the one-system drawing (Home, Plan, Papers, a paper with its
doors), Study's own record in place of canvas databases, and the
calendar both ways (Claude's pick, covered by "fine with this plan";
his to overrule). Pieces B to D above are replaced by the pieces below.

Rules that follow from "the system should not fight the user" (Claude's
reading of it, his to overrule):

- What he places stays placed. A task, a paper put on a day, a day's
  hours, a day off: each is pinned, and a replan moves only what Study
  placed (Reclaim pins a manual move the same way).
- Study never reshuffles on its own. Unfinished work shows on the next
  study day as a carried row with Move to Today, Tomorrow, or a day he
  picks; nothing is dropped and no other day changes. When the plan no
  longer fits, the spare-hours figure goes negative and offers Replan…,
  which shows what would move before anything does, with Undo after.
- Adding: Add Task on any day (a paper or none, a kind, minutes), and
  a paper put on a day (drag, or a menu) fills that day with the paper's
  next work and pins it.
- Breaks: read from Planner when it is on, or added in Plan over a day
  or a range; adding one shows where its tasks would go first.
- New Plan is the same format: exam date, hours a week, study days,
  time off, paper order by drag, then a preview that is the Plan screen
  itself with its spare hours. It creates no database pages.

The pieces, one to a session, each by `ship-piece`, the acceptance probe
being the route on the drawing as far as that piece reaches:

1. The record. Papers, plans, days and tasks in Study's own tables;
   existing subjects, plans, ticks and log carried over; the screens as
   they are read it; the code that kept tables in step removed; Export
   to a Database… on demand; chat tools for Study registered by Study.
2. Home in the drawn format: the exam line, the weeks line, the week
   strip, today's paper with the doors that exist (Guide, Source, Notes,
   Problems, the Flashcards count), tasks added, edited, reordered and
   moved in place, the carried row, so far, the day closing.
3. Plan: the weeks list, an open week as the strip, a day's hours and
   day off, breaks, a paper pinned to a day, spare hours, Replan with a
   preview, Undo; New Plan in the same format.
4. Papers: the list, a paper's doors as tiles, the whole-exam group,
   Progress folded in.
5. The doors still to build, each through a contribution point: a quiz
   saved to one paper, a paper's recipes, a paper tied to its cards.
6. Planner both ways: events read as time off, study days written as
   events that open the day in Study.
7. Start: the Study bar over the material, the timer, a task finishing
   from the page reached or the problems done.

**"Build it all. No stops." (his words, 2026-12-05).** So the seven
pieces are built in one run, against his own one-piece-per-session rule,
by his word. A design pass over the code (a Plan agent, read not run)
changed the order to six pieces, because making the old screens read the
new record would mean an adapter for screens the next pieces delete:

1. Record and Home. `study_014_record.sql` (`st_papers`,
   `st_paper_files`, `st_paper_ties`, `st_plan_phases`, `st_plan_days`,
   `st_plan_breaks`, `st_tasks`, `st_work_log`, `st_plan_undo`,
   `st_import`, columns on `st_plans` and `st_subjects`); a one-time,
   idempotent import from the canvas databases and from `st_task_marks`,
   `st_task_moves`, `st_work_rows`, which never writes or deletes a
   canvas page; tasks and days owned by the record; Home as drawn with
   the doors that exist. Papers stay canvas-owned until piece 3, pulled
   one way. The old New Plan sheet stays one piece longer.
2. Plan and New Plan on the record: weeks list, day strip, hours, day
   off, breaks, a paper pinned to a day, spare hours, Replan with a
   preview, Undo. `29-plans.js` and the old plan views go.
3. Papers, New Subject on the record, Export to a Database…;
   `27-subjects.js`, the subject, unit and progress views go; the
   core's database door shrinks to what Export uses.
4. Doors: `figure`, `saved` and more kinds of work on the progress
   provider seam; a quiz on one paper and a Recipes provider in
   Worksheets; Flashcards opening a paper's cards.
5. Planner both ways through a new core point for calendar sources.
6. Start: the Study bar, the timer, the page reached reported by any
   editor through its open-editor descriptor.

Rules of the build: a task moves in a replan only when Study placed it,
it is not pinned, not done and not in the past; a snapshot is kept for
Undo. Tests and acceptance probes of a replaced surface are retired by
the verifier, with the reason, before that piece is built; each is
named in the piece's record. Kit gaps to fill in the core first: a
number input, reorderable rows with a key and a menu route, an anchored
popover, a day strip, a button with a trailing figure.

**Piece 1 shipped: Study's record and the new Home, 2026-12-06.**
Commits `27c0a3e7` and `b011f81e` (the acceptance probe, before the
build), `9e300f37` (the record and its import), `26003e2e`, `a3925e72`
(kit: number field, reorderable rows, day strip, button with a figure),
`7bf6b746` (Home), `2d3a67ce` (the review's fixes).

- What is there. Study keeps its own tables (`study_014_record.sql`);
  the old plan is imported once, never writing or deleting a canvas page.
  Home shows the exam line (week of weeks, phase, days to go, hours this
  week), the phase bar, the day strip, today's tasks with a tick, minutes
  and a menu (Move Up, Move Down, Move to Today, Tomorrow, Move to…,
  Change Minutes, Remove with Undo), carried rows for unfinished work,
  Add Task, "So far", and the paper card with its doors (Guide, Source,
  Notes, Problems where a tool holds them). Pressing Study's icon opens
  Home through a new core point, `api.views.onDidPressContainer`.
- How it was checked. `tests/probes/study-home-record-acceptance.mjs`,
  48 of 48 on the real app, unedited by the builders. Typecheck, build
  and the full unit suite pass. Three reviewers who did not see the
  build, then a skeptic; twelve findings fixed, each with a test except
  the lost tick, which was reproduced on the real app (2 of 4 presses
  lost before, 0 of 4 after). The verifier's keyboard probe on Home with
  tasks: 28 of 28, dark and light. Touch drag of a task: 3 of 3 by the
  verifier's finger script. `getting-around-study-acceptance` 78 of 78.
- Not finished or not run. The keyboard audit was killed by its hour
  limit in the light pass: every Study screen it reached reported 0; no
  totals line. Light-mode low contrast was seen on two Budget screens
  and one Flashcards screen, not compared with before. Its seed still
  makes a plan through the old sheet and so reaches no Plan screen.
- Decided, his to overrule. A new tick writes only Study's log, so the
  old Progress view does not count it until piece 3. Carried rows have
  no tick; they are moved first. Home shows the plan with the soonest
  exam. "Move to…" is a list of the next 14 days. Pressing the icon does
  not replace a Study tab or sheet that is in front. A flashcards task
  shows no Start until piece 4, because Flashcards cannot yet open a
  paper's cards. Open Plan shows Home until piece 2 builds Plan.
- Reported and left. The import can overwrite a log row he changed
  between two imports; the import waits at most a fixed time for the old
  sync; task kinds are a fixed list; an out-of-range minutes value snaps
  back without a word; the day's progress is not in the strip's spoken
  label; the drag grip is 9 by 14 px under touch (keys and the menu also
  reorder). `study-places-review-fixes-probe` H6 fails: it takes Home's
  tab for a subject page. "Day 1 of 3 on this paper" is not drawn.
- Corrected by the claim check, 2026-12-07. In this piece Study's icon
  opened Home only by mouse or finger: Enter or Space did not fire the
  press (fixed in piece 2, `57bf277e`). Changed since: Move to… lists
  the days to the day before the exam; Open Plan opens Plan; the
  Progress view is gone (piece 3); the probes listed below as failing
  were retired with their surfaces; the getting-around probe now has
  58 checks. `studyPane.test.ts` also changed its command count, 51 to
  53.
- Checks changed, each for the reason given. Deleted:
  `study-today-acceptance.mjs` (the old Today, replaced; it already
  failed 23 of 24 at setup) and `study-journey-acceptance.mjs` (the old
  Home's journey, later parts never built). `study-walk-acceptance.mjs`
  lost phases 1, 2, 5 and checks 7.3 to 7.6 (27 assertions on the old
  Home); the builder removed them following the verifier's written list,
  which is the one edit of a probe by a builder in this piece.
  `studyHome.test.ts` lost 19 assertions and `studyToday.test.ts` 9 (the
  functions they tested are gone). `rawDomRatchet` does not count
  `src/ui/dayStrip.ts`, a kit control like the choice grid; no baseline
  rose. `studyRecordImport.test.ts`: one expected title changed from
  "Read Mack (1994)" to "Read Mack (1994), pages 3 to 4", which is the
  stub-upgrade fix itself. `studyPane.test.ts`: table count 19 to 29.
- Still failing until their piece: `study-plan-acceptance`,
  `study-plan-tab-probe`, `study-placing-acceptance`,
  `study-phases-acceptance` (28 of 31), `coverage-quizzes-acceptance`
  run 2 (piece 2 retires them); `study-progress-acceptance` 7.2 to 7.8
  and `study-work-acceptance` failed the same way before this piece.
- Only his machine can show: the import of his real Exam 7 plan (it runs
  once; the old pages are left as they were), and how Home reads at his
  window size.

**Piece 2 shipped: Plan and New Plan on Study's record, 2026-12-07.**
Commits `79988064` (the acceptance probe, seen to fail before the
build), `2071c872`, `adb90c02` (kit: a dialog), `300a1617`, `57bf277e`
(round one); `733be391` (round two's checks, before its build),
`b0cc17a4` to `f5bf29bc`, `81295011` (round two); `54123a3e` (the
review's fixes).

- What is there. Plan: the weeks grouped under their phases, each with
  its papers and done of planned hours; an open week as Home's day
  strip; a day's hours, Day off, a paper put on a day, Add Task; time
  off; the whole plan's spare hours; Plan Settings… (hours of each
  weekday, exam date, time off). Study's tasks move only when he asks,
  by Replan… or by Add Break…, each with a preview first. Replan…: plan
  order kept, nothing of his moved, Undo after (also after a restart).
  Add Break… shows where its days' tasks would go, then sends them on
  Add, with one Undo. New Plan…: hours of each weekday, exam and start
  in the kit's date field, time off, the papers' order by drag or keys,
  a preview of the weeks, then Create; no canvas page. Home and Plan
  share one header with the views (Papers joined it in piece 3). His
  tasks show a pin and "Yours" (named "…, placed by you"); days he set
  show a pin and say "hours set by you" or "off by you"; moves, Replan,
  Undo and breaks are announced. Pressing Study's icon by Enter or
  Space now opens Home too (`57bf277e`).
- How it was checked. `tests/probes/study-plan-record-acceptance.mjs`,
  86 of 86 on the real app (twice); the Home probe 49 of 49; the Home
  keys probe 0 problems (last run before the fix round). Typecheck,
  build, full unit suite. Two rounds of three reviewers and a skeptic:
  round one found the build thinner than the drawing, which became
  round two; round two's four reproduced findings were fixed. Keyboard
  audit on Plan, New Plan, Plan Settings…, Add Break and Replan, dark
  and light: 0 problems (on a build already holding piece 3; the first
  run found a trap on Replan, a fault in the audit's seed, fixed in
  `9fb55127`). Touch, by the verifier's script of finger events on the
  real app (scratchpad `p2/touchplan.mjs`): a Plan task moved from
  Tuesday to Wednesday, New Plan's papers reordered. Visual
  consistency: nothing found on Plan (it does not catch the cut title,
  its seeded name being short). Run logs are in the session's
  scratchpad and `test-results/`, not committed.
- Decided, his to overrule. Add Break moves Study's tasks off its days
  on Add (after showing where). New Plan is a wide dialog with its
  preview below, not the Plan screen. Enter in New Plan's name field
  creates the plan; in an hours field it only sets the number. Past
  days can be given hours; tasks cannot be moved or dropped onto them.
  No Quizzes phase (it would name another tool).
- Reported and left. Undo can return a task he ticked since to its old
  day (still ticked); a second change inside an Undo notice's life is
  what that notice undoes; Settings accept zero hours or a past exam;
  Cancel during New Plan's first seconds still makes the plan; Plan
  says time off, spare hours and Replan… both on the page and in
  Settings, where the drawing has one panel. Not fixed yet, given to
  piece 3's fix round: the cut header title, two week figures that disagree, the preview's
  rounding and possibly missing last week, plurals, US-style dates,
  and the narrow layout.
- Checks changed, each for its reason. Deleted with the old plan:
  `study-plan-acceptance`, `study-plan-tab-probe`,
  `study-placing-acceptance`, `study-phases-acceptance`,
  `study-breaks-acceptance` (their surviving behaviour is in the new
  probe); `coverage-quizzes-acceptance` run 2 and `study-walk` 7.1, 7.2,
  9.1 (the old sheet). Unit tests: `studyPlanBreaks` and
  `studyPlanPhases` deleted with the old sheet; `studyPlans` (6) and
  `studyWalkModel` (6) lost the old sheet's refusals and sums;
  `studyPane` lost scenario 17 (the old plan tab) and its command
  count went 53 to 58; `studyPlaces` and `studyHomeFixes` now expect
  Open Plan to open Plan, not Home; two
  `studyPlanRules` cases that asserted out-of-order placement now
  assert plan order. The acceptance probe was edited after round
  one's build four times, by its verifiers (by the commit messages;
  history shows no author), never to pass: a control under the
  editor's bar scrolled into view (`35c44872`); round two's 36 checks,
  with the week line counting the hours left, the agreed reading
  (`733be391`); E1 and E5 following the agreed text for Add Break
  (`07340e1a`); four click and scroll faults in the probe itself
  (`f3868856`). The Home probe was re-based on New Plan's dialog
  (`e79645b6`): 0.2 no longer wants today's reading at page 1 (New
  Plan lays work from the start), K1's old tick is written into the
  record (a plan made now is never imported), and N1 and N2, removed
  there, came back with a ground check 0.5 as a run on an old canvas
  plan (`2642334f`). Piece 3 re-based it again (`7dbf7b2b`).
- Only his machine can show: his own plan carried into the record, and
  how Plan reads at his window size.

**Piece 3 shipped: Papers, New Subject and Export on Study's record,
2026-12-07.** Commits `f3ab544e`, `63334162`, `baf21af0` (the build);
`ccf38c4d` (the first review's fixes); the fix round `51aa7e68` to
`2305e5ca`; `0fa3d4a3` (the second review's one finding). The
acceptance probe `f305f488` was written before the build but first run
only after it (`627661e0`), on the app as it was before the build:
5 ok, 47 failing; N3 already held and is kept. The order the
ship-piece skill asks for was not kept for this probe.
- What he gets. Papers: the subject's papers, each reordered within its
  section (drag, Alt+Arrow keys, or Move Up/Move Down in its menu),
  renamed, and removed with Undo. The open paper shows every item it
  holds (guide, source, notes pages, files), each by its kind and name
  with a ⋯ menu (Open, and Remove from <paper> with Undo); Attach adds
  an item; Make Notes Page only while the paper has none (then Open
  Notes and Attach Another Notes Page…). A whole-exam file that some
  tool has an offer for has a ⋯ menu: Open, then those offers, nothing
  else; a file with no offer has only its Open button. Two files of one
  name read "(XLSX)" and "(PDF)". Attach Questions Database… (Papers' ⋯
  and the subject's menu) makes his own Questions database a source of
  questions read one way: new rows come in, their words and answers
  follow the row unless he edited the question in Study, a row he
  deletes is hidden, attempts are carried once; nothing is written to
  his database. Columns are followed by their id, so renaming one keeps
  every answer, rubric and paper tie, and deleting one blanks nothing
  (a subject whose mapping holds no roles, the oldest kind, is read by
  the usual names, and a renamed column there is kept, not followed).
  New Subject makes the subject in Study's own record, from a syllabus,
  and takes a Questions database with a column-by-column mapping ("Not
  used" honoured). Export to a Database… writes the subject's papers to
  one canvas database on demand, a row a paper matched by its Paper ID,
  a removed paper's row marked Removed; questions, tasks and plans are
  not exported. His old subject is carried from the canvas once and
  then stays his: edits on Papers are not re-pulled, a renamed paper is
  not re-made, and his clocks and chats follow the paper. The page
  header is shared by Home, Plan and Papers: the title wraps and is
  never cut, "Exam on 22 January 2027" under it when a plan exists (the
  year dropped for a date this year), the views a joined control. On
  Plan: a week's done counts its own tasks, the same in the header and
  the week's row; the to-spare, over and left figures are said in whole
  hours when under 5 minutes from one (the header's and a week row's
  figures keep their own wording); a week is "over" from 5 minutes;
  the last part-week is kept; a Replan preview says which weeks stay
  over and why (his own work, never moved); plurals; dates day before
  month ("Fri 22 Jan 2027") in the kit's date field; Plan at 820 px.
  The old subject, unit and Progress views are gone; their commands
  open Papers.
- How it was checked. Committed runs: Papers 52 of 52 and Home 49 of 49
  on `baf21af0`; the intake probe 2 of 14 on `baf21af0`. Reported by
  the builder after the fix round, and by an independent verifier on
  `2305e5ca` and again on current dev (holding pieces 4 and 5), run
  logs in the session's scratchpad, not committed: Papers 52 of 52,
  Plan 86 of 86 twice, Home 49 of 49, intake 14 of 14, the Home keys
  probe 0 problems. On `571af7be` (piece 4 in): walk phases 6 and 8
  (the idle-aware clock, Enter in the setup sheet) 8 of 8, re-based on
  the record (`246e07c9`, setup and navigation only, no bound changed;
  it adds the papers through Add Paper because of the New Subject gap
  below); a new probe of the core progress seam, 23 of 23 (`ace30e07`);
  a new header probe at 1280 and 820 px, dark and light, 36 of 36
  (`ea46a96b`); the visual probe on Home, Plan and Papers (the old
  Progress and Unit commands now open Papers) at 1280 and 820 px:
  nothing found. Typecheck, build, full unit suite. Reviews: a
  correctness review (fixes `ccf38c4d`); a fix round driven by the
  piece 2 verifier's findings, the Plan probe and the Papers probe;
  a second round of three reviewers and a skeptic, whose one finding
  that mattered was fixed in `0fa3d4a3` (a renamed column in his
  Questions database wiped answers and rubrics; with it, "Not used"
  honoured and the views' focus ring no longer cut off). A keyboard
  audit run (with the seed now holding Papers' doors, menus and Tie
  pick; it did not reach every screen's popups; log not committed)
  found the core quick pick used by Tie to This Paper… traps Tab in
  its filter, shows no ring on its rows and ignores Escape from the
  page body: fixed in `04f8f3bc` (Tab moves between the filter and the
  list, the focused row has a ring, Escape closes it from anywhere;
  three tests seen failing first; the audit on the Tie pick then found
  no trap and the ring). Touch: the
  touch probe never turns Study on, so no Study drag was tried by
  finger.
- Decided, his to overrule. Imports are one way and once; the old
  canvas subject is not kept in step after. A week's done counts its
  own tasks whenever ticked. The view switch keeps its icons (text-only
  would raise the word-button ratchet). Questions edited in Study keep
  his edit over the database's.
- Reported and left. Units restored from the Trash after papers were
  made from questions can bring back a renamed or removed paper; a
  verdict changed on an old session item can add one attempt if the
  database is attached again; Undo of a removed notes page, pressed
  after another was set, puts the old one back; rename has no Undo;
  focus after Remove from <paper> falls to the page; two items of one
  stem share a menu name; a Questions error does not move focus; the
  whole-exam menu can lose focus when a tool is switched. Found on the
  real app and fixed in `8ed681a5`: New Subject (or Attach Questions
  Database…) with a Questions database and no syllabus made no papers
  from its Paper column; now a paper is made for each name not already
  there (a removed one is never made again), after any syllabus papers.
  Decided, his to overrule: this happens when the database is attached,
  not on every import, so a name first seen in a later row makes no
  paper (as with a syllabus), and a paper he renamed is not made again
  under its old name. The intake probe 14 of 14 and Papers 52 of 52
  after both fixes, reported by the fixer. In other tools,
  not this piece: Atelier's "Screen" segment not focusable, Flashcards'
  "Copy card id" at 4.4:1, Budget's light "$0.00" at 2.5:1. The keyboard
  audit cannot finish inside 15 minutes and its popup pass still skips
  the first screens.
- Checks changed. `studyProgress` lost 98 assertions with the Progress
  view, its bars and the weakest-first sort (a drop he may overrule),
  and two provider tests and the last-result filter changed; `studyWork`
  5 with the Work Log canvas database the record replaced;
  `studySubjectsRecord`, `studyUnitAddNotes`, `studyWalkSubjects`
  deleted with their surfaces. In the build: `studyRecordImport`'s
  "a second run changes nothing" now holds that papers are not pulled
  again (it was "the canvas count wins"); `studyPlaces` lost one test
  and its mappings changed; `studyPane` 8c-8e moved onto the record;
  `studyPlanView`'s header views. `studyPapersRecord`: a guide is added
  to the one before (it took its place, `9719a837`), the Units-in-Trash
  test (`87051954`), the export test expects a message and Open
  Database (`baf21af0`), the item labels (`1cce4390`). `studyPapers`'s
  export test by paper id (`ccf38c4d`). `studyDayModel` (75 min, was
  90) and `studyRecord` (90, was 120) for the one week's-done rule
  (`2305e5ca`); `studyReplanModel`'s week words changed and changed
  back (`f9d1138e`, `2305e5ca`); three `studyPlanView` tests in the fix
  round; `studyPane`'s command count 58 to 60. Probes retired with the
  surfaces they tested (`e71361f3`; `b1d23830` syllabus C1-C9 and D2;
  `c650f276` intake A1; `2f37153e` getting-around, 78 checks to 58);
  re-based: the Home acceptance setup (`7dbf7b2b`) and the walk
  (`246e07c9`).
- Only his machine can show: his real subject carried once, his
  Questions database with its own columns, and Papers at his window.

**Piece 4 shipped: Doors, 2026-12-07.** Commits `91659afc` and the
review's fixes `ba9345d3` (the acceptance probe `53e7639f`, written
before the build).
- What he gets. A paper's doors on Papers and on Home are every tool
  with work of that paper's, labelled with the tool's word for its work, with the
  tool's own figure ("Cards 2 due · 1 new of 4", "Problems 0 of 4
  rated", "Recipes 2 recipes"). A quiz he left open on a paper is
  listed after its door as "Resume: <name>, 2 of 4" (the problem it
  is at; the start time added when two open ones share a name) and opens where he left it. Cards opens
  Flashcards' study of that paper's cards only, every tag and deck the
  door counts; Problems carries on the paper's open quiz, and starts a
  new one only when none is open (New Quiz sits beside the saved ones
  while one is); Recipes opens the Problem Bank on the paper's
  recipes. Tie to This Paper… (Papers, a paper's actions and
  More) offers every group with items that is not already this paper's
  by name, those on no paper first, then those on another paper, then
  its own ties to untie; it ties one by the keys, with Undo; a tie wins over the names. Home: every
  task not ticked whose work opens has Start (the next one's primary),
  so the day's cards after its reading start where they are. A tool
  turned off takes its doors at once; on again, they come back.
- The seam. `figure(groups)`, `saved(groups)`, and `openWork` with
  'items', 'new' and 'saved' (`id`), a provider's `newLabel` and a
  saved thing's `detail`, in progressProviders.ts, parallx.d.ts and the
  authoring guide (the last two and the door's order brought into the
  guide and parallx.d.ts after the claim check). Study calls no
  Flashcards or Worksheets command but Add Cards, and names one more,
  `worksheet.newCoverageQuizzes`, to see whether it exists; both
  predate this piece. Worksheets keeps a quiz's paper (migration 021) and registers
  Recipes as a second provider. Fixed on the way: Worksheets' quiz threw
  "worksheet.sheet.rating registered twice" (each staged problem is now
  its own surface), and the core quick pick's Enter also pressed the
  button focus returned to, reopening the pick.
- How it was checked. `study-doors-acceptance` 28 of 28 (8 before), by
  its builder on `91659afc`; the papers, home and plan record probes
  (52, 49, 86) and touch drags were reported ok before the review's
  fixes; typecheck, build, the full unit suite. The keyboard audit (137
  screens, 0 problems, cut at 15 minutes) ran before the fixes, and its
  seed has no tool door, saved quiz or Tie pick, so the keys over the
  doors rest on the doors probe's D8 alone. Run logs are in the
  session's scratchpad, not committed. Seen in unit tests only, not on
  the real app: a door carrying on an open quiz, New Quiz, the Resume
  wording, Cards over several tags or decks, Start on every task. Unit tests added: `studyDoors`, `worksheetDoors`,
  `flashcardsDoors`, one case in `notificationA11y`. Three reviewers
  who did not see the build, then a skeptic: no modularity breach;
  four reproduced findings fixed in `ba9345d3` (each door press made
  another quiz, named only after the paper; a quiz started on a paper
  with a tied group was never listed; the Cards door opened only the
  first tag; a later task's Start did not appear when its tool
  reported in late), with two copy points (a door's spoken figure had
  a middle dot; the tie list's bare counts). Two expectations changed
  with that fix, named in its commit: Flashcards' route for a deck and
  a tag now keeps both, and the tie list's wording. The doors probe
  28 of 28 again after it, by the fixer. After the claim check, an open
  quiz whose only namesake is finished no longer gets a start time
  (a new test, seen failing first).
- Decided, his to overrule. Matching stays live and ties are by hand
  only (nothing is tied for him). Recipes opens the Bank rather than a
  list of its own. Saved quizzes are listed beside the door, not inside
  a menu. Home shows Start on every task not ticked, not only the next
  one (the drawing had one); the next one's is the main button.
- Reported and left. Untie is only inside the same picker ("Untie …"),
  and nothing outside it says so; a tie is announced twice to a screen
  reader (the page's line and the Undo toast, as Study's other Undos
  are). Study still calls Flashcards' Add Cards command by name, from
  before this piece (`70-integration.js`, guarded by a check that the
  command exists).

**Piece 5 shipped: Planner both ways, 2026-12-07.** Commits
`50072511`, `b53a7590`, `3df83cb8` (the build) and the review's fixes
`796b7b46` (the acceptance probe `fa44d538`, written before the build:
7 ok, 30 failing).
- What he gets. Plan Settings… has "Time off from calendar" (None and
  his calendars; hidden when no calendar tool is on). All-day events of
  the chosen calendar become days off, listed in Time off "From
  <calendar>" and said on the day line ", from <calendar>"; timed
  events and other calendars are not time off. Study moves nothing for
  them on its own: on Plan's Time off, a calendar day off on which
  Study's own tasks fall has Move Its Tasks…; it shows where those
  tasks would go (his stay), then Move Tasks, with Undo on Plan (the
  move and Undo are unit-tested at the record; the dialog is read in
  code only). Study writes one all-day
  event a study day into Planner, "Study: <papers>", kept in step with
  moves and days off, in its own calendar; its event has "Open in
  Study", which opens that day on Plan. Study's events never go to
  Google (they sit in a local calendar and carry an `owner:` source;
  the sync pushes only events of a synced calendar with no source or
  its own; unit-tested, never against Google). Study off: its events leave Planner's views at once and come
  back undoubled. Planner off: no choice is shown and Study writes
  nothing; on again, its events catch up.
- The seam. A core point, `src/services/calendarSources.ts`, reached by
  `calendar.getRegistry`: sources (`listBusy` with an optional filter
  of calendars, all-day only and an owner to leave out, `listCalendars`),
  entries put by an owner (replace-all by source id, kept for a source
  that turns on later), openers. It names no tool; typed in parallx.d.ts
  and in the authoring guide §4.11c2. Planner registers into it and
  shows "Open in <tool>" when an opener exists. Study's older day
  counts in Planner (`registerDayLoadProvider` through Planner's own
  registry, where Study names Planner) are still in place, so Planner
  takes Study's days by two routes.
- How it was checked. `study-planner-acceptance`, unedited, 37 of 37
  reported by the builder and again by the fixer after `796b7b46`;
  Plan, Home and doors probes reported 86 of 86, 49 of 49 and 28 of 28
  before the merge (no run record kept for any of these); typecheck,
  build, full unit suite (new: `calendarSources`,
  `plannerCalendarSource` on real sqlite with Planner's migrations,
  `studyCalendar`, a `studyPlanView` case). Three reviewers
  who did not see the build, then a skeptic: no modularity breach; two
  reproduced findings fixed in `796b7b46`: Planner's 500-event cap
  could drop days off near the exam (the filter now runs before any
  cap, and a busy read has none), and a calendar day off's row on Plan
  squeezed the break's name to nothing at about 720 to 760 px (checked
  after the fix at 720, 760 and 900 px in headless Chromium, not in the
  app). Touch drags ok and the keyboard audit reached Planner, its
  calendar view and its dialogs with 0 problems but did not finish (cut
  off twice): reported by the builder, no output kept. Changed:
  `studyPane`'s command count 60 to 62 (two new hidden Study
  commands), `referenceDocs` lists the new command file,
  `plannerCalendarSource`'s setup builds Planner's data with entries
  (no assertion changed).
- Decided, his to overrule. Only all-day events of one chosen calendar
  are time off. A day off gets no Study event. Study's events live in
  their own Planner calendar.
- Reported and left. A Study event he edits or deletes in Planner's
  Edit Event form comes back the next time Study writes its days, and
  the form does not say so. Turning Planner off and on while Study is
  writing can leave a day twice (seen at the data layer only). Study's
  dates use the machine's time zone, Planner's the app's Time Zone
  setting: they differ only if he sets that unlike Windows'. While no
  calendar tool is on, Study still schedules a read and a write on
  every change to its record; both stop at once. `planner.openEntry`
  is registered but declared in no manifest. "Move Its Tasks…" is
  named "Move the tasks of <break>…", which voice control will not
  match; Plan Settings shows a double gap when no calendar tool is on;
  after Open in Study, focus is not put on the day.
- Only his machine can show: his Google calendars through Planner, and
  a plan of months against his real calendar.

**Piece 6 shipped: Start, the Study bar, 2026-12-07.** Commits
`95570df1`, `f909fa19`, `ce9221d9` (the build) and the review's fixes
`c3f7c8e0` (the acceptance probe `56a39eb9`, written before the build:
6 ok, 32 failing).
- What he gets. Start on a task opens its material with a Study bar
  over it: the task, a timer ("8:42 of 90 min") on the core's clock
  that stops when he is idle and says so, Pause/Resume, the page in
  front ("Page 9") for a reading or "1 of 3 problems" (counted from what the tools
  that are on report as work, by kind, no tool named), Stop and Done.
  Reaching a reading's last page after reading towards it, or its count
  of problems or cards when it has one, ticks it with the real minutes and shows Undo ("Ticked when you reached the
  end."); Done does the same; Stop leaves the task on its day. Start
  again opens a reading where he stopped, when that lies within the
  task's pages; the page reached is kept per file and never lowered.
  Closing the material's tab ends the session; switching tabs hides
  the bar and stops the clock, and the session goes on (the clock also
  stops while the window is hidden or the bar is paused). A ticked task's minutes count once in the work log:
  against the tool's own time of the same kind on that paper and day,
  the day keeps the larger, not the sum (as reading already did).
  Turning Study off removes the bar at once; the PDF stays open. Home:
  a row's Start opens a session; the task menu's Open opens the
  material only (in code; no test or probe presses Open). The command
  "Open What a Task Works On" now starts a session when called with no
  other word, and the Start button's tooltip still says only "Open
  what … works on".
- The seams. An open editor can report `position {page, pages}`; the
  PDF reports its own (at most every 250 ms); a tool sets it on its own
  editors with `api.editors.setEditorPosition`. `api.editors.
  createEditorBar(editorId, {label})` puts a named bar over any open
  editor, shown while that editor is in front, gone when it closes or
  the tool goes; focus inside a bar that goes moves to the editor. Both
  name no tool; typed in parallx.d.ts and in the authoring guide §4.3.
- How it was checked. A final run reported by an independent verifier
  on the app built from `c3f7c8e0` (its logs are in the session's
  scratchpad and were not committed, so no commit backs these counts): Start 38 of 38, Planner 37 of 37, doors 28 of 28, Papers
  52 of 52, Plan 86 of 86, Home 49 of 49, intake 14 of 14, Home keys 0
  problems, the progress seam 19 ok, the header 36 ok, walk phases 6
  and 8 8 of 8 (5 of 8 once on `3aa46b64`: Study… not found in a
  paper's menu by mouse; not reproduced after), touch drags all ok.
  The full keyboard audit (637 screens, dark and light, 70 minutes,
  with new screens for the Study bar and Plan Settings with a
  calendar, 0 in a filtered run, `01cb189a`): one trap on Plan's Replan… dialog when it has
  nothing to move (its one control, Close, keeps focus; the seed no
  longer gives it tasks to move, so the preview is not audited), and
  three in other tools (below). Typecheck, build, the full unit suite
  on `c3f7c8e0` (815 files: 812 passed, 3 skipped). Covered by unit
  tests only, not by the acceptance probe: Start again at the page
  reached and never lowering it, a tick by count, netting against a
  tool, Home's Open, focus moving to the editor when a bar goes;
  `setEditorPosition`'s own-editors-only rule has no test. Three reviewers who did not see the build, then a
  skeptic: no modularity breach; three findings that mattered fixed in
  `c3f7c8e0` (a ticked problems or cards task counted its time twice;
  Start again went back to the task's first page and lowered the page
  reached; Done or Stop by keyboard dropped focus to the page), with
  two cheaper (a session past midnight stopped counting; a count could
  tick before the day's baseline was read). The acceptance probe was
  edited after the build twice, by its verifier, never to pass: its
  tick reader now reads Home's tick as drawn since piece 1 (a toggle
  button, `7737c181`); a tick's own toast was taken for an offer to
  finish, and the run crossed midnight when started late in the
  evening (`409a9d0a`). Its S1.1 read page 1 once before the jump to
  page 3 (once in six runs, by the verifier's account; left).
- Decided, his to overrule. Reaching the end ticks the task itself,
  with Undo (his pick 2A), rather than asking; stopping early leaves
  the task where it is (the later rule: nothing moves on its own), not
  "the rest moves to tomorrow". The bar is over the material, not in
  Study's tab.
- Reported and left. Paused time with keys pressed and the PDF in
  front still counts as reading; a Read task with no paper, or a guide
  shared by two papers, can count reading twice; a failed or
  superseded tab can leave the previous editor's bar showing; the same
  PDF in two groups follows one; some of Study's spoken lines are not
  heard while the PDF is in front ("not ticked" after Undo); each page
  turn is spoken; the timer's spoken name leaves out "of 90 min"; the
  bar's buttons stay 24 px under touch; a long task name is cut with no
  way to read it; Stop on a notes task logs no time. Other tools:
  Atelier's "Screen" segment not reachable by Tab, Flashcards' card id
  at 4.4:1 dark and 4.3:1 light, Budget's light "$0.00" at 2.5:1.
- Checks changed: `studyPane`'s command count 62 to 66 (the bar's four
  commands); `editorPositionAndBars` waits for the tab switch to end;
  `studyWork` calls the general `stWorkTicksLeft(…, 'Reading')` with the
  same expected values.
- Only his machine can show: his readings in their real PDFs, his
  Worksheets and Flashcards time beside the bar's, and Windows' idle.

**Start's time faults put right (2026-12-13).** His go on the priority
order ("Then do the work"), item 1. Commits `29795ec` (the probe),
`7ea3dc0`, `f8486af`.

- What changed (app code in `ext/study` only):
  - A paused bar over a paper's PDF is not reading: the reading clock stops
    when the PDF it counts (the one in front, of a paper's files) is the one
    the bar is over, and only then.
  - A reading is counted once. A guide two papers share is read for the
    session's paper. A ticked task tied to no paper, of any kind, now
    takes its tick off the measured work of the paper its title names (only
    the Read case is tested); one whose title names no paper takes nothing.
  - Stop keeps the time of a notes task on a paper: the bar's seconds are
    kept as the paper's work of the task's kind, and a later Done adds only
    what is beyond them. Kept only for a task that has a paper, no guide
    file and no count of items; a practice exam still logs nothing on Stop.
  - The Start button's tooltip says it starts a session.
  - Home's week line said "8 min" for a task of 8.52 minutes the log holds
    as 9; it reads the minutes now.
- Not changed: the Replan… dialog. Its "trap" did not reproduce. On the
  real app it closes by Escape, Enter and Space and gives focus back; with
  one control, Tab staying on Close is what a modal does, and that is what
  the keyboard audit counted.
- How it was checked. `tests/probes/study-faults-acceptance.mjs`, written
  by a verifier before the build and not edited since: 5 of 12 failed on
  the app as it was, 12 of 12 on the last build (seen on the real app,
  hidden). `study-start-acceptance.mjs`: 38 of 38 in one run of three on
  the last build. `npm run check:all` on the last build: typecheck, 10,684
  unit tests, build, all passed. Six unit tests added to
  `studyStart.test.ts` and one assertion to `studyHomeFixes.test.ts`; each
  was seen to fail on the code before it.
- The review. Three agents that did not see the build, then one skeptic on
  all six findings. No house-rule breach. Fixed, reproduced and said to
  matter: a Notes row stayed in the log after an idle take-back; the Start
  probe's guard S12.1 failed (the PDF editor's type named twice). Fixed
  with the second: a paused bar stopped the reading of another paper's PDF
  beside it.
- Reported and left:
  - `study-start-acceptance` S1.1 fails in some runs (four of six on the
    new code, one of three on the code before): the probe reads page 1
    before the PDF jumps to page 3. Not caused by this piece; not fixed.
  - Notes with the paper's guide showing beside them count as notes and as
    reading (six minutes for three). Done already did this; Stop now does
    too. Whether that is one piece of work or two is his to say.
  - A Read task with no paper, on a guide two papers share, whose title
    names the second paper, still counts twice. Home gives such a task no
    Start button.
  - Still left from 2026-12-07, untouched: a failed tab can leave the old
    bar showing; the same PDF in two groups follows one; some spoken lines
    are not heard while the PDF is in front; each page turn is spoken; the
    timer's spoken name leaves out "of 90 min"; the bar's buttons are 24 px
    under touch; a long task name is cut.
  - That no second is logged while paused rests on the probe (P2); the unit
    test covers only the rule that decides it.
- Not run: light mode, a paused session across a restart, his machine
  (Windows' idle, his real PDFs).

**Study names no tool (2026-12-13).** His go: "Then do the work", on the
priority order's second item. Study no longer calls Flashcards' Add Cards
command or checks for `worksheet.newCoverageQuizzes`; it finds a tool that
takes cards, and a tool that holds quizzes, through the progress point.

- What changed.
  - The progress point (`src/services/progressProviders.ts`, mirrored in
    `parallx.d.ts` and the extension authoring guide) gained two optional
    members: `addItems(into, items)`, by which a tool takes new items of
    its kind, and `addLabel`, the name it goes by after "to".
  - Flashcards' progress provider gives both (`addLabel: 'Flashcards'`;
    `addItems` makes cards through the same function its Add Cards command
    uses). The command itself stays.
  - Study: Send Missed is offered while some progress provider that holds
    cards has `addItems`, and reads "Send Missed to" with that tool's
    `addLabel`. A plan offers Quizzes while some provider lists `'quiz'` in
    its `workKinds`. The ten-second cache of a command check is gone: the
    results screen is drawn again when the tool comes or goes.
  - Study's bundle holds no `flashcards.` or `worksheet.` command name. It
    still calls `planner.getRegistry` (Planner's own seam, untouched by
    this piece; Planner can be turned off, so this is the same fault and
    is left for the Planner item in the order of work), and it still
    labels a kind of material "Flashcards".
- Found by the review and fixed: nothing recorded that a draw's misses were
  sent, so a results screen drawn again (its tab reopened, which was so
  before this piece, or the card tool turned off and on, which this piece
  added) offered the button afresh and a press sent the same cards twice.
  The session now remembers the draw sent (`st_sessions.sent_draw`,
  migration 017); the button is disabled with the title "Already sent to"
  and the tool's name, and a Refresh, which makes a new draw, offers it again. The
  send code is in its own part, `ext/study/src/71-missed-sent.js`.
- Decided without him, his to overrule:
  - With two card tools on, the first registered takes the cards; there is
    no choice between them.
  - A draw's misses go once. Cards he deleted in Flashcards cannot be sent
    again from that draw.
- How it was checked.
  - `tests/probes/study-no-tool-names-acceptance.mjs`, written from the
    request before the build: 6 of 16 checks failed on the app before, 16
    of 16 on the last build (real app, hidden).
  - Unit tests: `studyNoToolNames.test.ts` (new, 6), two added to
    `flashcardsProgress.test.ts`, and the results test in
    `studyPane.test.ts` extended for sent-once; each new assertion was seen
    to fail on the code before it, bar one that passes on either.
  - `npm run check:all` on the last build: typecheck, 10,692 unit tests,
    build, all passed.
  - The fix on the real app, hidden, by an agent that did not write it:
    sent once (2 cards); the tab reopened, the card tool turned off and
    on, the app relaunched, three fast clicks: no second card each time;
    after a Refresh the new draw's one miss was sent (3 cards). The same
    steps on the build before the fix sent the cards twice (2 to 4).
  - Review: three agents that did not see the build, then one skeptic on
    their four findings. No house-rule breach. One finding reproduced and
    said to matter (the double send, above); two refuted; one confirmed
    and left (next line).
- Reported and left:
  - If the results tab is closed while it is still loading, its listener
    on the progress point lives until Study is turned off.
  - That a plan offers Quizzes with a quiz tool on rests on unit tests; the
    probe proves only that Study's code no longer names the command.
  - Three probes fail on `dev` for reasons that predate this piece (same
    result on the commit before it): `study-doors-acceptance.mjs` (6 of 28,
    all following from D3.1, "Worksheets holds no quiz named 'Chain Ladder
    Drill'"); `progress-seam-probe.mjs` (stops at its own screenshot after
    P1 to P5 pass); `flashcards-places-review-fixes-probe.mjs` W1 in some
    runs. Not looked into yet.
  - Once, about a second after the first send, the button on the same
    screen was disabled with an empty title; a second run read "Already
    sent to Flashcards." at the same moment. Cause not found. The screen
    drawn again had the title every time.
  - The acceptance probe counted its own setup wrong in one run made while
    the typecheck was running beside it; alone it passed each time.
- Not run: light mode, his machine (Windows).

**Coverage quizzes get their days on a new plan (2026-12-14).** His go:
"keep going with tier 2". The first item of the priority order's second
tier. The Plan of 2026-12-07 had no quizzes phase because it would have
named another tool; since 2026-12-13 Study finds a quiz tool through the
progress point, so the phase could come back.

- What changed.
  - New Plan…, with a tool on that holds quizzes and problems in the
    subject, gives the plan a phase "Coverage quizzes" after "The hard
    ones" and directly before "Practice exams", with "Coverage quiz k of
    N" on its days, in order. N is the series that tool has made, and 15
    when it has made none. With no such tool on, or no problems, there is
    no phase; a plan too short for all its work gives the phase no days
    and says so ("Coverage quizzes gets no days"). Plans made before are
    not touched.
  - The progress point gained `series()`: a tool with quizzes says how
    many its series holds and the most items one of its quizzes holds.
    Worksheets answers it from its saved "Coverage k of N" quizzes (the
    whole bank's series, not one subject's; it reads the last 500 saved
    quizzes). A quiz of known
    size is counted at ten minutes a problem when the plan's days are
    shared among the phases; of unknown size, an hour.
  - Start on a quiz task when Worksheets has no series opens its "How many
    quizzes?" box with the plan's number in it. Before, it said "Nothing
    to open".
- Found by the review and fixed: Worksheets took the fullest series for
  the latest, so five begun quizzes of an old series of 15 beat a series
  of 4 made after it and a new plan laid 15. It takes the latest made
  (a series is told from another by its N: begun quizzes of an older
  series of the same N count with the new one).
- How it was checked.
  - `tests/probes/study-plan-quizzes-acceptance.mjs`, written from the
    request before the build: 6 problems on the app before, none on the
    last build (11 checks; real app, hidden). Its verifier corrected one
    check after the build: the preview check asked for the word "problem"
    before the quizzes phase, and the preview heads a week with one phase,
    which with the probe's seed is "The hard ones"; any problem phase's
    heading now counts. Check 4 (Start opens the quiz) failed in one run
    of four, made while another hidden app was running beside it.
  - Unit tests: one added to `studyReplanModel.test.ts`, three to
    `worksheetProgressProvider.test.ts`; each seen to fail first.
  - `npm run check:all` on the last build: typecheck, 10,709 unit tests,
    build, all passed.
  - Review: a bug review and a rules review that did not see the build, a
    verifier on the real app, one skeptic on all six findings. No
    house-rule breach. On the real app, held: Replan… and Undo (15 quizzes
    before and after), Add Break… and Undo, ticking a quiz, Worksheets
    turned off and on, a subject with pages only (no phase). After the
    fixes the verifier saw the box open with 15 in it, the series made,
    Start then open "Coverage 2 of 15", and a new plan lay 4 beside five
    begun quizzes of an older 15.
- Decided without him, his to overrule: with no series made the plan still
  lays 15 (his "about 15", and Worksheets' own first number); the phase's
  name, "Coverage quizzes".
- Reported and left:
  - The Plan screen and New Plan's preview head each week with one phase
    (the one its Monday is in, the plan's start in the first week; else
    the earliest that touches the week), so a phase shorter than a week is named
    nowhere there and its days sit under another heading. With a series of
    4 the quizzes phase was not named on Plan at all. This was so before
    (it hides "Problems" too); a short quizzes phase makes it show more
    often. The skeptic said it matters. Its own piece: it changes how Plan
    is laid out.
  - If the series he makes is smaller than the plan's N, the tasks past
    its size find nothing ("Nothing to open for …") and still offer Start;
    if it is bigger, the extra quizzes are on no day. Nothing lays the
    quiz tasks again.
  - After he makes the series from that box, Quizzes opens, not the quiz;
    Start once more opens it.
  - A quiz task shows the whole day's minutes when it is the day's only
    task (120 min on a 2 h day), as every kind of task does.
  - A tool whose `series()` never answers would leave New Plan on
    "Reading what the subject holds…". Worksheets' is one read.
  - On every close: "Tool parallx.worksheet deactivated with 1 error(s):
    … unregistered key: home.width". Seen on 2026-12-13 too; not looked
    into.
- Not run: his machine; moving a quiz task by drag (the probes set its
  date in the record).

**Planner takes other tools' days by one route (2026-12-14).** Item 2 of
the order of work's priority list. The probe
(`tests/probes/planner-day-loads-acceptance.mjs`, final at `f2619a59`)
was committed before the build (`df113471`).

- What it was: Study and Flashcards each ran `planner.getRegistry` and
  called `registerDayLoadProvider` on it, so two tools named Planner, and
  each tried six times, two seconds apart, then gave up (about 10 s). A tool turned on
  while Planner was off never got its badge.
- What it is: a day load (a count and a label on a day, "3 flashcards") is
  registered on the core calendar point (`calendar.getRegistry`,
  `registerDayLoadProvider`, `listDayLoadProviders`,
  `onDidChangeDayLoads`; `src/services/calendarSources.ts`). Planner reads
  them from there and repaints on one event. Study and Flashcards register
  once, with no retry and no `planner.` command (comments in both
  still say "Planner day loads"). The point names no tool. It is
  in `parallx.d.ts` and the authoring guide.
- Checked:
  - Acceptance probe: 4 problems on the app before, 0 of 22 checks after.
    Before the build the old app ran 19 of them (a third tool's three
    could not run). The case of tools turned on while Planner is off was
    in the verifier's draft and got its own two checks in the final; it
    failed before and passes now.
  - `npm run check:all` on the final code: typecheck, 828 test files
    passed and 3 skipped, 10,714 tests passed and 18 skipped, build. New unit tests: four in
    `calendarSources.test.ts`, one in `studyNoToolNames.test.ts` (seen
    failing on the old bundle).
  - Real app, hidden: a count changes on the open month and week without
    reopening (about 160 ms); a provider that comes, changes, goes; 60
    changes at once; a flashcard graded with the mouse; Study off and on
    with the month open; one id registered twice gives one badge; a
    provider that rejects or never answers leaves the others showing;
    relaunch with each tool off in turn; light mode.
  - Reviews: bugs (none found), house rules (no rule broken, three notes),
    the real-app run (the first three left items below), the skeptic on
    every finding: nothing to fix before the push. The real-app run's
    scripts are not in the repo.
- Reported and left (the skeptic confirmed each, and said none matters
  because no tool that exists does it):
  - A provider that throws at once, answers nothing, or gives a null row
    stops Planner's calendar drawing for every tool until that provider
    goes (`_collectDayLoads`, `plannerCalendarViews.ts`). It was so before;
    Study's and Flashcards' cannot do it.
  - A row with no label draws "2 undefined"; a count of 1.5 or '4' is drawn
    as given.
  - Two tools using one id: the later takes the badge, and when it goes
    the first's does not come back until that tool is turned off and on.
  - Planner's own registry still offers `registerDayLoadProvider` and
    `listDayLoadProviders`, passed through to the core point. Nothing calls
    them.
  - The comment at the top of `src/commands/calendarCommands.ts` does not
    list the three new methods.
- Not run: the new real-app checks against the app before the change
  (only the acceptance probe was); a Study answer through its own screen
  (needs the model); his machine.

**Export to a Database… goes beyond papers: the plan too (2026-12-14).**
Item 2 of the order of work's priority list. The probe
(`tests/probes/study-export-plan-acceptance.mjs`, `2ccb3b57`) was
committed before the build (`7610d7a7`); review fixes `32ef41aa` and the
commit after it.

- Decided without him, his to overrule: "beyond papers" was built as the
  plan (its tasks). Questions are not exported: those that came from his
  Questions database already live there, but questions from other sources
  (materials, banks) and Study's results on any question are in Study
  only. Days, phases and breaks are not exported either.
- What it does: a subject with a plan gets a second database,
  "‹Subject› Plan", a row a task of the plan Study shows for it: the
  task's title, Day (a date), Paper, Kind, Minutes, Done, and Study's
  Task ID and Removed. It is remembered in
  `st_subjects.export_plan_db` (migration `study_018`). Export Again
  brings it up to date and adds nothing twice; a task no longer in the
  plan has its row marked Removed; a row or column he added stays; put in
  the Trash, it is made again. The dialog says the plan is exported and
  the message says what was done for both, with Open Plan Database. A
  subject with no plan gets the papers only, in the words as before.
- Checked:
  - Acceptance probe: 11 of 16 checks failed on the app before, 0 after,
    and 0 again after the fixes.
  - `npm run check:all` on the final code: typecheck, 828 test files
    passed and 3 skipped, 10,719 tests passed and 18 skipped, build.
    New unit tests: three for `stTaskExportPlan`, two in
    `studyPapersRecord.test.ts` (the task-rows fix added lines to one of
    them, not a test of its own); each fix's test was seen failing
    without it.
  - Real app, hidden (one-off runs; their scripts are not in the repo):
    Export from Papers' More Actions by mouse; a task
    ticked, moved to tomorrow, removed and added on Home, then Export
    Again ("1 added, 3 changed"); the open database tab shows the change
    without a relaunch; a double click on Export Again; Open Plan Database
    pressed; the database looked at in dark and light (the day as a date,
    Done and Removed as checkboxes); nine odd tasks (no title, a removed
    paper, a 330-character title, 12.6 minutes, an unknown kind); two
    same-titled tasks on one day; 200 and 600 tasks; Study off and on; a
    relaunch between exports.
  - Reviews: bugs (four findings), house rules (two), the real-app run
    (seven), then the skeptic on all thirteen. It said two matter; both
    are fixed.
- Fixed from the review:
  - The plan database was offered in a paper's Attach Notes Page… picker.
    It is Study's own now, like the papers database; and its task rows
    (found by the real-app run of the fix) are left out too.
  - A first export of 600 tasks kept the dialog open 21 to 33 s with
    nothing showing. The button now reads "Exporting…" and cannot be
    pressed, and the dialog is marked busy (seen: 18 s for 600, then the
    message). The time is believed to be the canvas making a page a row
    (read from the code, not measured); not changed.
- Reported and left (the skeptic: confirmed or plausible, none matters):
  - He deletes or clears the Task ID column: Export Again adds every task
    a second time, and the old rows are no longer Study's (reproduced: 6
    rows for 3 tasks). The Trash makes a clean one.
  - Export Again writes over what he changed in Study's own columns (a
    Done he ticked, a Day, a row's title): the record is the truth.
  - A row he put in the Trash comes back as a new row. A column he
    renamed is added again under Study's name. Papers do the same.
  - One plan database to a subject: when the subject's plan becomes
    another plan (a later sitting), the old plan's rows are marked Removed
    and the new one's tasks added to the same database. The dialog does
    not say the plan changed.
  - If the plan half fails after the papers database was made, the retry
    says the papers database was already up to date and offers no Open
    Database.
  - Cancel during a long export closes the dialog; the export finishes
    and its message comes. Nothing says it is still running.
  - Words: "Papers database was already up to date." has no "The"; with
    two made, the first button still says "Open Database". A plan with no
    tasks says "a row for each of its 0 tasks" and makes an empty
    database.
  - The message with the Open buttons goes after the app's 5 s, as every
    such message does.
  - Rows of the papers database are still offered in the attach picker,
    as before this piece.
  - Removed is the last column; at 1440 wide the table scrolls sideways.
- Not run: his machine and his real plan's size (timings are the cloud
  container's); Day changed with the date picker (set by SQL); Undo of a
  removed task then Export Again; Export with no subject id from the
  palette; the attach picker on a large plan. The last fix (task rows out
  of the picker) was seen in the real app on a one-task plan: the plan
  database and its row gone, a page of his own still offered.

**The plan read and changed from chat (2026-12-23).** Top of his queue on
the work board ("Change your study plan by talking to the AI"); his pick
5B: a plan is changed in the views and through a Study tool in chat, the
same change behind both. Commits `4558c2b5` and the review's fixes after
it.

- What is there. Three tools Study registers while it runs
  (`ext/study/src/75-plan-chat.js`; the core names none of them):
  - `study_plan` reads a plan: today's date, the exam, hours by weekday,
    hours to spare, time off, what Undo holds, and each day of a span with
    its hours and tasks (Study's or his).
  - `study_plan_change` asks for one change: `replan` (all of it, or from
    a later day on), `move_day` (Study's tasks of one day to a day he
    names), `time_off`, `day_hours` (0 is a day off), `weekday_hours`,
    `exam_date`, `undo`.
  - `study_plan_new` opens New Plan… for a subject with the name, exam
    date, start, hours of each weekday and time off filled in from what
    he described, the plan drawn under the form.
- The rule kept: no tool writes. Each change opens the dialog the views
  open (Replan…, Add Break…, New Plan…), filled in, or for a setting that
  moves no task a new small dialog, Change the Plan, which says what the
  day, weekday or exam date would be, what it is now, and the hours to
  spare before and after. The change is made at his press; Undo is
  offered after (the plan's own Undo for moves and breaks, a toast for a
  setting). Only `undo` acts at once: it puts back. The tool's answer
  tells the model what he is being shown and that nothing has changed.
  One change is shown at a time; a second asked meanwhile is refused.
  A dialog opened from chat takes the keys on Cancel, so an Enter meant
  for the chat changes nothing.
- A day may be named "today", "tomorrow" or by weekday: a local model
  counts days badly, so the tool works the date out and says it back
  with its weekday.
- Claude's calls. Tasks sent to a named day stay Study's, so Undo can put
  them back and a later Replan may move them (a task he moves by hand
  becomes his, as before). New Plan's time off has no name field, so a
  name given in chat is not kept there. Fill From Description… is not a
  button in New Plan: the chat is where he describes it (on the board as
  his decision, `study-plan-describe`).
- How it was checked. `tests/probes/study-plan-chat-probe.mjs`, 31 checks
  on the real app, hidden: the tools called as a model calls them
  (`invokeTool`), the dialogs' buttons pressed with the real mouse, the
  record read from Study's file: nothing written before a press, each
  press writing what was shown, Undo putting back exactly, Enter on
  opening closing without a change, two asks at once, Study turned off
  taking the tools away. Unit tests added to `studyReplanModel.test.ts`
  (a replan of part of the plan, a day in words, a setting's preview).
  One `correctness-reviewer` on the diff: three faults, fixed (a dialog
  opened under his typing could be confirmed by Enter; a day off asked on
  a day with no hours said "changed" and wrote nothing; two asks in one
  turn could leave a dead dialog). `studyPane.test.ts`'s counts rose with
  the requirement (67 commands, 6 tools).
- Not proved here: his model choosing the tool and giving the right
  dates from his words. A stand-in called the tools with the arguments a
  model would give; that needs his computer.
- Left as they are, from the review: `undo` puts back whatever the plan's
  one Undo holds, with its name said in the answer, even when the change
  just made moved nothing; an Undo toast pressed after a later replan
  undoes the later one (true of Replan's toast before this piece too); a
  setting's toast Undo writes the old value over an edit made in between.
- Study's other probes, run for this piece: `study-plan-record-acceptance`
  86 of 86 (Replan…, Add Break…, New Plan… as the views use them) and
  nine more passed. Six failed, and fail the same way on `5d0fd63e`,
  the code before this piece (four of them run there to see): 
  `study-home-record-acceptance` (0.2, J1, J2), `study-papers-record-acceptance`
  (X2, X3, X4, Z1), `study-planner-acceptance` (P6.2), `study-walk-acceptance`
  (looks for the old New Plan sheet), `study-intake-acceptance` (D5 reads
  git history a cloud checkout lacks), `study-home-keys-probe` (wants a
  second argument). Not looked into here: on the work board as
  `study-old-probes`.
- Cost: 66 model replies, 244 K new input, 84 K written (`npm run tokens`);
  one leak, the probe runner's report of those six, 500 characters over.

**Study's six older probes pass again (2026-12-24).** They failed on
`5d0fd63e`, before the session's pieces. Each looked into: five were the
probe's own, one led to a change in the app. No check was made easier; where
one changed, the requirement had, and it is said here.

- `study-home-record-acceptance` (0.2, J1, J2): its seed gave Mack 40 pages
  and held today to one reading of Mack. New Plan now gives the reading a
  share of the plan's days, so 40 pages end on today with two more papers
  behind them, and "Done for today" needs all three ticked. The seed's
  guide is 240 pages; no check changed. 49 of 49.
- `study-home-keys-probe`: it needs the Home probe's snapshot and was run
  without one. It now takes the snapshot the Home probe left in its usual
  folder, or runs that probe first; its screenshots use the hidden window's
  own capture (the browser's timed out). 0 problems.
- `study-papers-record-acceptance` (X2, X3, X4, Z1): they held Export to one
  new database. Since 2026-12-14 Export makes the plan's database beside
  the papers'. The checks now judge the papers database and allow only the
  plan's beside it (requirement changed, his go of that day). 52 of 52.
- `study-planner-acceptance` (P6.2): it clicked the first event with the
  title, and every study day's event has the plan's name, so it opened
  Monday's. It now opens tomorrow's from the Day view. 37 of 37. On the way,
  in the app: a study day opened from the calendar is asked of a Plan page
  already open (`showDay`, 66-plan.js, 71-calendar.js), so the same day
  opened twice, with another day looked at in between, shows the day
  again. Read from the code (the place is not shown again for an address
  it already has); seen working in the hidden app, not seen failing before.
- `study-intake-acceptance` (D5): it read what `src/` gained since the
  probe was written, which a cloud checkout without full history cannot
  show, and which later work would have muddied. It now reads the registry
  as the code stands (`src/services/fileActions.ts` and its bridge name no
  Worksheets, Flashcards or Study). Requirement the same, the way of
  reading it changed. 14 of 14.
- `study-walk-acceptance`: run bare it tried phases its own header says
  were retired (the old New Plan sheet). With nothing asked for it now runs
  the kept ones (6 and 8). 6.4 (an input every 9 minutes logs all 36)
  failed because the probe's wheel event reached the hidden app after the
  probe had moved the clock on: the app then rightly saw ten idle minutes.
  The probe waits until the page has had the wheel. Its clock also starts
  at nine in the morning, so its two hours never cross midnight. 8 of 8.
  `WALK_DEBUG=1` prints the clock after each stretch.

**His pick, 2026-12-24 (the work board, `study-plan-describe`): "chat".**
A new plan is described in chat only, as built; no Fill From Description
button in New Plan. Taken off the board's decisions.

**His pick, 2026-12-24 (the work board, `study-xp-rules`): Worksheets'
scale, extended.** 10 XP a problem worked, 10 a question turned from
wrong to right, 2 a card kept, 25 for a day at his floor or more; 300 a
level. With what was agreed in November (XP for learning across tools,
shown in Study; rest days never break a streak; Cash Out stays; no
leaderboards, badges for time or strict daily streaks). Study XP is no
longer waiting on him; not built yet.

**Study XP, first piece: a level row in Home's "So far" (2026-12-24).**
On the scale he picked the same day.

- What he gets: once anything is earned, "So far" on Home has a row
  "Level 2, 420 XP, 180 to Level 3" with a bar of the way through the
  level and, under it, what earned it in words ("12 problems worked, 1
  question turned from wrong to right, 31 cards kept, 1 full day").
- The arithmetic (`ext/study/src/18-xp-model.js`, pure): 10 for each
  problem a tool reports worked (Work Log rows of kind Problems, their
  items); 2 for each card answered right (kind Cards, the count of right
  ones; a row with no such count earns nothing, nothing is guessed); 10
  for each question answered right after an answer that was not (the
  marks of Study's sessions; once a question, however often it turns);
  25 for each study day on which the minutes logged reached the day's
  hours in the plan. 300 a level.
- Kept nowhere: it is worked out from the record each time
  (`stRecXp` in `21-record.js`). A rest day, a break, a day off or a
  missed day earns nothing and costs nothing; there is no streak.
- A choice made, his to overrule: "a day at his floor or more" is taken
  as the day's hours in the plan, since the record's plan keeps one
  figure of hours a day and no Floor.
- The look is the existing "So far" row, with one new line of small
  muted text under the bar; no new surface was designed.
- Checked: `studyXp.test.ts` (5), `study-xp-probe` on the real app,
  hidden (6: no row with nothing earned, the level and XP, the words,
  the probe's rows left in the log, every line inside its box, no page
  error). `studyRecord.test.ts`: the expectation of So far gained the
  `xp` field it now carries.
- Not built, the rest of item E: XP for discussions through a chat
  skill; Worksheets' campaign, exam date and XP folded into Study (it
  still keeps its own level in its Dashboard); Cash Out against Study's
  XP. Not proved here: what Worksheets and Flashcards report for his
  real work (the probe wrote the log rows itself).

**The rest of Study XP waits on him (2026-12-24).** Folding Worksheets'
level into Study's was not built: Worksheets' XP (10 a problem, 5 for an
Easy, 50 a full day, reward bonuses) is what Cash Out pays on, at his
rate, so making the two levels one changes money he pays himself. Put to
him on the work board (`study-xp-one-level`: keep both, Study's only, or
Worksheets' only). XP for discussions is not built either: his scale
gives it no rate.

**His pick, 2026-12-24 (`study-xp-one-level`): keep both levels.**
Worksheets' level and Cash Out stay as they are; Study's level on Home is
the one across tools. Nothing to build; the rest of item E's fold is
closed by this pick. XP for discussions stays unbuilt (no rate in his
scale).

**The handover from Worksheets, planned (2026-12-27); nothing built.** He
asked how Study and Worksheets overlap and answered "Plan the handover".
Read for it: Worksheets' campaign, plan, roster, rewards, dashboard and
progress provider; Study's record, Home, plan phases and task opening; the
core's progress-provider seam. His real data was not read (it is on his
machine).

*The rule.* Study says what to do and when, and how far along he is.
Worksheets holds problems, works them, and knows facts about problems.
Neither names the other; what is new goes through the core's
progress-provider seam. With Study off, Worksheets is still a whole
practice tool: bank, quizzes, what is due, scores.

*What the reading changed.* The November text says campaign, dashboard, day
plan, roster, rewards and clock all retire. Three of those do not hold now:
- The dashboard is two things. The campaign, its day strip, pace and days to
  exam are planning. Due now, Keeps going wrong, Weakest papers, Quick wins,
  Starred, scores by paper, the timeline and minutes per problem are facts
  only Worksheets has. That half stays.
- The clock stays: it is the core's, and what it logs is how Study gets his
  minutes on problems.
- XP is worked out from the campaign (`campaignProgress`): with no campaign
  there is no level, no XP and nothing for Cash Out. He picked on 2026-12-24
  to keep Worksheets' level and Cash Out, so XP is separated from the
  campaign before the campaign goes.

| In Worksheets now | After | How |
|---|---|---|
| Campaign: a quota a day over the whole bank | Study's plan | new phase work New Problems: problems never rated, spread over the papers |
| Imported day plan (quiz, exam and session blocks) | Study's plan | its phases already lay Problems, Mixed, Hard Ones, Practice Exams and Quizzes |
| Daily roster: a tagged starred set, shrinking | Study's plan | new phase work Starred Ones, with an optional tag; it shrinks because he unstars |
| A practice exam sat with a clock | Study's task opens it | a Practice Exams task opens the exam's file today; it asks a tool for a timed quiz first and falls back to the file |
| Exam date, days to exam | Study's plan date | the setting goes |
| Pace, day strip, rest days | Study's Home and Plan | already there |
| Streaks | gone | his rule for Study: no streak to lose; streak rewards already earned stay earned |
| Dashboard, the half about problems | stays, as Progress | no campaign on it |
| Level, rewards, Cash Out | stay | counted from the ratings, no campaign needed |
| Problem Bank, Quizzes, sheets, tags, stars, notes, clock | stay | unchanged |

*The steps.* Each ends with both systems whole; nothing leaves Worksheets
before step 4.
1. Study can do the campaign's jobs (2 to 3 h). The seam's piece of work
   gains `pick` ('new', 'starred', 'due') with an optional tag, and the kind
   'exam' with minutes. Worksheets answers them; Study gains New Problems and
   Starred Ones as phase work. A draw for a task is kept, so opening the task
   again gives the same problems. Proof: a real plan in the hidden app opens
   each kind, and what is rated comes back to Study's Home.
2. Worksheets' XP stands without a campaign (1 to 1.5 h). Same sum for the
   same history: a test holds the level and XP of a seeded campaign equal
   before and after. Needs his answer on the full-day bonus (below).
3. He uses Study's plan beside the campaign on his own data, about a week.
   He says go, or what is missing.
4. Worksheets hands over (2 to 3 h, drawn for him first). Dashboard becomes
   Progress; Campaign, its settings, the exam date and the roster settings
   leave. `worksheet.plan`, `worksheet.startRoster`, `worksheet.importPlan`
   and old links go to Worksheets' Home with a line saying where planning
   is, without naming a tool that may be off. Checks of what went are retired
   with it and listed to him; checks of what stays are kept.

*Kept safe.* No table is dropped and no row deleted: `ws_campaign`,
`ws_daily_draw`, `ws_plan`, `ws_plan_block`, `ws_roster`, `ws_star_log`,
`ws_reward` and `ws_xp_cashout` stay, so step 4 can be undone by putting the
page back. Ratings, attempts, stars and minutes are untouched throughout.

*Risks.* Study's Problems phases go paper by paper, while the campaign mixes
papers from day one: New Problems must mix, or it is not the same thing.
Study's tasks need hours to be laid; a bare quota ("12 a day") has none, so
minutes per problem are taken from his own record, else 15. Whether his own
spring 2027 plan is in Study's record on his machine was not checked.

*His to decide (on the work board).* `study-handover`: go, or change it.
`worksheet-xp-full-day`: the 50 XP for a full day needs a quota, which only
the campaign has. Claude's pick: it stops, what was earned stays, and
problems keep paying 10 and 5.

**His word, 2026-12-27: "Start step 1". Step 1 shipped the same day: Study can
do the campaign's jobs.** `study-handover` is a go; steps 2 to 4 stand as
planned above.

- What he gets. Add Task has three new kinds: New problems, Starred problems,
  Problems due again. Each takes how many, a tag, and Repeat (this day, a week,
  this phase, to the exam), and names itself ("12 new problems"). Start opens
  a quiz Worksheets chose: new ones are never rated and spread over the papers;
  starred ones shrink as he takes stars off (the roster); due is Hard after 3
  days, Medium after 7. Start again is the same quiz where it was left, for
  every kind of problem task (until now a mixed task drew again each time). A
  practice exam task opens the bank's exam whole with the task's minutes on
  its clock, else its file as before. New Plan counts the bank's practice
  exams when the subject has no exam files. A repeated task's menu has Remove
  This and Later Ones, with Undo.
- Differs from the plan: new and starred are tasks he puts on days, not phases
  New Plan lays. New Plan already lays every problem by paper; a second phase
  over the same problems would have planned them twice.
- How: `pick`, `tag`, `minutes`, `key` and the kind 'exam' in the core's
  progress seam; `workPicks.ts` and `ws_quiz_work` in Worksheets;
  `19-picks-model.js`, `21-record-series.js` and `study_019` in Study. Neither
  names the other.
- Checked: `worksheetWorkPicks.test.ts`, `studyPicks.test.ts`, `study-picks-probe`
  (real app, hidden, both tools: 11), and the Start, plan-quizzes, doors,
  no-tool-names, timed-quiz and Home record probes. One reviewer found four
  bugs, all fixed with tests: two quick Starts could tie a task to another's
  quiz; an exam of the same name could open for another subject; New Plan took
  the bank's exams for any subject; an unknown repeat ran to the exam.
- Fixed on the way: a quiz's clock did not show when a quiz tab was already
  open.
- Checks changed because the requirement had: `study-start-acceptance` S7.2 and
  `study-home-record-acceptance` D6 looked for the rating in an open quiz, which
  exam conditions took away on 2026-12-24; `viewContainerPress.test.ts` lists
  'exam' among what Worksheets holds; `studyHomeFixes.test.ts` expects the key.
- Known, from before: while a quiz is open Study's bar stays at "0 of 6
  problems", because it counts ratings and those come after Complete Quiz.

## The clutter (asked 2026-12-31: "we should look partticulary at study app to identify clutter")

Looked at in the real app, sample exam. The same fact shown two or three times, analysis, and instructions on the page. His December words for Home stay: the exam, week X of X, the phase, days to go, progress so far, today's work.

- **Home**, drawn ("Draw Study Home") and built the same day ("Remove them & build"): https://claude.ai/artifact/HDY5rLtqi2turMKNhZUzUz
  - Gone: "h to spare", the day and hours beside Today, "Open <paper>", the drag instructions, the phase names under the weeks, the counts in the sidebar, the sentence under the level, the "Done for today" box (Today's own title says it), "Yours", the clock beside a task's minutes.
  - A task's row is as it was, grip, circle, words, minutes and its menu button (his words, of a picture of two rows: "I kind aliked this, without the yours thing or the little clock"). Right-click opens the same menu.
  - A task still moves to another day, dragged onto it or by its menu, with Undo (his words: "and the ability to move a task to a different day, w ejust don't need a sentecne explaining it").
  - Unfinished tasks are rows like the others under Not Finished, each with the day it is from. The drawing still had Today and Tomorrow buttons on them; he had them removed ("why do we have this?", "Remove them & build"): the menu moves them, or a drag.
  - An unfinished quiz is a door beside the others; New Quiz moves to a right-click on Problems.
  - The hours are "3.8 of 18 h": "3 h 50 min of 18 h" breaks the exam's name onto two lines.
  - Moved, not lost: Replan… is in Home's More Actions (it stood in the "h to spare" line). Plan and Papers share the rows and the doors, so they lost "Yours", the clock and the drag sentence too.
  - Found by the real-app run: a task that goes from one list to the other is in both for a moment, and its buttons had the same id in both, so its new row stopped halfway. Each list has ids of its own.
  - One test changed with the drawing: it said the hours of the week are "whole hours and minutes, never a fraction"; Home says tenths ("3.8 of 18 h"). Told to him 31 December; his to turn back.
  - Checked, hidden: Home 50 checks, Plan 49, Papers 52, starting a session 38, doors 28, XP, the keys and touch of the rows, the keyboard audit (all 0).
- **Plan**, drawn 31 December ("Draw Study Plan") and built the same day with the header below ("Build Plan & header"): https://claude.ai/artifact/LTWR6tWrjYVkgszSwsxYfe
  - A week is one row: its dates, the phases in it, its hours. Phase headings go; they hid any phase that starts and ends inside a week (Problems, Coverage quizzes, Practice exams in the sample).
  - Gone: "h to spare" and "over" (of the plan and of each week), a week's list of papers (its days name them), the two Replan… buttons, "The whole plan", an empty "Time off", the words beside the day.
  - In the plan's menu: Replan…, Add Break…, Plan Settings…, New Plan…. In the day's menu (a right-click on a day too): Change Hours…, Choose Paper…, Day Off.
  - A break is a row at its dates, with its own menu. Undo of a replan is a notice, and Undo Last Replan in the plan's menu while there is one to undo.
  - **The header of Home, Plan and Papers**, drawn again the same day (his words, of the old one: "TYhis looks busy, and aligndment is not clean either"): the title with the switch and ⋯ on its line, and one quiet line under it. Home: "25 days to go · Week 1 of 5 · Read the guides". Plan: "25 days to go", its rows say the rest. The exam's date is on Plan's last week; the hours of the week are a row of So Far on Home and in the week's row on Plan.
  - It rests on his rules and on Home as he approved it; no other product was read for it.
  - The hours to spare are still said where he asks for them: in Plan Settings…, in New Plan's preview, and by the chat. New Plan's preview lists its weeks as Plan does now, so a week over its hours is no longer named there, only the whole plan.
  - A right-click on a day opens its menu without changing the day shown. A day off from the calendar has Move Its Tasks… in its menu and no Remove (it is removed in the calendar).
  - Checked, hidden: Plan 86 checks, Home 50, Papers 52, the calendar as time off 37, starting a session 38, the plan from the chat, quizzes in a plan, the header at several widths, keys and touch, the keyboard audit on Plan (all 0). The chat run found its New Plan tool still reading the old list of weeks; fixed, with a unit test.
  - Dropped with the words beside the day: "Hours set by you", "put there by you". The strip still marks a day he set.
- **Papers**, drawn 31 December ("Draw Study Papers") and built the same day ("Build Study Papers"): https://claude.ai/artifact/F3iSLaX2JoQUawQkvossmZ
  - A paper is one line: a circle (empty, half, ticked) for not started, in progress and done, its name, and the day it is next planned. A screen reader hears the state in words.
  - The open paper is its name and its doors. A file that is none of guide, source or notes, and a second guide or notes page, is a door by its own name without the paper's ("Recipe").
  - Gone: the state and the day a second time, "1 of 18 tasks ticked", the Attached list (it repeated the doors), the page count on the page, the row of attach and tie buttons, the heading "Papers", the same book on every row.
  - In menus: the paper's (Study…, Discuss in Chat, attach, tie, rename, move, remove), a door's by right-click (Open, Change Page Count… on the guide, Remove from the paper), the page's (Add Paper…).
  - A paper with nothing attached shows Attach Guide…, Attach Source… and Make Notes Page where its doors will be.
  - It rests on his rules and on Home and Plan as he approved them; no other product was read for it.
  - Checked, hidden: Papers 52 checks, a paper's doors 28, getting around Study 58, the keyboard audit on Papers (all 0), and 11,965 unit tests.
  - A right-click on a door gives the same menu on Home as on Papers. What a tool offers for a whole-exam file ("Import into …") moved from a ⋯ beside it to its right-click.
  - A paper whose only open tasks are behind says "Behind since Monday" where the day stands.
- Left alone: a question, the Study bar, the form that starts a session. The results page was not seen: `study-app-probe` stops at a photograph before it (page.screenshot, 30 s), alone too, in the cloud container; the cause is not found.
- **Demo of the whole workflow** (31 December). His words: "A study campaign is essentially a phase of study. I am feel like I don;t have a good understanding of how study works and what my workflow will be… How are practice conceptual quizes added? It doe sntof eel intuitive… I need a full demo." Run in the real app, hidden, on a sample exam: https://claude.ai/artifact/3p6S6bpbtumA1BRV4F6VpY
  - Campaign is still in Worksheets: step 4 of the handover is not done.
  - Practice problems work both ways: a task's Start opens the Worksheets quiz, and its ratings, minutes and XP show in Study. A problem rated straight in Worksheets counts too, but its time is not in Hours, which adds up ticked tasks only.
  - Conceptual questions are found missing from the plan: no task kind, no phase, no door on the paper, no row in So Far, no hours. Attaching the database is in Papers' menu, and a quiz is under a paper's ⋯, Study…. After attaching, only a passing notice says it worked.
  - A phase cannot be added or changed after New Plan has laid them, so he cannot make a campaign of his own.
  - Smaller: Add Task will not add a Problems task until a title is typed; with no minutes given it says "0 min".
  - Drawn, not built, waits on his word (board: `study-questions-phases`): a Questions door, a questions task with Start, Questions right in So Far, and Add Phase… (name, dates, what it works on, how many a day).

#### Study is the whole study tool; Worksheets is a spreadsheet (31 December 2026)

**His words:** "study should be self contained. Worksheets is a tool like excel, study is what should pull insights and campaigns, dashboards, cp etc." "Worksheets should merely be a tool like excel that's it." "It should be where user builds quizzes." "Study is a planning tool first and foremost it helps a user build and execute a study plan that links to the resources from other extensions", the study guides, the flashcards, the notes in Canvas, "and even map the rising fellow cookbook problems uploaded to worksheets to the correct week." To the answer written back to him: "yes, exactly. Streamline". He starts studying on Monday 4 January 2027. "Once we have our final build we have to simulate full demos to find issues, not just ui issues, but logical issues or redundancies, inconsistencies, manual steps that can be automated, gaps."

**This replaces** the handover table and its four steps of 27 December: no trial week, and Worksheets keeps no practice of its own ("With Study off, Worksheets is still a whole practice tool" was Claude's rule, and wrong).

*Where each thing lives.*
| Thing | Home |
|---|---|
| Sheets and workbooks: open, edit, save, export, a sheet's cells in a page, Ask about cells | Worksheets |
| Problems (a question whose answer is a sheet), conceptual questions, tags, stars, notes, recipes | Study's questions |
| Quizzes of any mix, coverage quizzes, practice exams, the clock, ratings, attempts | Study's sessions |
| Campaigns | phases of Study's plan he adds, names, dates and shapes |
| Dashboard, scores, what is due, what is weak, XP, level, rewards, Cash Out | Study |

*The seam.* The core offers a generic sheet surface: a tool that can show a sheet registers it, and an extension mounts one (`api.sheets`: mount a workbook in an element, read it back, hear edits, show or hide a solution; read a workbook file into its sheets). Neither tool names the other. With the sheet tool off, a problem says it needs a tool that shows sheets, and everything else in Study works.

*His record.* Study takes over once, by itself: problems, attempts, ratings, times, stars, tags, notes, quizzes, rewards and cash-outs. The old tables are read, never written or dropped. The sums before and after are held equal by a test.

*One of each.* Star in Worksheets and Mark in Study are one thing. Easy, Medium and Hard are the ratings of a problem; a typed answer is marked right or wrong and counts in the same results.

*Study's places:* Home, Plan, Papers, Questions, Progress. Questions is the bank and where a quiz is built: what is filtered or ticked is what the quiz is made of. Progress is the dashboard and past quizzes. Worksheets has one: its sheets.

*Order.* 1 the seam and the record. 2 a problem in a Study session. 3 Questions and New Quiz. 4 phases he adds, and problems and questions laid on the weeks. 5 Progress, XP. 6 Worksheets let go to a spreadsheet. 7 the simulated runs: setup to exam day, a week as he studies, a week gone wrong; every find fixed.


*Drawn 31 December* (nine screens, inside the app): https://claude.ai/artifact/2ZGx2NeoZQtxdgMxJVEhJd. New Subject and New Plan are one form that reads the folder; Home's tasks hold questions and problems; Add Campaign… on Plan; Questions and Progress are new places; New Quiz… with a date becomes a task; the sidebar keeps Home and the subjects, as Materials, Review and Question banks are inside Papers and Questions; Worksheets' home is its sheets. Waits on his word before the screens are built; step 1 is being built.

**Step 1 built (31 December 2026): the seam and the record.** Nothing he sees changed.
- The core: `services/sheetSurfaces.ts` (`api.sheets`: `mount`, `readFile`) and `services/practiceRecords.ts` (`api.records`: `list`). Worksheets fills both (`sheetSurface.ts`, `workbookFile.ts`, `practiceRecord.ts`); turned off, a sheet another tool had up goes at once and hands back what was on it.
- Study: `study_020_sheets.sql` (problems, their work, tags, notes, time, exam marks, rewards, cash-outs, and a quiz's paper, limit and task on a session), `23-sheets.js`, `18-sheet-xp.js`, `23-takeover.js`. It takes the whole record by itself, goes on where it stopped, and until Worksheets lets go takes again only what is newer. A row he changes in Study is Study's from then on. The `ws_` tables are never written.
- XP: 10 a problem, 5 more for Easy, his rewards, and the full days already earned as one sum. Problems that did not earn in the campaign (essays, practice exams, generated) still do not, so the sum is the same.
- Kept out of today's screens until step 2: `stListQuestions`, `stListMarkedQuestions` and `stListSessions` leave problems and taken quizzes out unless asked.
- Not taken: the campaign, the imported day plan and the roster themselves (they become phases, step 4). Essay and qualitative problems are also in Study's "Problem Bank" from the older question seam, so they are there twice until step 6 withdraws it.
- Checked: 13 new unit tests (the sums before and after are equal; three broken copies each failed them), and the real app, hidden: 23 problems, work, a quiz, star, tag, note and cash-out taken, a sheet mounted from an extension (typed in, solution hidden and shown, taken down with Worksheets), a workbook imported and picked up. One check changed because the requirement did: `studyPane` counts Study's tables, 29 to 39.


*Step 1 done* (31 December, `24eb0b94`): the sheet seam (`api.sheets`), the old record handed over (`api.records`), Study's own tables for problems, work, time, tags, notes, rewards and cash-outs, and the take-over, whose sums are held equal before and after. 11,987 unit tests, the build, and a hidden run with both tools. One check changed because the requirement had: `studyPane` counts Study's tables, 29 to 39. Not proved: his own workbooks and his own record. The campaign's own day plan and roster are step 4's.
- "Brehm2007" now finds "Brehm et al. (2007)" by itself: "et al." and "and" are left out when names are matched.

*Steps 2 to 5 done* (31 December): a problem on its sheet inside a Study session; Questions and New Quiz; New Subject as one form that reads the folder; the plan laid by pages, questions and problems; campaigns; Progress and one XP.

*Step 7, the simulated runs* (31 December). Made-up material the size of the real exam: 14 papers, 262 problems, 263 conceptual questions, 3 practice exams, four paper decks of cards. Each find is fixed and most hold a test.
- *Setting up:* the wrong Mack was matched; notes pages were not; a date typed over the open calendar was ignored; quizzes of one or two questions were laid; Home was empty before the first day.
- *A day:* Home stayed on yesterday when left open past midnight; Done did not lead back to the day; a finished quiz led nowhere and its tab stayed; an exam's results read "0 of 20" before he had rated a single problem, now they lead to rating it.
- *A week gone wrong:* Replan left missed days behind and put work over the days' hours. It now lays what is left again, as a new plan would, with what was missed, inside every day's hours. A break does the same in one step (it put questions before their reading). A new exam date takes the practice exams' weeks along. A quiz he had begun stays his. A missed task can be started where it stands. Undo puts back all of it.
- *A campaign:* the same count was laid on a two-hour day as on a five-hour one; the short day now has what fits and the longer ones the rest.
- *Coverage quizzes:* two two-hour quizzes could land on a two-hour day; the series is now sized and dealt by each day's time.
- *The subject already in Study:* New Plan asked again for everything Study knew. It opens with his hours, exam date, time off and order, carries his own tasks over, and takes the old plan's place (Undo brings it back).
- *A workbook already in Worksheets:* read again in Study it is known again, by its file and, renamed, by paper and sheet; nothing doubles and ratings stay.
- *After the exam:* nothing is called Not Finished.

*Step 6 done: Worksheets is a spreadsheet* (31 December). One place: Open…, New Sheet…, and the folder's sheets and workbooks. Its problem bank, quizzes, dashboard, plan, roster, generator and chat tools are gone; the `ws_` tables are only read, for the take-over. Study has what they did: `study_progress`, `study_work` and `study_notes` in the chat, the Practice Problems block (blocks already on pages keep working), the open quiz and quizzes in the app's Home, Write Problems from a Document…, Rename… for a quiz.
- *Not carried over:* written problems are added at once, tagged `written`, instead of being reviewed first; the roster (a daily quiz of a tag's starred problems: Questions filtered by tag and star, New Quiz over many days, does it); importing a plan file.
- *Deleted with the code they tested* (36 files): unit `examConditions`, `quizClock`, and Worksheets' BankFilters, CampaignStory, Chat, CoverageQuizzes, Doors, FlashcardsOptional, ItemFormat, Plan, Practice, ProgressInsights, ProgressProvider, QuizMarks, QuizPreset, QuizRename, QuizSheet, ReviewRequest, Roster, Tags, WorkPicks; e2e `97-worksheet`; probes coverage-quizzes, getting-around-worksheets, problem-bank-reader and -render, study-picks, worksheet-dashboard, -import, -quiz-flow, -roster, -screens, -timed-quiz. Tested now by `studyBank`, `studyQuizSheets`, `studyLay`, `studyProgress`, `studyTakeOver`, `studyWorksheetParts`; nothing replaces the roster's and the plan import's.
- *Checked:* 11,905 unit tests; the keyboard audit at 0 on Study's screens, New Subject, New Plan, Add Campaign, Replan, New Quiz and Questions with rows ticked among them.
- *Reviewed* (one correctness review of the whole change, 31 December): 15 defects, all fixed, each held by a test (`studyRecordSafety`, `studyTakeOver`). The worst: an unchanged workbook read again hid unfinished work; looking at an old quiz made its rating the current one; Undo of a Replan took away what he added after it; a task's quiz of problems counted its hour twice; a new plan laid again what was already learned and lost the quizzes he had put on days.
- *The older probes* drive Study as it is now (31 December): usable 58, start 39, faults 12, walk 8, home 50, plan 86, papers 52, doors 25, syllabus 17, intake 13, coverage quizzes 11, questions 28, quiz 28, progress 14, assistant 31: all pass. They found that drop-downs in New Subject and Add Campaign changed nothing, that one workbook with no problems stopped Create halfway, and that a renamed quiz kept its old name in its tab: fixed. Checks removed because the requirement went: the Syllabus control and the links in the form, Worksheets' import and quizzes, the Recipes door, an open quiz listed on its paper.
- *Worksheets' probes* all pass; they found that of two sheets side by side the waiting one could miss its Work on This Sheet button: fixed.
- *Kept before closing:* what is typed on a problem's sheet is saved as he pauses and when the app closes.
- *Only his computer can show:* his own workbooks, notes and record; his model reading a syllabus, marking answers and writing problems.
- *Cost:* the session stands at 17 M new input tokens, 3.1 M written; the suite ran more than once because the piece was folded in five parts.
- *The removed checks, gone through again* (31 December). Two guarded something that should still be: Dark Sheet had been lost from a problem's More Actions (back, as an action the sheet tool offers its owner, `api.sheets`), and the exam's function list on a problem had no check (it held). Both are checked in `study-quiz-probe` now.

**Guides and sources by folder** (1 January 2027). His words: "that feels stupid, why not just point sources to specific folder, and guides to another." New Subject has Study guides and Source papers beside Folder; a folder that plainly holds one kind is found by itself. For a subject he has: Papers' More Actions, Folders…. What is in the folder decides, whatever the file is called; a file in neither goes by its name as before. Undo puts the files back. `studyFolders` holds the rule; seen in the app with guides named only "Mack.pdf". Not built: the plan still schedules guides only, and moving a task moves only that task.

**A move, and the plan round it** (1 January 2027). His words: "why not have both? have user choose each time they move something. we just have to be careful about study phases and all that. Come up with something solid, effective, efficient." Each move asks: Only This Task, or Rework the Plan, each saying what it does; with nothing else to change it does not ask; letting it go moves nothing.
- *What a rework keeps:* the later pages of a paper come after the reading he moved, and no more practice on it comes before than what is read by then; papers behind it use the days in between; the practice exams and the exam date stay; what he placed, pinned or ticked stays; every other day is inside its hours; nothing is lost or asked twice; one Undo.
- *The smallest change that holds* (`19-rework-model.js`): within the learning, only the stretch from the earlier day to where the papers it disturbs end; within another phase, the two days change places; across phases, or when a stretch cannot hold it, the whole plan is laid again, learning running on into the mixed practice and never into the exams.
- *Checked:* `studyMoveRework` moves every reading of a plan to several days and holds all of that each time, and each rule was seen to fail when broken. In the app: 9 pages moved from Tuesday to Saturday change nothing after the 12th; the first version changed 182 tasks.

**The whole season, every day of it** (1 and 2 January 2027). His words: "do. full demo, from planning till exam date." The real app, hidden, from setup on 3 January to the exam on 27 April 2027, each day's tasks worked with Start at the lengths they take (made-up papers, questions and ratings): a reading moved with Rework, a campaign added, two missed days and Replan, a trip, the app closed in the middle of a quiz, a narrow window for a week, Fridays given an hour. The last run: 250 h planned, 260 h worked, every task ticked, every problem and question seen, three practice exams sat. The demo page: artifact `639b393e-48bf-43f3-964d-94a02df828fc`.
- *Found and fixed in the plan:* practice piling up on a paper's last day (days from 0.79 to 1.72 of their hours; now 0.96 to 1.31, and one paper may end and the next begin in a day); coverage quizzes of 12 problems laid in the quarter hours a campaign leaves (a quiz goes only on a day that holds one; where the campaign goes through the rest the series is as many as fit); mixed practice called shorter instead of made shorter; "Due again" filled by minutes, hard problems filled up with the weakest, cards back in the last weeks; Replan fills short days as a new plan does, and what it says does not fit no longer counts quizzes a campaign stands in for.
- *Found and fixed in the day:* opening a one-page reading ticked it (the file passes page 1 on its way); 73 tabs open after five weeks (finished quizzes and the guide Start opened now close); Progress's tallest bars were all one height.
- *Found and fixed in the core:* with no model server answering, the list of models and the chat asked each other without end (11,000 requests in ten seconds, a second's freeze at a press). `languageModelsServiceProbe` holds it.
- *Fixed after the last full run, checked on their own:* the one-page reading, Replan's short days, the figure for what does not fit.
- *Seen and left:* the spreadsheet and PDF libraries log an error now and then when a sheet or a guide closes while they still draw; nothing was lost or shown wrong.
- *Check changed:* `study-home-record` finds a reading's row by its paper as well as its pages (stricter; it had taken two readings of pages 1 to 4 for one).
- *Cost:* the session stands at 20.4 M new input tokens, 3.27 M written, 39 leaks, mostly commands that printed too much.

**The worst season** (2 January 2027). His words: "We need a worst case scenario, massive delays, rework, replanning, loads of missed work ... sound, perfect, flexible, and will not break", and then "clear, simple, robust, intuitive" for someone who has worked nine hours. Checked four ways:
- *Random bad seasons, by the thousand days* (`tests/unit/studyLives.test.ts`, its seeds in `fixtures/studyLives.ts`; `STUDY_LIVES=200 STUDY_FROM=n` runs more): evenings skipped, quizzes left open, trips, other hours, the exam moved, campaigns, new plans, each thing undone now and then. After every act: no page or problem lost or doubled, no exam lost, nothing on a day off or past the exam, no day asked for twice its hours, Undo puts all of it back, no campaign left behind, Replan settles. About 60 kinds of break at first; over 1,000 seasons since, the last 240 with one left: two campaigns over more work than the days hold can share the days another way at the next Replan.
- *One worst season in the real app, hidden*, 4 January to the exam: ill ten days, three trips, 18 days lost, the exam moved to 25 March and back, a campaign over unread papers and two weeks of it missed, an hour a day from 20 March. No error, nothing lost.
- *The app killed while Replan saves; buttons pressed three times at once; a guide gone from the folder; the clock set back; hours of 24, -3 and "abc":* nothing lost, each said in words.
- *Four strangers* (agents told nothing but "you have worked nine hours", two on their first evening, two six weeks behind), and one correctness review (18 defects, all fixed).
- *What changed for him:* more work than time is laid honestly: reading first, repeats give way, days a little faster, the rest under Did Not Fit at the end of Plan, and Replan says all of it. Not Finished has Replan beside it and Start on each row, oldest first. Done short of a reading's end asks whether to keep the rest. Leaving a quiz asks, and the quiz waits on Home. Time off and a campaign removed lay the plan again at once. Undo says what it undid. The exam moved and moved back costs nothing. Weeks gone by are folded.
- *Left as it is:* a plan at the very edge of fitting can come back from an exam moved and moved back with a question or a page on another day.
- *Checks changed:* `studyRecordSafety` (no study day left: work waits, where it stayed on past days), `studyLay` (an hour on a Friday is a study day), `studyStart` (30 idle minutes while reading, a reading ends by itself only after 40% of its time), `studyPlanView`, `studyReplanModel`, `studyHomeRecord` (words), `studyBehind` (a campaign's rest waits), and the probes `study-plan-record`, `study-home-record`, `study-home-keys`, `study-faults`, `study-walk`, `study-planner` where the app now asks first.
- *Found in the last round:* a question on screen lost the keyboard to a sheet still loading (Escape did not close it; fixed for every dialog in the app, `overlayDialog` holds it). `touch-drag` closes the chat before it widens a Dashboard widget: beside an open chat the Dashboard is one column.
- *Cost:* the session stands at about 21.5 M new input tokens, 3.6 M written.

**The exam put off a few days** (2 January 2027). His words: "Usually I will register for a date, then sometimes the testing center has a later date open up and I reschedule, usually it is about 4 days to a week later." Tried months before, three weeks before, in the practice exams' weeks, the day before, on the day and the day after.
- *It did hold, but:* the new days stood empty until Replan was pressed; the practice exams stayed early, the last one ten days before the exam; with one quiz left the new week was nothing but what is due again; Undo did not bring the date back.
- *Now:* change the date in Plan Settings, close it, and the plan is laid again to it, hours the same way; a toast says so and its Undo brings back the date with the plan. The practice exams are counted back from the exam, one a week, never on its eve while another day holds one; the one set for that very day stays. The assistant's own change of the date does the same.
- *Checked:* `studyBehind` (the exam put off a few days), put-off exams in the random seasons (255 of them, none broken), and by hand in the real app, hidden, in February and three days before the exam.
- *Checks changed:* `studyPlanView`, the words said in Plan Settings no longer end "No task moved", because the plan follows.
- *A rule put back to full strength:* `studyLives` asks again that Replan pressed twice, and the exam moved and moved back, give the very same plan; it had been loosened earlier the same day. The seasons it always runs pass. In long runs of other seasons about 2 in 120 still come back with some work on other days: open.
- *One allowance stays:* a campaign's leftovers with no day may be over 900 minutes, because they wait as one task and no day is asked to hold them.

**The phases are his** (2 January 2027). His words: "Why would we dictate phases for a user??? I said it needed to be flexible. We want the user to have ultimate control in set up ... Each demo should have set its own phases, it should have tested all this." On 31 December his settable phases had been replaced with four of Study's own; that is taken out, and campaigns with it (a campaign was only a phase).
- *A phase* is a name, its days, what he works on and how: read the guides, read with notes, the source papers, the questions or the problems (all, one workbook, hard or wrong, never tried, starred, a tag), flashcards, coverage quizzes, practice exams, what is due again; paper by paper or mixed; of all papers or some; at his own minutes. As many as he wants, one inside another if he likes. Study names none; Suggest gives some to begin from when he asks.
- *The plan's form* (New Plan and Plan Settings are one): plan file, dates, phases with the hours each needs beside the hours its days have, versions of his hours side by side (Floor, Standard, Stretch), hours that change from a day on, days off, catch-up days, minutes a page, a problem and a question, the papers' order, and the plan drawn under it. Fit Dates gives each phase its share of the time by its work. Closed by mistake, it is offered back as it was.
- *A plan file* (`*.plan.json`) in the exam's folder is in the form when it opens; Save Plan File… writes one from a plan. His own is `tests/unit/fixtures/studyPlan.plan.json`, which the tests are run on: six phases from 4 January to 20 April 2027, three versions, rest weekends, catch-up days.
- *How it is laid* (`19-phase-model.js`): each phase is worked out from what the subject holds now, less what is done, his or taken away. So Replan, another exam date and a workbook that comes late are one thing, and the same plan always comes out the same: the 2 seasons in 120 that did not are gone. What a phase has no room for goes to catch-up days, then to days with time over, then waits under Did Not Fit. A moved task changes the fewest days that can take it. The phase that runs up to the exam follows it when it moves.
- *New Subject* asks only for the material, then opens the plan's form: all of it is in Study before a plan is made, as he asked.
- *Papers* on Home counts the pass he is on, not all six at once.
- *Found on the way:* what a dialog asks for (a list, a question, a field) opened behind it, in the whole app (`promptLayer` holds it); coverage quizzes of 20 got no day on two-hour days (they are as long as his days hold).
- *A review found 14 faults the random seasons could not*, all fixed, each with a test in `studyPhases`: the plan's own file put back into it asked for finished work again; source readings opened the guide; "never tried" lost problems at each Replan; cards gone through in mixed practice came back; taking off one phase took those without work with it; Undo of the settings took time off added since; a new plan's catch-up days gave way to the old plan's; a weekday's hours changed nothing once newer hours were in force; a plan from before had its campaign's finished work asked again.
- *Checked:* his own plan from its file, every version (`studyPhases`); random seasons, each person with phases of their own over any work, side by side or with gaps (`studyLives`, about 700 run, the last 200 without a fault); three whole seasons of his plan in the real app, hidden: Standard, Floor falling behind (ill ten days, two more weeks lost, the exam put off in its last week), Stretch (a trip, the Floor taken from 2 March, the exam put off).
- *His dates against the dates that fit best* (stand-in material of the size of his: 392 pages of guides, 70 cookbook problems, 518 in the workbook, 280 questions, at 8, 15 and 3 minutes): on Standard all of it fits, with three days of work after its phase; Fit Dates ends the cookbook phase on 15 February and gives the problems 16 February to 16 March, and then nothing is late. On Floor the problems want 144 h of the 93 their phase has, so they run on.
- *Checks taken out, with what they held:* most of `studyLay` (the four phases Study laid itself, which are gone), two of `studyPlanView` (Plan Settings saving each answer at once; it is a form with Save now), one of `studyPlanRules` (which of Study's phases a short plan dropped), one half of a `studyRecordSafety` test (a cards task for a paper with no cards). *Changed to phases he set:* `studyBehind`, `studyMoveRework`, `studyRecordSafety`, `studyPlanRecord`, `studyPlanRules`, `studySetup`, `studyDayModel`, `studyPane`, and the probes `study-plan-quizzes`, `study-plan-chat`, `study-xp`, `study-home-record`, `study-plan-record`, `study-walk`, the audit's seed and screens.
- *The three seasons ended so:* Standard, 431 h worked of 498 with the exam put off a week, all done, nothing waiting; Stretch, then the Floor from 2 March, 412 of 428 h, nothing waiting; Floor with three and a half weeks lost, 322 of 381 h, 36 h named under Did Not Fit. No page, problem or exam lost in any.
- *Cost:* the session stands at 22.7 M new input tokens, 3.88 M written, 59 leaks, mostly commands that printed too much.
- *At the end:* 12,014 unit tests and every Study probe pass; the keyboard audit of the plan's form, Plan and New Subject is all 0. `companion-tools`, left open at first, was Budget dropping mail: a bank email naming a card as "ending 4242" (without "in") was put down as no money moved and never shown; it goes to the model now. Emails the bank's rules read are in the run's record too. The probe accepts the charges in Review before it looks for the bill, because charges the model reads count only then.
