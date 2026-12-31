// @acceptance: Plan is Study's view by plan, on Study's own record: the weeks to the exam, each day with its hours and its tasks, phases and breaks shown, spare or over hours said; what he places stays placed, Study moves nothing on its own, Replan… previews, applies on confirm and is undone exactly; New Plan… makes a plan in the same format and no canvas page
// Written from the request and the agreed drawing alone, before the build, by
// a verifier that builds none of it, and seen to fail on the app as it was
// (dev at 0d79b4d8, 2026-12-05). The builder does not edit this file: a check
// that is wrong is reported, not changed.
//
// The request (docs/MASTER_LIST.md, "He said go on the second drawing" and
// "Build it all. No stops.", 2026-12-05; the drawing docs/study-one-system.html,
// its Plan window): "just make sure the plan creation and all that is updated
// to the format you suggested. If we can make this more streamlined by not
// relying on canvas pages for this, then we do that. Logic for adding breaks,
// moving unfinished things, and even adding. For example, I will often plan to
// study a specific topic on a day, user should have full control of that. The
// system should not fight the user." Piece 2 of the build, "Plan and New Plan
// on the record: weeks list, day strip, hours, day off, breaks, a paper pinned
// to a day, spare hours, Replan with a preview, Undo." The rules agreed: what
// he places stays placed; Study never reshuffles on its own; a replan moves a
// task only when Study placed it, it is not pinned, not done and not in the
// past, and a snapshot is kept for Undo; New Plan creates no database pages.
//
// What a person must find when the piece is done (the letter is the
// statement; PARALLX_PROBE_ONLY=1,2,3,4 takes the runs of this file):
//
//   A  Plan, opened by study.openPlan and from Home: the weeks of the plan as
//      a list ("Week 1" to "Week M"), the phases named, the exam date in
//      words; an open week is seven days, Monday to Sunday, each with its
//      hours or off, today marked; a day pressed lists its tasks; the week
//      says its hours and how its planned work compares ("5 h to spare").
//   H  Home says the spare hours of the week; with more work than hours it
//      says "over" and offers Replan…; a task dragged from Home's day onto
//      another day of the strip is on that day, pinned.
//   B  Add Task on any day of the plan: his, pinned; the week's line follows
//      ("1 h over").
//   C  A task is moved to another day from its menu, by dragging it onto the
//      day, and by the keys alone; each is then his and pinned; nothing else
//      moves.
//   D  A day's hours are set; a day is marked Day Off and brought back; the
//      day and the week's line follow; no task moves by itself.
//   E  Add Break… over a range of days (Planner off): the days are off, the
//      break is named, the week's line follows; Study's tasks on its days go
//      where the dialog said they would, his stay, one Undo puts all back
//      (ruled 2026-12-06, see E5 below); a
//      break that ends before it starts is refused in words; the break
//      removed, the days have their hours again and still nothing moved.
//   F  A paper put on a day is pinned to it with work of that paper on it.
//   G  Replan… opens a preview that names what would move, from which day to
//      which; cancelled, nothing changed; confirmed, only tasks Study placed,
//      not pinned, not done and not in the past moved, none is left on a day
//      without hours, and nothing was added or dropped; Undo puts every task
//      back exactly, also after the app was closed and opened.
//   K  Every control on Plan has a name; the weeks and days are reached and
//      pressed by the keys with the focus shown; the preview keeps Tab
//      inside; the actions are named "Replan…", "Add Task", "Add Break…",
//      "New Plan…"; no uppercase label.
//   R  All of it is as he left it after the app is closed and opened, and
//      after Study is turned off (its command gone) and on.
//   N  New Plan…: with no plan, Plan offers it; it asks the exam date, the
//      start and the hours of the week; an exam on or before the start is
//      refused in words; Create writes the plan to Study's record with its
//      phases, lays tasks on the days that have hours (each guide's pages
//      once, in order), makes no canvas page or database, and shows the
//      plan; it is there after a restart.
//   Z  Nothing Plan did made, trashed or deleted a canvas page; no page
//      errors.
//
//   The second build round (added 2026-12-06, before it was built, from the
//   caller's list of what the round must do):
//   O  Replan keeps the order of the work (O1); it leaves no Study task on a
//      day without hours, the exam day or after while a day with hours
//      remains (O2); with none left it says so in words and moves none (O3).
//   W  The week's line uses the hours LEFT this week (today on) against the
//      open work on those days: on a late day, the earlier days ticked and
//      today over, it says over and offers "Replan…" (W1 Home, W2 Plan).
//   U  Undo after Replan… pressed on Home is offered on Home, even with Plan
//      open in another tab (U1).
//   N  New Plan… (more): the exam and start in the kit's date field (N9);
//      the hours of each weekday (N10); time off as a range of days (N11);
//      the paper order by drag and by keys (N12); a preview that is the plan
//      as Plan shows it, with its spare hours, then Create (N13); a press
//      outside the form loses nothing (N14); a plan with no day with hours in
//      its dates refused in words (N15); problem phases laid when a tool
//      holds problems, New Plan run from the palette right after launch (N16).
//   E  Add Break… (more): its dates in the kit's date field (E4); it shows
//      where its tasks would go before Add (E5); a removed break can be
//      undone (E6) and is announced (S4).
//   V  Home and Plan share one header with the views as one set (tabs or a
//      segmented control), the current one marked, reached by keys (V1-V3).
//   T  Plan's settings after creation: exam date, each weekday's hours, time
//      off and a figure of spare hours for the whole plan (T1); changing one
//      moves no task, the figure follows (T2) and offers Replan… when over
//      (T3).
//   M  His tasks, his days and the paper he put on a day are told apart from
//      Study's by sight and in the spoken name: on Plan (M1 tasks, M3 days)
//      and on Home (M2).
//   S  A move (S1), a replan (S2), an Undo (S3) and a removed break (S4) are
//      said in a live region that was there before the words came.
//   Y  Plan marks today with aria-current="date" (Y1) and by sight in a
//      narrow pane (Y2); the current week is said to be "this week" (Y3).
//   X  A task dropped onto the exam day (X1) or a day gone by (X2) stays
//      where it was, and the refusal is said in words.
//   Q  Each phase named once, as a heading over its weeks (Q1); a week's row
//      names its papers (Q2); this week reads "0 of 13 h", done of planned
//      (Q3).
//   K4 The day-off control is "Day off", in sentence case.
//    0  is not in the request: the ground the other checks stand on (the app
//       as it is makes the subject; the plan of run 1 is written into Study's
//       record with the app closed and Home shows it). Its checks pass before
//       the build and must go on passing.
//       Three more hold before the build because the old New Plan sheet did
//       them too, and are printed as kept: N2 (it asks the exam date, the
//       start and each weekday's hours), N3 (an exam on or before the start
//       refused in words), N6 (the plan's tasks carried into the record lie
//       on days with hours, the first guide's pages once, in order). Every
//       other check fails before the build.
//       Of the second round three hold on the app as it is, and are printed
//       as kept: N10 (the form already has a field for each weekday), N16
//       (problem phases were laid in the run here: the palette used as soon
//       as Study's command was there, Worksheets already on from the last
//       launch; the race between New Plan and the tools' progress could not
//       be made to show), O3 (with no day left, the preview already says "4
//       tasks have no day with room before the exam" and moves nothing).
//       KEPT therefore holds N2, N3, N6, N10, N16, O3.
//
// On the app as it was (0d79b4d8, 2026-12-05, Linux, America/Chicago, a
// Saturday; one run of 202 s): 45 checks, 6 ok, 39 FAIL. The
// ground 3 of 3 ok; the three kept 3 of 3 ok; the new behaviour 0 of 39 ok
// (Z2, no page errors, counts only on a run in which a check of the new
// behaviour passed, so it fails before the build). There study.openPlan
// leads to Home, which names the phases, the exam date and this week's days:
// A3 and A4 therefore count only with Plan in front (every week named), and
// Z1 only on a run in which Plan opened. With no Plan the checks after A2 are
// still run, each failing on what it cannot find.
//
// Before the second round was built (dev at e79645b6, 2026-12-06, Linux;
// runs 1 and 2 in Pacific/Kiritimati, a Monday; run 3 in America/Chicago, a
// Sunday; one run of 187 s): 86 checks, 50 ok, 36 FAIL. The ground 5 of 5
// ok; kept 6 of 6 ok (N2 N3 N6 N10 N16 O3); every check of the first round
// ok as before; every new check of the second round FAIL, 36 of 36: Y1 Y2
// Y3 Q1 Q2 Q3 V1 V2 V3 S1 S2 S3 S4 M1 M2 M3 K4 E4 E5 E6 X1 X2 N9 N11 N12
// N13 N14 N15 W1 W2 U1 O1 O2 T1 T2 T3.
//
// How it runs. One workspace made once by the app through New Subject… (a
// syllabus and a folder of Rising Fellow files; a scripted model stands in for
// the owner's to read the syllabus: the plumbing only), copied for each run.
// Planner is turned off in both runs. The zone is the first of
// America/Chicago, Pacific/Kiritimati, Pacific/Pago_Pago in which today is
// not a Sunday (Linux and macOS; Windows keeps its own zone: on a Sunday
// there, run it the next day). A run across local midnight reads another
// today than the plan was written for: run it again.
//
//   run 1 (the plan written into the record, app closed; today B, W the
//     Monday of B's week). "Spring Block", start W-7, exam W+46 (a Friday):
//     eight weeks, today in week 2. Mon to Fri 2 h, Sat 3 h, Sun none (13 h a
//     week). Phases "First Pass" (to W+20) and "Problem Drill". Tasks, all
//     Study's (placed_by 'study', pinned 0), 120 min each unless said:
//       W-7  Read Mack (1994), pages 1 to 10        ticked
//       W-6  Read Mack (1994), pages 11 to 20       not ticked: a missed day
//       B    Read Mack (1994), pages 21 to 30
//       W+7  Read Venter (1998), pages 1 to 7
//       W+8  Read Clark (2003), pages 1 to 9
//       W+9  Read Goldfarb (2010), pages 1 to 6
//       W+10 Read Brehm et al. (2007), pages 1 to 10
//       W+14 Notes on Venter (1998)                 60 min
//       W+15 Notes on Clark (2003)                  60 min, ticked ahead
//     Week 3 (W+7 to W+13) holds 8 h of work in 13 h: "5 h to spare". The
//     probe then, by mouse and keys: adds "Zebra drill" (360 min) to its
//     Friday and "Quokka review" (60 min) to its Monday; moves Clark's
//     reading to Saturday by the menu, Brehm's to Friday by a drag, Quokka to
//     Tuesday by the keys; sets Friday to 5 h; takes Saturday off and back;
//     adds the break "Okapi trip" Monday to Wednesday; puts Goldfarb (2010)
//     on Thursday of week 4; replans, undoes, replans, restarts, undoes,
//     replans; removes the break.
//   run 2 (no plan). New Plan… from the empty Plan: start today, exam 40
//     days on, Mon to Fri 2 h, Sat 3 h, Sun none where the form asks each
//     weekday, else 13 hours a week. While filling it: a press on the
//     workbench beside the form (N14); time off today+10 to today+12 (N11);
//     Clark dragged to the top of the papers, Brehm moved up one by the keys
//     (N12, wanted Clark, Mack, Venter, Brehm, Goldfarb); the preview pressed
//     (Preview, See Plan, Show Plan, Next or Continue) before Create (N13).
//     At its end, New Plan… again with start today, exam today+3 and hours
//     only on the weekday of today+4 (N15).
//   run 3 (zone: of Chicago, Kiritimati, Pago Pago, London, Tokyo and Los
//     Angeles the one where today is latest in its week; today B on weekday
//     e >= 1, W its Monday). "Late Block", start W-7, exam W+30, every day
//     2 h, one phase "First Pass". Written with the app closed: a ticked
//     "Warm-up" (120 min) on each day before B; a "Filler" (120 min) on each
//     day after B this week; on B Mack's reading, 180 min: the hours left
//     this week 2(7-e) against 2(7-e)+1 of open work (1 h over), the seven
//     days 14 h against less. W+7 is the break "Okapi trip" holding Venter's
//     (ord 1) and Clark's (ord 2) readings, 60 min each; W+8 is his day of
//     4 h with Goldfarb's reading (Study's, ord 1) and his own "Hippo review"
//     (pinned, ord 2); the exam day holds Brehm's reading. The probe then:
//     Home's line (W1), "Yak notes" added on Home (M2), Plan's line (W2),
//     today's reading dragged onto yesterday (X2), Plan in one editor group
//     and Home in another, replanned from Home and undone there (U1), today
//     ticked, replanned from Plan (O1, O2) and undone, the plan's settings
//     (T1 to T3), then with the app closed a break over every day from today
//     to the day before the exam, and Replan… (O3).
//   run 4 (no plan; Worksheets turned on, its table made, the app closed,
//     four problems of Mack (1994) written into ws_items). The app opened
//     and, as soon as Study's command is there, the palette: "New Plan",
//     Enter, the form filled as in run 2, Create (N16).
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/study-plan-record-acceptance.mjs [outDir]
//
// Where a result is read from. Never from what the probe typed alone. What
// Plan and Home show from the page (the words a person sees, the controls'
// spoken names and states); Study's record from its file
// (<workspace>/.parallx/extensions/study/data.db: st_plans, st_plan_phases,
// st_plan_days, st_plan_breaks, st_tasks, st_plan_undo, as
// study_014_record.sql made them); the canvas from the workspace's file
// (<workspace>/.parallx/data.db: pages, databases). What a week's line must
// say is worked out by the probe from the record: the hours of its days from
// today on (all seven for a week ahead; the week rule, none in a break, a day
// he set standing over both) less the planned minutes of its tasks not ticked
// on those days. Changed 2026-12-06 for the second round, as asked: it was
// the hours of all seven days against all the week's work not ticked. The
// checks of a week ahead (A6, B2, D1 to D3, E1, E3) read the same either way.
//
// Fixed words (the builder keeps them): "Plan" (the control on Home that
// opens it), "Replan…", "Undo", "Add Task", "Add Break…", "New Plan…",
// "Day off" (sentence case, from the second round), "Week N" (each week of the list), "spare" and "over" (the week's
// line: "5 h to spare", "2 h over"), "Move to…" (a task's menu). The "…" is
// the one character U+2026.
//
// What the probe holds on to (settled the least restrictive way it could be
// read; the builder keeps these, or the check fails):
//   - as today: New Subject (its sheet), study.openHome, study.openPlan,
//     study.newPlan; Home as piece 1 left it (a task is a line with one tick
//     control whose spoken name holds its words; a task's menu is a button on
//     its line with aria-haspopup or named More…, else a right click, its
//     items [role="menuitem"]; "Add Task" gives a field for the title and one
//     for minutes, Enter or Add adds it; Home's strip of days)
//   - Plan is an editor of Study (its id begins with Study's tool id). Each
//     week of the plan is named there: an element whose aria-label or words
//     begin "Week N". Where a week can be opened and closed, that element (or
//     one inside it) carries aria-expanded and a click or Enter opens it;
//     where there is no aria-expanded every week is taken as open
//   - an open week shows its seven days, each a control (button, tab, option,
//     radio, link) whose name or words hold its weekday ("Mon" or "Monday")
//     and its day of the month, as on Home's strip; a day with hours says
//     them ("2 h"), a day without says off, rest, free or break; today's day
//     says "today" in its name or carries aria-current="date", and no other
//     day does. The days are looked for inside the week's own block (the
//     element named "Week N", the block around it that holds no other week,
//     what follows it up to the next week, and what its aria-controls names)
//   - a day pressed shows its tasks, as lines with ticks like Home's: the day
//     is then marked (aria-pressed, aria-selected, aria-checked or
//     aria-current), or the task's line sits inside an element whose
//     aria-label names the day. A task's tick is named with its kind word,
//     its paper's first word and its pages ("Read Clark (2003), pages 1 to
//     9"); one he added with its title
//   - the week's line: inside the week's block, "N h" for its hours ("13 h")
//     and a figure with "spare" or "over" ("5 h to spare", "5 hours spare",
//     "2 h over", "over by 2 h"); minutes may be said as "30 min"
//   - "Add Task" on Plan adds to the day shown
//   - "Move to…" in a task's menu gives a list (menu items, options or a
//     quick pick's rows) in which a day is named with its weekday and day of
//     the month; by keys the list is walked with ArrowDown and the row the
//     focus or the highlight is on (focus, aria-activedescendant,
//     aria-selected or the quick pick's active row) is taken with Enter
//   - a drag: the mouse pressed on the task's line (on a handle named for
//     dragging, reordering or moving where there is one, else on its words),
//     moved onto the day's control, released
//   - a day's hours: with the day shown, a field (input or spinbutton) named
//     with "hours" (not the week's); or an item named with "hours" in a right
//     click on the day or behind a button named for the day's actions, then a
//     field; Enter sets it
//   - "Day Off": a control named so (button, switch, checkbox, menu item)
//     with the day shown, or in the day's right-click menu, or behind a
//     button named for the day's actions. Used again on a day that is off
//     (or a control beginning "Study Day", "Day On", "Not Off", "Undo Day
//     Off", "Remove Day Off") it gives the day back its hours
//   - a paper on a day: a control named "Paper", or beginning Pin, Put, Set,
//     Choose, Change or Add and holding "Paper" ("Pin Paper…"), found the
//     same three ways; it gives a list in which each paper is an item named
//     for it
//   - "Add Break…" gives fields for a name (optional), a start (label holds
//     start, from or first) and an end (end, until, last or to), in a dialog
//     or on Plan, and a button Add, Add Break, Save, Done or Create. The
//     break's name is then on Plan, with a button beginning Remove or Delete
//     that names the break (or "Break") or sits in the block around its name.
//     A refusal: role="alert", aria-invalid="true", or words about the end
//     and the start (before, after)
//   - "Replan…" opens a dialog (role="dialog") that keeps Tab inside, with a
//     button beginning Replan, Apply, Move, Confirm or OK and one named
//     Cancel; Escape cancels. "Undo" is a button named so, on Plan or in a
//     notice, after a replan, and on Plan again after a restart
//   - New Plan…: fields named Exam (date), Start (date), and either one field
//     a weekday (its name holds the weekday, not "work") or one named for the
//     hours a week ("Hours a week", "Weekly hours"); a Name field is filled
//     when there is one; steps are passed with Next or Continue; the plan is
//     made by a button Create, Create Plan, Make Plan, Finish or Done. A
//     refusal as for a break, or Create not available
//
// How the request is read where it leaves room (told to the builder):
//   - "what the week's planned work comes to": the planned minutes of the
//     week's tasks not ticked; "its hours": the hours of its seven days
//   - "pinned": st_tasks.placed_by 'user' and pinned 1; a day he set is a row
//     of st_plan_days with pinned 1
//   - "Study never reshuffles on its own": after each thing he does, every
//     task he did not act on is on the day it was on, in the record
//   - "a paper put on a day": st_plan_days has the paper and is pinned, and
//     at least one task of that paper not ticked is on that day, his and
//     pinned (a new task or the paper's next one moved there: both are taken)
//   - "Replan… moves": a task changes its day; no task is added, dropped or
//     split by a replan; a task moved by a replan stays Study's (placed_by
//     'study', pinned 0); a replan leaves no movable task on a day without
//     hours and puts each on a day from today to the day before the exam
//     that has hours
//   - "Undo puts every one back exactly": every task's day, order, placed_by,
//     pinned and carried_from as before the replan
//   - "undo state as far as is reasonable": after a replan and a restart,
//     Undo is still offered on Plan and still puts everything back
//   - a task may be dragged onto a day without hours (Home's Sunday when
//     today is Saturday): he has full control
//   - New Plan's tasks: Study's (placed_by 'study', pinned 0), on days from
//     the start to the day before the exam that have hours; the first paper's
//     readings (kind 'read', target_from to target_to) cover its guide's
//     pages once, in order
// Settled for the second round (the caller or the owner may overrule):
//   - E5 and E1 (ruled 2026-12-06, after the build: the reading first
//     settled here, that Add Break moves nothing and Replan… moves the
//     tasks, contradicted the owner's agreed text, docs/MASTER_LIST.md
//     "adding one shows where its tasks would go first"): Add Break…, its
//     days set and before Add, names in its dialog each of Study's tasks on
//     the break's days with a day it would go to, and nothing has moved
//     (E5); on Add exactly those tasks go to days with hours the dialog
//     named, still Study's, his stay, none of Study's is left on the break,
//     and one Undo puts the break and the tasks back (E1). G then needs a
//     task stuck on a day without hours from elsewhere: Monday of week 4,
//     holding Study's notes on Venter, is taken off (Day off) before G
//   - "before the plan start" can only be tried where it is also a day gone
//     by (X2); the exam day is X1
//   - the whole-plan figure (T) is taken with or without the work left
//     undone before today: today to the day before the exam, its hours less
//     the open work on those days (or less all open work)
//   - his, by words: "placed by you", "added by you", "moved by you", "set
//     by you", "put by you", "chosen by you", "by you", "you placed", "you
//     moved", "you added", "you set", "you put", "you chose", "pinned",
//     "yours". By sight: the line's or the day's visible words, or an icon on
//     it (an element with no words and a title or aria-label) saying so.
//     Spoken: the tick's or the day's name or description
//   - the views (V): a control named "Home" and one named "Plan" inside one
//     tablist, radiogroup, group, toolbar or navigation of at most six
//     controls; current by aria-current, aria-selected, aria-checked or
//     aria-pressed
//   - a live region (S): an element with aria-live polite or assertive, or
//     role status or alert, on the page before the act; its new words count
//   - kit date field: button.px-pickfield; pressed it opens a month with a
//     field to type a date; YYYY-MM-DD and Enter pick it; its spoken name
//     then holds the date in words ("Apr 30, 2027")
//   - O1's order: Study's tasks on each day that received a moved task,
//     sorted by ord (then id) in the record and by their place on Plan, must
//     be in the order of their (date, ord, id) before the replan. His tasks
//     on the day are left out
//   - U1: Plan open in another tab is Plan kept on screen in a second editor
//     group (Split Editor Right, then Home opened in the first); Undo counts
//     on Home in Home's group or in a notice. Where Home offers no Replan…
//     (the app as it is, its line not over), study.plan.replan is run with
//     Home in front, so the Undo is still tried
//   - Y2's narrow pane: the window narrowed (never under 640 px) so the
//     editor part is about 500 px wide; today's day must be whole on screen
//     and differ in look from the day beside it, or show "today"
//
// Not checked here: a drag by a finger and the drag's key route as the kit
// has them (touch-drag-probe and keyboard-audit-probe are the place); breaks
// read from Planner (a later piece; here only that breaks work with Planner
// off); the phases changed before Create; time off and the paper order
// changed in the plan's settings after creation; a drag of a task before the
// plan's start that is not also in the past; practice exams and coverage quizzes laid
// on days; a second plan; a plan whose exam has passed; the look of Plan
// (light, dark, narrow), which visual-consistency-probe reads; a real model.
//
// Retires: (for the caller to apply with the build; nothing is deleted by
// this commit)
//
//   tests/probes/study-plan-acceptance.mjs, the whole file. It guarded the
//     plan as a canvas page with the databases Plan, Week, Phases and Days,
//     the three plans (Floor, Standard, Stretch), rules changed in a database
//     and Days following, Edited days, the plan's tab. All of that surface
//     goes. What must survive is here: an exam on or before the start refused
//     in words (N3), the plan found from Home (A2), keys, names and focus
//     (K), Study off and nothing of the plan runs (R2). The three plans, the
//     hours goal and "needs 84 h, has 72 h" are not in the agreed format and
//     are not carried.
//   tests/probes/study-plan-tab-probe.mjs, the whole file: the old plan
//     tab's days-left number and phase strip (classes .st-plan*). The phases
//     named on Plan are A3 here.
//   tests/probes/study-placing-acceptance.mjs, the whole file: Phases' Work
//     column, Units' Guide Pages and Days' Tasks cells in the canvas. What
//     survives is here as N6 (each guide's pages placed once, in order, on
//     days with hours, none on a day without) and stays unit-tested in
//     tests/unit/studyPlacing.test.ts (the placing model is kept whole).
//     Re-placing when a rule changes (its F) is replaced by the agreed rule
//     that nothing moves until Replan… (D4, E1, G here). Notes and Practice
//     Exams phases laid on days are not carried: owed by the piece that lets
//     New Plan choose a phase's work.
//   tests/probes/study-phases-acceptance.mjs, the whole file: the old sheet's
//     phase editor (Add a Phase, Fits or N h short, Check Every Day, Phases
//     rows). What survives is here: New Plan gives the plan its phases, in
//     order, without overlap, inside its dates (N4), named on Plan (N7).
//   tests/probes/study-breaks-acceptance.mjs, the whole file: breaks on the
//     old sheet and as Rest rows of Phases. What survives is here: a break of
//     any range added with dates (E1), counted out of the hours once (E1's
//     line), refused when it ends before it starts (E2), removed (E3).
//   tests/probes/coverage-quizzes-acceptance.mjs: retire only its run 2 (F:
//     a Phases row with Work Quizzes placing "Coverage quiz k of N" on Days,
//     and G where it re-places them from Items): they write the Phases
//     database, which goes. Run 1 (Worksheets' own series, A to E) guards
//     nothing of this piece: keep it. Quiz tasks laid on days are not carried
//     here (see Not checked).
//   tests/probes/study-walk-acceptance.mjs: retire checks 7.1, 7.2 and 9.1
//     (the old New Plan sheet's words for Personal and Work, Floor, Standard
//     and Stretch, and "Days off before the exam"). Its 9.2 to 9.4 and phases
//     3, 4, 6, 8 guard New Subject's units, which this piece does not
//     replace: keep running PARALLX_PROBE_ONLY=3,4,6,8 and 9.2 to 9.4.
//   tests/unit/studyPlans.test.ts, studyPlanBreaks.test.ts,
//     studyPlanPhases.test.ts and the reconcile and rules blocks of
//     studyPlanModel.test.ts: they test the code that kept the plan's canvas
//     databases in step (29-plans.js, the sheet's models). Keep the blocks on
//     the date helpers, stPlanHours and stPlanPhases for as long as those
//     functions stay.
//   Not on the caller's list, found by reading (not run here): audit-seed.mjs
//     with keyboard-audit-probe.mjs and visual-consistency-probe.mjs make
//     their plan through the old sheet and call study.openPlan; they need the
//     new New Plan… to seed from.
import { _electron as electron } from 'playwright';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.resolve(process.argv[2] ?? path.join(REPO, 'test-results', 'study-plan-record-acceptance'));
const ELECTRON = path.join(REPO, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron');
const ONLY = (() => {
  const raw = String(process.env.PARALLX_PROBE_ONLY || '').trim();
  return raw ? new Set(raw.split(/[\s,]+/).filter(Boolean).map(Number)) : null;
})();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const noExt = (f) => f.replace(/\.[a-z0-9]+$/i, '');
const base = (rel) => path.basename(rel);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const num = (v) => (v === null || v === undefined || v === '' ? 0 : Number(v));
async function until(fn, ms = 5000, step = 100) {
  const end = Date.now() + ms;
  for (;;) {
    let v = null;
    try { v = await fn(); } catch { v = null; }
    if (v) return v;
    if (Date.now() >= end) return null;
    await sleep(step);
  }
}
function must(value, what) {
  if (!value) throw new Error(`could not find ${what}`);
  return value;
}

// ── The checks ────────────────────────────────────────────────────────────────
const results = [];
function record(id, label, ok, got) {
  const detail = got === undefined ? '' : ` :: ${String(typeof got === 'string' ? got : JSON.stringify(got)).replace(/\s+/g, ' ').slice(0, 900)}`;
  console.log(`${ok ? '  ok ' : ' FAIL'} ${id} ${label}${ok && !detail ? '' : detail}`);
  results.push({ id, label, ok: !!ok });
}

// ── Dates ────────────────────────────────────────────────────────────────────
const DAY_MS = 86400000;
const utc = (s) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
const addDays = (s, n) => new Date(utc(s) + n * DAY_MS).toISOString().slice(0, 10);
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAY_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const WEEKDAY_REST = { Mon: 'day', Tue: 'sday', Wed: 'nesday', Thu: 'rsday', Fri: 'day', Sat: 'urday', Sun: 'day' };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const wdIndex = (s) => (new Date(utc(s)).getUTCDay() + 6) % 7;
const weekdayOf = (s) => WEEKDAYS[wdIndex(s)];
const mondayOf = (s) => addDays(s, -wdIndex(s));
const weeksBetween = (a, b) => Math.round((utc(mondayOf(b)) - utc(mondayOf(a))) / (7 * DAY_MS));
/** A day as the page must name it: its weekday (short and long) and its day of the month. */
const dayOf = (date) => ({ date, wd: weekdayOf(date), long: WEEKDAY_LONG[wdIndex(date)], d: Number(date.slice(8, 10)) });
const weekOf = (date) => Array.from({ length: 7 }, (_, i) => dayOf(addDays(mondayOf(date), i)));
const dayRe = (date) => { const d = dayOf(date); return new RegExp(`\\b(?:${d.wd}|${d.long})\\b[^\\d]{0,12}\\b${d.d}\\b`, 'i'); };
/** The words that name a day in a sentence: its weekday, its date, "14 December", "December 14". */
function dayMarks(date) {
  const d = dayOf(date); const m = Number(date.slice(5, 7)); const mon = MONTHS[m - 1].slice(0, 3);
  return [dayRe(date), new RegExp(date), new RegExp(`\\b${d.d}(?:st|nd|rd|th)?\\s+${mon}`, 'i'), new RegExp(`\\b${mon}[a-z]*\\.?\\s+${d.d}\\b`, 'i'), new RegExp(`\\b${m}/${d.d}\\b`)];
}
/** A date as a person writes it, the year with it: "30 April 2027", "April 30, 2027", "30 Apr 2027". */
function dateWordsRe(date) {
  const y = date.slice(0, 4); const d = Number(date.slice(8, 10)); const mon = MONTHS[Number(date.slice(5, 7)) - 1].slice(0, 3);
  return new RegExp(`\\b${d}(?:st|nd|rd|th)?\\s+${mon}[a-z]*\\.?,?\\s+${y}\\b|\\b${mon}[a-z]*\\.?\\s+${d}(?:st|nd|rd|th)?,?\\s+${y}\\b`, 'i');
}
/** Today in a zone, as the app started in that zone reads it. */
function todayIn(zone) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
const ZONES = ['America/Chicago', 'Pacific/Kiritimati', 'Pacific/Pago_Pago'];
const ZONE = ZONES.find((z) => wdIndex(todayIn(z)) <= 5) || ZONES[0];

// ── The syllabus, the reply, the files ───────────────────────────────────────
const SUBJECT = 'CAS Exam 7 (2027)';
const SECTIONS = ['Estimation of Policy Liabilities', 'Insurance Company Valuation', 'Enterprise Risk Management'];
const RF = 'Exam 7/Rising Fellow';
const PAPERS = [
  { name: 'Mack (1994)', title: 'Measuring the Variability of Chain Ladder Reserve Estimates', authors: 'Mack', year: 1994, section: 0, guide: `${RF}/Study Guides/Mack 1994 Study Guide.pdf`, pages: 30 },
  { name: 'Venter (1998)', title: 'Testing the Assumptions of Age-to-Age Factors', authors: 'Venter', year: 1998, section: 0, guide: `${RF}/Study Guides/Venter Study Guide.pdf`, pages: 7 },
  { name: 'Clark (2003)', title: 'LDF Curve-Fitting and Stochastic Reserving: A Maximum Likelihood Approach', authors: 'Clark', year: 2003, section: 0, guide: `${RF}/Study Guides/Clark Summary.pdf`, pages: 9 },
  { name: 'Goldfarb (2010)', title: 'P&C Insurance Company Valuation', authors: 'Goldfarb', year: 2010, section: 1, guide: `${RF}/Study Guides/Goldfarb Study Guide.pdf`, pages: 6 },
  { name: 'Brehm et al. (2007)', title: 'Enterprise Risk Analysis for Property and Liability Insurance Companies', authors: 'Brehm', year: 2007, section: 2, guide: `${RF}/Study Guides/Brehm Study Guide.pdf`, pages: 10 },
];
const RECIPE = { file: `${RF}/Recipes/Mack 1994 Recipe.pdf`, pages: 3 };
const EXAMS = [`${RF}/Practice Exams/Practice Exam 1.pdf`, `${RF}/Practice Exams/Practice Exam 2.pdf`, `${RF}/Practice Exams/Practice Exam 3.pdf`];
const CARDS = `${RF}/Exam 7 Flashcards.pdf`;
const MARKER = 'Spring 2027 sitting';
const SYLLABUS_FILE = 'Exam 7 Syllabus 2027.md';
function syllabusText() {
  const lines = ['# Exam 7 Syllabus', '', `Content outline for the ${MARKER}. Candidates are responsible for the readings below.`, ''];
  SECTIONS.forEach((s, i) => {
    lines.push(`## Section ${'ABC'[i]}: ${s}`, '');
    for (const p of PAPERS.filter((x) => x.section === i)) lines.push(`- ${p.authors}, "${p.title}," ${p.year}. Available from the CAS online library.`);
    lines.push('');
  });
  return lines.join('\n');
}
const asReply = (p) => ({ name: p.name, title: p.title, authors: p.authors, author: p.authors, year: p.year });
const GOOD_REPLY = JSON.stringify({
  name: SUBJECT, subject: SUBJECT, exam: SUBJECT,
  sections: SECTIONS.map((s, i) => ({ title: s, name: s, papers: PAPERS.filter((p) => p.section === i).map(asReply) })),
  papers: PAPERS.map((p) => ({ ...asReply(p), section: SECTIONS[p.section] })),
});

/** A real PDF: one line of text per page. */
function makePdf(pages) {
  const objs = [];
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = `<< /Type /Pages /Kids [${pages.map((_, i) => `${4 + 2 * i} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  pages.forEach((t, i) => {
    const s = `BT /F1 16 Tf 72 720 Td (${t.replace(/[\\()]/g, (ch) => `\\${ch}`)}) Tj ET`;
    objs[4 + 2 * i] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + 2 * i} 0 R >>`;
    objs[5 + 2 * i] = `<< /Length ${Buffer.byteLength(s)} >>\nstream\n${s}\nendstream`;
  });
  let out = '%PDF-1.4\n';
  const offs = [];
  for (let k = 1; k < objs.length; k++) { offs[k] = Buffer.byteLength(out); out += `${k} 0 obj\n${objs[k]}\nendobj\n`; }
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n${offs.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return out;
}
const pagesOfText = (title, n) => Array.from({ length: n }, (_, i) => `${title}, page ${i + 1} of ${n}`);
async function makeFixtures() {
  const dir = path.join(OUT, 'fixtures');
  await fs.rm(dir, { recursive: true, force: true });
  const put = async (rel, body) => { const f = path.join(dir, rel); await fs.mkdir(path.dirname(f), { recursive: true }); await fs.writeFile(f, body); };
  await put(`Exam 7/${SYLLABUS_FILE}`, syllabusText());
  for (const p of PAPERS) await put(p.guide, makePdf(pagesOfText(noExt(base(p.guide)), p.pages)));
  await put(RECIPE.file, makePdf(pagesOfText(noExt(base(RECIPE.file)), RECIPE.pages)));
  for (const f of EXAMS) await put(f, makePdf(pagesOfText(noExt(base(f)), 2)));
  await put(CARDS, makePdf(['What does Mack 1994 estimate?', 'The standard error of the chain ladder reserve.']));
  return dir;
}

// ── A fresh profile and a workspace ─────────────────────────────────────────
async function newRoot(name, from, workspace = path.join(OUT, 'runs', name, 'workspace')) {
  const dir = path.join(OUT, 'runs', name);
  await fs.rm(dir, { recursive: true, force: true });
  await fs.rm(workspace, { recursive: true, force: true });
  await fs.mkdir(path.join(dir, 'app', 'data'), { recursive: true });
  await fs.cp(from, workspace, { recursive: true });
  await fs.mkdir(path.join(workspace, '.parallx'), { recursive: true });
  await fs.writeFile(path.join(workspace, '.parallx', 'ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
  return { dir, workspace };
}

// ── The two files, read as the app left them ────────────────────────────────
const coreFile = (ws) => path.join(ws, '.parallx', 'data.db');
function coreAll(ws, sql, params = []) {
  const file = coreFile(ws);
  if (!existsSync(file)) return [];
  const d = new DatabaseSync(file, { readOnly: true });
  try { return d.prepare(sql).all(...params); } catch { return []; } finally { d.close(); }
}
/** The canvas as it is: every page with whether it is in the Trash, and how many databases. */
function canvasState(ws) {
  return { pages: Object.fromEntries(coreAll(ws, 'SELECT id, is_archived FROM pages').map((r) => [r.id, Number(r.is_archived) || 0])), databases: coreAll(ws, 'SELECT COUNT(*) AS n FROM databases')[0]?.n ?? -1 };
}
function canvasDiff(before, after) {
  const made = Object.keys(after.pages).filter((id) => !(id in before.pages));
  const lost = Object.keys(before.pages).filter((id) => !(id in after.pages));
  const trashed = Object.keys(before.pages).filter((id) => id in after.pages && after.pages[id] && !before.pages[id]);
  return { ok: made.length === 0 && lost.length === 0 && trashed.length === 0 && before.databases === after.databases && before.databases >= 0, pagesMade: made.length, pagesDeleted: lost.length, pagesTrashed: trashed.length, databasesBefore: before.databases, databasesAfter: after.databases };
}
const studyFile = (ws) => path.join(ws, '.parallx', 'extensions', 'study', 'data.db');
function studyAll(ws, sql, params = []) {
  const file = studyFile(ws);
  if (!existsSync(file)) return null;
  const d = new DatabaseSync(file, { readOnly: true });
  try { return d.prepare(sql).all(...params); } catch { return null; } finally { d.close(); }
}
const recPapers = (ws) => studyAll(ws, 'SELECT id, name, subject_id FROM st_papers WHERE removed = 0 ORDER BY ord, id') || [];
const recPlans = (ws) => studyAll(ws, 'SELECT * FROM st_plans ORDER BY id') || [];
const recPhases = (ws, planId) => studyAll(ws, 'SELECT * FROM st_plan_phases WHERE plan_id = ? ORDER BY ord, id', [planId]) || [];
const recDays = (ws, planId) => studyAll(ws, 'SELECT date, hours, off, paper_id, pinned FROM st_plan_days WHERE plan_id = ? ORDER BY date', [planId]) || [];
const recBreaks = (ws, planId) => studyAll(ws, 'SELECT id, name, start_date, end_date, source FROM st_plan_breaks WHERE plan_id = ? ORDER BY start_date, id', [planId]) || [];
const recUndo = (ws, planId) => studyAll(ws, 'SELECT plan_id, label, at FROM st_plan_undo WHERE plan_id = ?', [planId]) || [];
/** Every task of a plan, by id: what a replan may and may not touch. */
const recTasks = (ws, planId) => (studyAll(ws, 'SELECT id, date, paper_id, kind, title, target_from, target_to, minutes_planned, done_at, ord, placed_by, pinned, carried_from FROM st_tasks WHERE plan_id = ? ORDER BY id', [planId]) || []).map((r) => ({ ...r, id: Number(r.id), paper_id: Number(r.paper_id), done_at: Number(r.done_at), pinned: Number(r.pinned), ord: Number(r.ord), minutes_planned: Number(r.minutes_planned) }));
const recTitled = (ws, planId, title) => recTasks(ws, planId).filter((t) => t.title === title);
const placedOf = (rows) => rows.map((t) => ({ id: t.id, date: t.date, ord: t.ord, placed_by: t.placed_by, pinned: t.pinned, carried_from: t.carried_from }));
/** The hours a day comes to, from the record: the week rule, none in a break, none outside the plan, a day he set over all of it. */
function hoursOn(ws, plan, date) {
  const rule = (() => { try { return JSON.parse(plan.study_days_json || '{}') || {}; } catch { return {}; } })();
  const inPlan = plan.start_date <= date && date < plan.exam_date;
  const inBreak = recBreaks(ws, plan.id).some((b) => b.start_date <= date && date <= b.end_date);
  let h = inPlan && !inBreak ? Number(rule[weekdayOf(date)]) || 0 : 0;
  const own = recDays(ws, plan.id).find((d) => d.date === date);
  if (own) h = Number(own.off) ? 0 : own.hours === null || own.hours === undefined ? h : Number(own.hours) || 0;
  return h;
}
/** A week from the record: the hours LEFT in it (today and the days after; a week ahead has all seven), its work not ticked on those days (hours) and the hours to spare (below none: over). */
function weekFigures(ws, plan, monday, today = '') {
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i)).filter((d) => !today || d >= today);
  const hours = days.reduce((a, d) => a + hoursOn(ws, plan, d), 0);
  const work = recTasks(ws, plan.id).filter((t) => days.includes(t.date) && !t.done_at).reduce((a, t) => a + t.minutes_planned, 0) / 60;
  return { hours, work, spare: Math.round((hours - work) * 100) / 100 };
}
/** The whole plan from the record, today to the day before the exam: its hours, its work not ticked on those days, and the hours to spare; `spareWithMissed` counts the work left undone before today too. */
function planFigures(ws, plan, today) {
  let hours = 0;
  for (let d = today; d < plan.exam_date; d = addDays(d, 1)) hours += hoursOn(ws, plan, d);
  const open = recTasks(ws, plan.id).filter((t) => !t.done_at);
  const ahead = open.filter((t) => t.date >= today).reduce((a, t) => a + t.minutes_planned, 0) / 60;
  const behind = open.filter((t) => t.date < today).reduce((a, t) => a + t.minutes_planned, 0) / 60;
  const r = (x) => Math.round(x * 100) / 100;
  return { hours, work: ahead, spare: r(hours - ahead), spareWithMissed: r(hours - ahead - behind) };
}
/** Every figure of spare or over hours a text says, in its order. */
function sparesSaid(text) {
  const out = [];
  let rest = String(text || '');
  for (let k = 0; k < 40; k++) {
    const s = spareSaid(rest);
    if (!s) break;
    out.push(s);
    const at = rest.indexOf(s.said);
    rest = rest.slice(at + Math.max(1, s.said.length));
  }
  return out;
}
/** "5 h to spare", "2 h over", "over by 2 h", "30 min to spare" in a text: the hours, below none when over; null when it says neither. */
function spareSaid(text) {
  const U = '(h|hrs?|hours?|min|minutes?)';
  const hrs = (n, u) => (/^min/i.test(u) ? Number(n) / 60 : Number(n));
  let m = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${U}\\s*(?:to\\s+)?spare\\b`, 'i').exec(text);
  if (m) return { hours: hrs(m[1], m[2]), said: m[0] };
  m = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${U}\\s*over\\b`, 'i').exec(text);
  if (m) return { hours: -hrs(m[1], m[2]), said: m[0] };
  m = new RegExp(`\\bover(?:\\s+by)?\\s+(\\d+(?:\\.\\d+)?)\\s*${U}`, 'i').exec(text);
  if (m) return { hours: -hrs(m[1], m[2]), said: m[0] };
  return null;
}
const near = (a, b) => Math.abs(a - b) < 0.011;
const hoursSaidRe = (h) => new RegExp(`(^|[^\\d.])${h}\\s*(h|hrs?|hours?)\\b`, 'i');
const OFF_WORDS = /\boff\b|\brest\b|\bfree\b|\bbreak\b/i;

// ── The page: the controls a person reads, the forms ────────────────────────
// <model>
// The scripted model: provider "probe", model "probe-model". The syllabus
// request (any message holding the marker line) gets the papers; every other
// request "Understood.".
function installProbeModel({ good, marker }) {
  const svc = window.__parallx_workbench__?._services?.get?.({ id: 'ILanguageModelsService' });
  if (!svc?.registerProvider) return 'no models service';
  const M = (window.__probeModel = window.__probeModel || { calls: [] });
  const info = { id: 'probe-model', displayName: 'Probe Model', family: 'probe', parameterSize: '1B', quantization: 'none', contextLength: 32768, capabilities: ['completion'] };
  svc.registerProvider({
    id: 'probe', displayName: 'Probe', local: true,
    async listModels() { return [info]; }, async checkAvailability() { return { available: true }; }, async getModelInfo() { return info; },
    async *sendChatRequest(modelId, messages, options, signal) {
      const t = (m) => (typeof m?.content === 'string' ? m.content : JSON.stringify(m?.content ?? ''));
      const all = messages.map(t).join('\n');
      const kind = all.includes(marker) ? 'syllabus' : 'other';
      M.calls.push({ kind, chars: all.length });
      const out = kind === 'syllabus' ? good : 'Understood.';
      for (let i = 0; i < out.length; i += 200) { if (signal?.aborted) return; yield { content: out.slice(i, i + 200), done: false }; }
      yield { content: '', done: true };
    },
  });
  svc.setActiveModel?.('probe-model');
  return 'ok';
}
// </model>

function installPageHelpers() {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const shown = (n) => !!n && n.getClientRects().length > 0 && n.getBoundingClientRect().width > 0 && getComputedStyle(n).visibility !== 'hidden';
  const CLICKABLE = 'button, [role="button"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="option"], [role="radio"], [role="tab"], [role="treeitem"], [role="checkbox"], [role="switch"], a[href], summary, input[type="checkbox"], input[type="radio"]';
  const FIELDS = 'input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"]), textarea, select, [role="combobox"], [role="spinbutton"], [role="radiogroup"], [role="listbox"], [role="group"], button[aria-haspopup]';
  const dialog = () => { const all = Array.from(document.querySelectorAll('[role="dialog"], .parallx-modal-box, .st-sheet')).filter(shown); return all.length ? all[all.length - 1] : null; };
  const editor = () => document.querySelector('[data-part-id="workbench.parts.editor"]');
  // The form: the open dialog; with `loose` set, the editor when there is no dialog (a form drawn on the page).
  const form = () => dialog() || (window.__apLoose ? editor() : null);
  const scopeEl = (scope) => {
    if (scope === 'sidebar') return document.querySelector('[data-part-id="workbench.parts.sidebar"]');
    if (scope === 'editor') return editor();
    if (scope === 'form') return form();
    if (scope === 'dialog') return dialog();
    if (scope === 'body') return document.body;
    return Array.from(document.querySelectorAll(scope)).find(shown) || null;
  };
  const namesOf = (n) => {
    const words = norm(n.textContent);
    return (words ? [n.getAttribute('aria-label'), words] : [n.getAttribute('aria-label'), n.getAttribute('title'), n.getAttribute('data-parallx-title')]).map(norm).filter(Boolean);
  };
  const labelsOf = (n) => {
    const out = [n.getAttribute('aria-label')];
    const by = n.getAttribute('aria-labelledby');
    if (by) out.push(by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' '));
    if (n.id) { const l = document.querySelector(`label[for="${CSS.escape(n.id)}"]`); if (l) out.push(l.textContent); }
    const wrap = n.closest('label'); if (wrap) out.push(wrap.textContent);
    out.push(n.getAttribute('placeholder'), n.getAttribute('title'));
    if (n.tagName === 'BUTTON' && !n.getAttribute('aria-haspopup')) out.push(n.textContent);
    return out.map(norm).filter(Boolean);
  };
  const point = (n) => {
    for (let a = n.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
      const cs = getComputedStyle(a);
      const sy = /(auto|scroll)/.test(cs.overflowY) && a.scrollHeight > a.clientHeight;
      if (!sy) continue;
      const r = n.getBoundingClientRect(); const b = a.getBoundingClientRect();
      const cy = r.y + r.height / 2;
      if (cy < b.top || cy > b.bottom) a.scrollTop += cy - (b.top + b.height / 2);
    }
    let r = n.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) { n.scrollIntoView({ block: 'center' }); r = n.getBoundingClientRect(); }
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  const fieldValue = (n) => {
    if (n.tagName === 'SELECT') return norm(n.selectedOptions[0]?.textContent);
    if (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA') return n.value;
    return norm(n.textContent);
  };
  const seen = (root) => {
    const out = [];
    const walk = (n) => {
      if (n.nodeType === 3) { out.push(n.nodeValue); return; }
      if (n.nodeType !== 1 || !shown(n)) return;
      const block = !/^inline/.test(getComputedStyle(n).display) || n.tagName === 'BR';
      if (block) out.push('\n');
      if (n.tagName === 'SELECT') out.push(` ${norm(n.selectedOptions[0]?.textContent)} `);
      else if (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA') out.push(` ${n.value} `);
      else for (const c of n.childNodes) walk(c);
      if (block) out.push('\n');
    };
    if (root) walk(root);
    return out.join('').split('\n').map(norm).filter(Boolean).join('\n');
  };
  const markField = (n) => { document.querySelectorAll('[data-probe-field]').forEach((x) => x.removeAttribute('data-probe-field')); n.setAttribute('data-probe-field', '1'); };
  const describe = (n, label) => ({ ...point(n), label, tag: n.tagName, role: n.getAttribute('role') || '', type: n.getAttribute('type') || '', value: fieldValue(n), kit: n.matches('button.px-pickfield'), spoken: norm(n.getAttribute('aria-label')), options: n.tagName === 'SELECT' ? Array.from(n.options).map((o) => norm(o.textContent)) : null });
  window.__ap = {
    seen: (scope) => seen(scopeEl(scope)),
    find(scope, source, flags, sel) {
      const s = scopeEl(scope);
      if (!s) return [];
      const re = new RegExp(source, flags);
      const out = [];
      for (const n of s.querySelectorAll(sel || CLICKABLE)) {
        if (!shown(n)) continue;
        const name = namesOf(n).find((x) => re.test(x));
        if (name === undefined) continue;
        out.push({ ...point(n), name, disabled: !!n.disabled || n.getAttribute('aria-disabled') === 'true', tag: n.tagName });
      }
      return out;
    },
    /** A control of the form whose label or name matches (and not `notSource`): field, menu button or button. */
    control(source, flags, notSource) {
      const f = form();
      if (!f) return null;
      const re = new RegExp(source, flags);
      const not = notSource ? new RegExp(notSource, flags) : null;
      const pick = (sel, names) => {
        for (const n of f.querySelectorAll(sel)) {
          if (!shown(n)) continue;
          const all = names(n);
          const label = all.find((x) => re.test(x));
          if (label === undefined || (not && all.some((x) => not.test(x)))) continue;
          markField(n);
          return describe(n, label);
        }
        return null;
      };
      return pick(FIELDS, labelsOf) || pick('button, [role="button"]', (n) => [...namesOf(n), ...labelsOf(n)]);
    },
    /** A field of the form by its label (and not `notSource`). */
    field(source, flags, notSource) {
      const f = form();
      if (!f) return null;
      const re = new RegExp(source, flags);
      const not = notSource ? new RegExp(notSource, flags) : null;
      for (const n of f.querySelectorAll(FIELDS)) {
        if (!shown(n)) continue;
        const all = labelsOf(n);
        const label = all.find((x) => re.test(x));
        if (label === undefined || (not && all.some((x) => not.test(x)))) continue;
        markField(n);
        return describe(n, label);
      }
      return null;
    },
    formOpen: () => !!dialog(),
    formText: () => { const f = dialog(); return f ? String(f.innerText || '') : ''; },
    /** Is something refused in words: an alert, a field marked wrong, in the form or the page. */
    refusal() {
      const al = Array.from(document.querySelectorAll('[role="alert"], [aria-invalid="true"], [role="status"]')).filter(shown);
      return { alerts: al.filter((n) => n.getAttribute('role') === 'alert').map((n) => norm(n.textContent).slice(0, 160)).filter(Boolean), invalid: al.filter((n) => n.getAttribute('aria-invalid') === 'true').length, text: norm((form() || document.body).innerText || '').slice(0, 1500) };
    },
    /** Is the focus inside the open dialog? */
    focusInDialog: () => { const d = dialog(); const a = document.activeElement; return !!d && !!a && d.contains(a); },
    tabs: () => Array.from(document.querySelectorAll('.ui-tab')).map((t) => ({ active: t.classList.contains('ui-tab--active'), label: norm(t.querySelector('.ui-tab-label')?.textContent) })),
    /** The field of a month opened by a date field: the newest dialog on screen holding a grid of days and a field to type in. */
    monthField() {
      const pops = Array.from(document.querySelectorAll('[role="dialog"]')).filter((n) => shown(n) && n.querySelector('[role="grid"]') && n.querySelector('input'));
      const p = pops[pops.length - 1];
      const i = p ? Array.from(p.querySelectorAll('input')).find(shown) : null;
      if (!i) return null;
      const r = i.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, label: norm(i.getAttribute('aria-label')) };
    },
    /** What the field found last says now (its spoken name, its value). */
    markedField() { const n = document.querySelector('[data-probe-field]'); return n ? { spoken: norm(n.getAttribute('aria-label')), value: fieldValue(n), kit: n.matches('button.px-pickfield'), connected: n.isConnected } : null; },
    /** The date fields of the form (the kit's, a date input, or one labelled for a day or a date), each marked by its place. */
    dateCtls() {
      const f = form();
      if (!f) return [];
      const all = Array.from(f.querySelectorAll('button.px-pickfield, input')).filter((n) => shown(n) && (n.matches('button.px-pickfield') || n.type === 'date' || (n.type === 'text' && labelsOf(n).some((l) => /\b(date|day|from|until|start|end|first|last)\b/i.test(l)))));
      return all.map((n, i) => { n.setAttribute('data-probe-date', String(i)); return { i, label: labelsOf(n)[0] || '', kit: n.matches('button.px-pickfield') }; });
    },
    /** How many dialogs are on screen. */
    dialogs: () => Array.from(document.querySelectorAll('[role="dialog"], .parallx-modal-box')).filter(shown).length,
    /** The papers of the form in their order on screen: each row's place, and a handle on it named for dragging when there is one. */
    paperRows(names) {
      const f = form();
      if (!f) return [];
      const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
      const out = [];
      for (const name of names) {
        const want = fold(name);
        const w = document.createTreeWalker(f, NodeFilter.SHOW_TEXT);
        let el = null;
        while (w.nextNode()) { const p = w.currentNode.parentElement; if (p && shown(p) && fold(w.currentNode.nodeValue).startsWith(want)) { el = p; break; } }
        if (!el) { out.push(null); continue; }
        const row = el.closest('[role="listitem"], [role="option"], [role="row"], li, [draggable="true"]') || el;
        row.setAttribute('data-probe-row', fold(name));
        const r = row.getBoundingClientRect();
        const h = Array.from(row.querySelectorAll('button, [role="button"], [tabindex]')).find((n) => shown(n) && /drag|reorder|grip|handle|\bmove\b/i.test(`${n.getAttribute('aria-label') || ''} ${n.getAttribute('title') || ''}`));
        const hr = h ? h.getBoundingClientRect() : null;
        out.push({ name, y: r.y + r.height / 2, x: r.x + Math.min(40, r.width / 2), top: r.y, h: r.height, handle: hr ? { x: hr.x + hr.width / 2, y: hr.y + hr.height / 2 } : null });
      }
      return out;
    },
    /** Is the focus inside the row of a paper. */
    focusInRow(name) { const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''); const row = document.querySelector(`[data-probe-row="${fold(name)}"]`); const a = document.activeElement; return !!row && !!a && row.contains(a); },
    /** A plan shown before it is made: the weeks "Week 1" to "Week M" named on screen, and a figure of spare or over hours. */
    previewShown(M) {
      const all = Array.from(document.querySelectorAll('body *')).filter(shown);
      const named = (n) => all.some((el) => new RegExp(`^week\\s+${n}\\b`, 'i').test(norm(el.getAttribute('aria-label'))) || new RegExp(`^week\\s+${n}\\b`, 'i').test(norm((el.textContent || '').slice(0, 24))));
      const text = norm(document.body.innerText || '');
      return { first: named(1), last: named(M), spare: /\d+(?:\.\d+)?\s*(?:h|hrs?|hours?|min|minutes?)\s*(?:of them\s+)?(?:to\s+)?spare\b|the work fills them|\d+(?:\.\d+)?\s*(?:h|hrs?|hours?|min|minutes?)\s*over\b|\bover(?:\s+by)?\s+\d/i.test(text) };
    },
  };
  return true;
}

// ── Plan and Home, read as a person and a screen reader would ────────────────
function installPlanHelpers() {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const shown = (n) => !!n && n.getClientRects().length > 0 && n.getBoundingClientRect().width > 0 && getComputedStyle(n).visibility !== 'hidden';
  const TICK = '[role="checkbox"], input[type="checkbox"], [role="switch"], [role="menuitemcheckbox"], [aria-pressed]';
  const CLICK = 'button, [role="button"], a[href], [role="link"], [role="tab"]';
  const DAY = 'button, [role="button"], [role="tab"], [role="option"], [role="radio"], [role="gridcell"][tabindex], a[href], [role="link"]';
  const CONTROLS = 'button, [role="button"], a[href], [role="link"], [role="checkbox"], input, select, textarea, [role="switch"], [role="tab"], [role="menuitem"], [role="spinbutton"], [aria-pressed], [tabindex]:not([tabindex="-1"])';
  const HEAD = 'h1, h2, h3, h4, h5, h6, [role="heading"]';
  const WEEKDAY_NAME = /^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+\d/i;
  const accName = (n) => {
    const by = n.getAttribute('aria-labelledby');
    if (by) { const t = norm(by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ')); if (t) return t; }
    const al = norm(n.getAttribute('aria-label')); if (al) return al;
    if (n.tagName === 'INPUT' || n.tagName === 'SELECT' || n.tagName === 'TEXTAREA') {
      if (n.id) { const l = document.querySelector(`label[for="${CSS.escape(n.id)}"]`); if (l && norm(l.textContent)) return norm(l.textContent); }
      const w = n.closest('label'); if (w && norm(w.textContent)) return norm(w.textContent);
    } else if (norm(n.textContent)) return norm(n.textContent);
    return norm(n.getAttribute('title')) || norm(n.getAttribute('placeholder'));
  };
  const scope = () => document.querySelector('[data-part-id="workbench.parts.editor"]') || document.body;
  const seenOf = (n) => shown(n) || (n.tagName === 'INPUT' && !!n.closest('label') && shown(n.closest('label')));
  // A day of a strip is pressed or not: it is no tick.
  const isDayNode = (n) => n.matches(DAY) && WEEKDAY_NAME.test(accName(n));
  const checked = (n) => n.getAttribute('aria-checked') === 'true' || n.getAttribute('aria-pressed') === 'true' || (n.tagName === 'INPUT' && n.checked === true);
  const centre = (n) => {
    let t = n;
    const r0 = n.getBoundingClientRect();
    if ((r0.width < 4 || r0.height < 4 || !shown(n)) && n.closest('label')) t = n.closest('label');
    let r = t.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight || r.top < 60) { t.scrollIntoView({ block: 'center' }); r = t.getBoundingClientRect(); }
    // A person presses what they can see: where something else lies over the control's middle (it has
    // scrolled under the editor's bar), it is scrolled to the middle of the page first, and that is said.
    let under = '';
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    if (top && top !== t && !t.contains(top) && !top.contains(t)) {
      under = `${top.tagName.toLowerCase()}.${String(top.className || '').split(' ')[0]}`;
      t.scrollIntoView({ block: 'center' }); r = t.getBoundingClientRect();
    }
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, ...(under ? { wasUnder: under } : {}) };
  };
  const has = (name, keys) => { const f = fold(name); return Array.isArray(keys) && keys.length > 0 && keys.every((k) => f.includes(k)); };
  const tickNodes = () => Array.from(scope().querySelectorAll(TICK)).filter((n) => seenOf(n) && !isDayNode(n));
  const tickOf = (keys) => tickNodes().map((n) => ({ n, name: accName(n) })).filter((h) => has(h.name, keys)).sort((a, b) => a.name.length - b.name.length)[0] || null;
  const docIndex = (n) => { let i = 0; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT); while (w.nextNode()) { i++; if (w.currentNode === n) return i; } return -1; };
  const seen = (root) => {
    const out = [];
    const walk = (n) => {
      if (n.nodeType === 3) { out.push(n.nodeValue); return; }
      if (n.nodeType !== 1 || !shown(n)) return;
      const block = !/^inline/.test(getComputedStyle(n).display);
      if (block) out.push('\n');
      if (n.tagName === 'SELECT') out.push(` ${norm(n.selectedOptions[0]?.textContent)} `);
      else if (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA') out.push(` ${n.value} `); else for (const c of n.childNodes) walk(c);
      if (block) out.push('\n');
    };
    if (root) walk(root);
    return out.join('').split('\n').map(norm).filter(Boolean).join('\n');
  };
  /** The line a tick is on: the largest block around it holding no other tick and no heading. */
  const lineOf = (n) => {
    const all = tickNodes();
    let line = n;
    while (line.parentElement && line.parentElement !== scope() && all.filter((t) => line.parentElement.contains(t)).length <= 1 && !Array.from(line.parentElement.querySelectorAll(HEAD)).some(shown)) line = line.parentElement;
    return line;
  };
  const ctlOf = (c, j, tick) => ({ j, name: accName(c), tag: c.tagName, role: c.getAttribute('role') || '', type: c.getAttribute('type') || '', popup: !!c.getAttribute('aria-haspopup'), isTick: c === tick, value: c.tagName === 'INPUT' || c.tagName === 'TEXTAREA' ? c.value : '', disabled: !!c.disabled || c.getAttribute('aria-disabled') === 'true', ...centre(c) });
  const markLine = (keys) => {
    document.querySelectorAll('[data-hm-line]').forEach((x) => x.removeAttribute('data-hm-line'));
    document.querySelectorAll('[data-hm-ctl]').forEach((x) => x.removeAttribute('data-hm-ctl'));
    const h = tickOf(keys);
    if (!h) return null;
    const line = lineOf(h.n);
    line.setAttribute('data-hm-line', '1');
    const ctls = Array.from(line.querySelectorAll(CONTROLS)).filter(seenOf);
    ctls.forEach((c, j) => c.setAttribute('data-hm-ctl', String(j)));
    return { h, line, ctls };
  };
  const dayReOf = (d) => new RegExp(`\\b(?:${d.wd}|${d.long})\\b[^\\d]{0,12}\\b${d.d}\\b`, 'i');
  const isOn = (x) => !!x && (x.getAttribute('aria-selected') === 'true' || x.getAttribute('aria-pressed') === 'true' || x.getAttribute('aria-checked') === 'true' || (x.hasAttribute('aria-current') && x.getAttribute('aria-current') !== 'false'));
  // A day shown: as isOn, but aria-current="date" says today, not the day shown (Y1 asks for it on today).
  const isShownDay = (x) => isOn(x) && !(x.getAttribute('aria-current') === 'date' && x.getAttribute('aria-selected') !== 'true' && x.getAttribute('aria-pressed') !== 'true' && x.getAttribute('aria-checked') !== 'true');

  // The weeks of Plan: for each n, the smallest element whose aria-label or words begin "Week n".
  const weekMarks = (M) => {
    const all = Array.from(scope().querySelectorAll('*')).filter(shown).map((el) => ({ el, al: norm(el.getAttribute('aria-label')), tx: norm((el.textContent || '').trimStart().slice(0, 24)), len: (el.textContent || '').length }));
    const out = [];
    for (let n = 1; n <= M; n++) {
      const re = new RegExp(`^week\\s+${n}\\b`, 'i');
      const hits = all.filter((h) => re.test(h.al) || re.test(h.tx));
      if (!hits.length) { out.push(null); continue; }
      const small = hits.slice().sort((a, b) => a.len - b.len)[0].el;
      const exp = hits.filter((h) => h.el.hasAttribute('aria-expanded')).sort((a, b) => a.len - b.len)[0]?.el || small.querySelector('[aria-expanded]') || null;
      const ctl = exp || hits.filter((h) => h.el.matches(CLICK + ', [role="treeitem"], summary, [role="row"][tabindex], [tabindex="0"]')).sort((a, b) => a.len - b.len)[0]?.el || small;
      out.push({ small, exp, ctl });
    }
    return out;
  };
  /** A week's own block: the block around its mark holding no other week, what follows up to the next week, and what it controls. */
  const weekParts = (n, M) => {
    const marks = weekMarks(M);
    const m = marks[n - 1];
    if (!m) return [];
    const others = marks.filter((x, i) => x && i !== n - 1).map((x) => x.small);
    let el = m.small;
    while (el.parentElement && el.parentElement !== scope() && !others.some((o) => el.parentElement.contains(o))) el = el.parentElement;
    const parts = [el];
    for (let s = el.nextElementSibling; s && !others.some((o) => s === o || s.contains(o)); s = s.nextElementSibling) parts.push(s);
    const ctrl = (m.exp || m.ctl).getAttribute('aria-controls');
    if (ctrl) for (const id of ctrl.split(/\s+/)) { const c = document.getElementById(id); if (c && !parts.some((p) => p.contains(c))) parts.push(c); }
    return parts;
  };
  const dayNodes = (n, M) => {
    const inside = (roots) => roots.flatMap((r) => [...(r.matches(DAY) ? [r] : []), ...r.querySelectorAll(DAY)]).filter(shown);
    return n ? inside(weekParts(n, M)) : inside([scope()]);
  };

  window.__hm = {
    /** The tick control of each task: its name, state and place on the page. */
    ticks(keysList) {
      return keysList.map((keys) => { const h = tickOf(keys); return h ? { name: h.name, checked: checked(h.n), order: docIndex(h.n), ...centre(h.n) } : null; });
    },
    /** A task's line: its words, its controls, and where to press to drag it. */
    line(keys) {
      const m = markLine(keys);
      if (!m) return null;
      const t = centre(m.h.n);
      const r = m.line.getBoundingClientRect();
      return { text: seen(m.line).replace(/\n/g, ' · ').slice(0, 300), tick: t, words: { x: Math.min(r.right - 8, t.x + 60), y: t.y }, controls: m.ctls.map((c, j) => ctlOf(c, j, m.h.n)) };
    },
    activeInLine(keys) {
      const m = markLine(keys);
      const a = document.activeElement;
      if (!a || a === document.body) return { inLine: false, name: '', tag: '' };
      const c = m && m.line.contains(a) ? (a.closest('[data-hm-ctl]') || a) : null;
      return { inLine: !!c, j: c ? Number(c.getAttribute('data-hm-ctl')) : -1, name: accName(a).slice(0, 80), tag: a.tagName, popup: !!a.getAttribute('aria-haspopup'), isTick: !!m && a === m.h.n };
    },
    activeField() {
      const a = document.activeElement;
      if (!a || !(a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable || a.getAttribute('role') === 'spinbutton' || a.getAttribute('role') === 'textbox')) return null;
      if (a.tagName === 'INPUT' && /^(checkbox|radio|button|submit)$/i.test(a.type)) return null;
      return { name: accName(a), value: a.value ?? norm(a.textContent), type: a.getAttribute('type') || '', inEditor: scope().contains(a) };
    },
    activeName() { const a = document.activeElement; return a ? accName(a).slice(0, 160) : ''; },
    /** Fields anywhere on screen that belong to no task line, by name (and not `notSource`). */
    fields(source, flags, notSource) {
      const re = new RegExp(source, flags);
      const not = notSource ? new RegExp(notSource, flags) : null;
      const lines = tickNodes().map(lineOf);
      return Array.from(document.body.querySelectorAll('input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]), textarea, [role="spinbutton"], [role="textbox"]')).filter((n) => shown(n) && !lines.some((l) => l.contains(n)) && re.test(accName(n)) && !(not && not.test(accName(n)))).map((n) => ({ name: accName(n), value: n.value ?? '', ...centre(n) }));
    },
    text: () => seen(scope()),
    headings: () => Array.from(scope().querySelectorAll(HEAD)).filter(shown).map((n) => norm(n.textContent)).filter(Boolean),
    /** Buttons, links and tabs of the editor (ticks and days aside) whose name matches. */
    buttons(source, flags) {
      const re = new RegExp(source, flags);
      const ticks = tickNodes();
      return Array.from(scope().querySelectorAll(CLICK)).filter((n) => shown(n) && !ticks.includes(n)).map((n) => ({ n, name: accName(n) })).filter((b) => re.test(b.name)).map((b) => ({ name: b.name, disabled: !!b.n.disabled || b.n.getAttribute('aria-disabled') === 'true', pressed: b.n.getAttribute('aria-pressed') || '', popup: !!b.n.getAttribute('aria-haspopup'), ...centre(b.n) }));
    },
    /** Each week of the plan as Plan names it: null where "Week n" is not there. */
    weeks(M) {
      return weekMarks(M).map((m) => (m ? { name: (norm(m.ctl.getAttribute('aria-label')) || norm(m.ctl.textContent)).slice(0, 120), expanded: m.exp ? m.exp.getAttribute('aria-expanded') || '' : '', control: m.ctl.matches(CONTROLS), ...centre(m.ctl) } : null));
    },
    /** Week n alone, brought on screen and read where it then is (weeks() centres each in turn, so an early week's place is stale by its end). */
    weekAt(n, M) {
      const m = weekMarks(M)[n - 1];
      return m ? { name: (norm(m.ctl.getAttribute('aria-label')) || norm(m.ctl.textContent)).slice(0, 120), expanded: m.exp ? m.exp.getAttribute('aria-expanded') || '' : '', control: m.ctl.matches(CONTROLS), ...centre(m.ctl) } : null;
    },
    /** What a person reads in a week's own block. */
    weekText(n, M) { return weekParts(n, M).map(seen).join('\n'); },
    /** The control of each day of `list` ({ wd, long, d }): inside week n of M's block (the whole editor with n 0, or when the block holds none of them). */
    days(list, n = 0, M = 0) {
      document.querySelectorAll('[data-probe-day]').forEach((x) => x.removeAttribute('data-probe-day'));
      let nodes = dayNodes(n, M).map((x) => ({ n: x, name: accName(x), text: norm(x.textContent) }));
      const res = list.map(dayReOf);
      if (n && !nodes.some((h) => res.some((re) => re.test(h.name) || re.test(h.text)))) nodes = dayNodes(0, 0).map((x) => ({ n: x, name: accName(x), text: norm(x.textContent) }));
      return list.map((d, i) => {
        const re = res[i];
        const hit = nodes.filter((h) => re.test(h.name) || re.test(h.text)).sort((a, b) => a.name.length - b.name.length)[0];
        if (!hit) return null;
        const x = hit.n;
        x.setAttribute('data-probe-day', String(i));
        return { name: hit.name.slice(0, 200), text: seen(x).replace(/\n/g, ' · ').slice(0, 200), marked: isShownDay(x) || isShownDay(x.parentElement), today: /\btoday\b/i.test(`${hit.name} ${hit.text}`) || x.getAttribute('aria-current') === 'date', current: x.getAttribute('aria-current') || '', popup: !!x.getAttribute('aria-haspopup'), ...centre(x) };
      });
    },
    /** The day a task's line is filed under by an element named for a day of `list`, or null. */
    dayGroupOf(keys, list) {
      const h = tickOf(keys);
      if (!h) return null;
      for (let a = h.n.parentElement; a && a !== scope(); a = a.parentElement) {
        const nm = norm(a.getAttribute('aria-label')) || (a.getAttribute('aria-labelledby') ? accName(a) : '');
        if (!nm) continue;
        const i = list.findIndex((d) => dayReOf(d).test(nm));
        if (i >= 0) return list[i].date;
      }
      return null;
    },
    /** Which day of `list` the focus is on (its index), or -1. */
    activeDay(list) {
      const a = document.activeElement;
      if (!a || !a.matches(DAY)) return -1;
      const nm = `${accName(a)} ${norm(a.textContent)}`;
      return list.findIndex((d) => dayReOf(d).test(nm));
    },
    /** Which week (1 to M) the focus is on, or 0. */
    activeWeek(M) {
      const a = document.activeElement;
      if (!a) return 0;
      const i = weekMarks(M).findIndex((m) => m && (m.ctl === a || m.ctl.contains(a) || a.contains(m.small)) && a !== scope() && a !== document.body);
      return i + 1;
    },
    /** Does the control with the focus show it: an outline or a ring. */
    focusRing() {
      const a = document.activeElement;
      if (!a || a === document.body) return false;
      const cs = getComputedStyle(a);
      return (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== 'none');
    },
    /** The rows a list has the focus or the highlight on. */
    highlighted() {
      const a = document.activeElement;
      const out = [];
      if (a) { out.push(a); const ad = a.getAttribute('aria-activedescendant'); if (ad && document.getElementById(ad)) out.push(document.getElementById(ad)); }
      out.push(...document.querySelectorAll('.parallx-quickpick-row--active, [role="option"][aria-selected="true"]'));
      return out.filter(shown).map((n) => accName(n).slice(0, 160));
    },
    /** Where to click so that Tab starts on the open editor: a heading of it. */
    start() {
      const h = Array.from(scope().querySelectorAll(HEAD)).find((n) => shown(n) && !n.closest(CLICK));
      if (!h) return null;
      const r = h.getBoundingClientRect();
      return { x: r.x + Math.min(8, r.width / 2), y: r.y + r.height / 2, text: norm(h.textContent).slice(0, 80) };
    },
    /** Controls on the open editor with no name a screen reader reads. */
    unnamed() {
      return Array.from(scope().querySelectorAll(CONTROLS)).filter((n) => seenOf(n) && !n.closest('[aria-hidden="true"]') && !accName(n)).map((n) => `${n.tagName.toLowerCase()}.${String(n.className || '').split(' ')[0]}`).slice(0, 12);
    },
    /** Words on the open editor shown in capitals: by style, or written so (four letters or more). */
    uppercase() {
      const out = [];
      for (const n of scope().querySelectorAll('*')) {
        if (!shown(n) || n.closest('[aria-hidden="true"]')) continue;
        const own = norm(Array.from(n.childNodes).filter((c) => c.nodeType === 3).map((c) => c.nodeValue).join(' '));
        if (!/\p{L}{3,}/u.test(own)) continue;
        if (getComputedStyle(n).textTransform === 'uppercase' || (/\p{Lu}{4,}/u.test(own) && !/\p{Ll}/u.test(own))) out.push(own.slice(0, 40));
        if (out.length >= 8) break;
      }
      return out;
    },
    /** The block around some words (a break's name): the smallest holding them and a button beginning Remove or Delete. */
    removeNear(words) {
      const f = fold(words);
      const btns = Array.from(scope().querySelectorAll(CLICK)).filter((n) => shown(n) && /^(remove|delete)\b/i.test(accName(n)));
      const named = btns.find((b) => fold(accName(b)).includes(f));
      if (named) return { name: accName(named), ...centre(named) };
      let best = null;
      for (const b of btns) {
        for (let a = b.parentElement, i = 0; a && a !== scope() && i < 5; a = a.parentElement, i++) {
          if (!fold(a.textContent).includes(f)) continue;
          const size = (a.textContent || '').length;
          if (btns.filter((x) => a.contains(x)).length === 1 && (!best || size < best.size)) best = { b, size };
          break;
        }
      }
      return best ? { name: accName(best.b), ...centre(best.b) } : null;
    },
    /** The live regions on screen now (role status, alert or log, or aria-live), each marked with what it says: words that come later into one of these are said to a screen reader. */
    liveMark() {
      document.querySelectorAll('[data-probe-live]').forEach((x) => x.removeAttribute('data-probe-live'));
      const was = {};
      let i = 0;
      for (const n of document.querySelectorAll('[role="status"], [role="alert"], [role="log"], [aria-live]:not([aria-live="off"])')) { n.setAttribute('data-probe-live', String(i)); was[i] = norm(n.textContent); i++; }
      window.__probeLiveWas = was;
      window.__probeNoticesWas = window.__hm.notices();
      return i;
    },
    /** What the regions marked before say now that they did not say then. */
    liveSaid() {
      const was = window.__probeLiveWas || {};
      return Array.from(document.querySelectorAll('[data-probe-live]')).map((n) => ({ k: n.getAttribute('data-probe-live'), t: norm(n.textContent) })).filter((x) => x.t && x.t !== was[x.k]).map((x) => x.t.slice(0, 240));
    },
    /** Words on screen as an alert, a status or a notice (toast), anywhere. */
    notices() {
      return Array.from(document.querySelectorAll('[role="alert"], [role="status"], [aria-live]:not([aria-live="off"]), [class*="toast"], [class*="notification"]')).filter(shown).map((n) => norm(n.textContent)).filter(Boolean).map((t) => t.slice(0, 240));
    },
    /** The notices on screen now that were not before the last liveMark. */
    newNotices() { const was = new Set(window.__probeNoticesWas || []); return window.__hm.notices().filter((t) => !was.has(t)); },
    /** How a task's line says whose it is: what is spoken for it (its tick's name, what describes it, the line's label) and what is seen on it (its words, and the names of icons on it). */
    whose(keys) {
      const m = markLine(keys);
      if (!m) return null;
      const t = m.h.n;
      const desc = (n) => (n.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean).map((id) => norm(document.getElementById(id)?.textContent)).join(' ');
      const spoken = [accName(t), desc(t), norm(m.line.getAttribute('aria-label')), desc(m.line)].filter(Boolean).join(' | ');
      const icons = Array.from(m.line.querySelectorAll('*')).filter((n) => n !== t && shown(n) && !norm(n.textContent) && (n.getAttribute('title') || n.getAttribute('aria-label'))).map((n) => norm(n.getAttribute('title') || n.getAttribute('aria-label')));
      return { spoken: spoken.slice(0, 300), seen: seen(m.line).replace(/\n/g, ' · ').slice(0, 300), icons };
    },
    /** How the day control marked i by the last `days` says whose it is: spoken and seen. */
    dayWhose(i) {
      const x = document.querySelector(`[data-probe-day="${i}"]`);
      if (!x) return null;
      const desc = (x.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean).map((id) => norm(document.getElementById(id)?.textContent)).join(' ');
      const icons = Array.from(x.querySelectorAll('*')).filter((n) => shown(n) && !norm(n.textContent) && (n.getAttribute('title') || n.getAttribute('aria-label'))).map((n) => norm(n.getAttribute('title') || n.getAttribute('aria-label')));
      return { spoken: [accName(x), desc].filter(Boolean).join(' | ').slice(0, 300), seen: seen(x).replace(/\n/g, ' · ').slice(0, 200), icons };
    },
    /** The look of the day controls marked a and b by the last `days`: their styles and those of what is in them; whether a is on screen whole, inside the editor; whether "today" is seen on it. */
    dayLook(a, b) {
      const x = document.querySelector(`[data-probe-day="${a}"]`); const y = document.querySelector(`[data-probe-day="${b}"]`);
      if (!x || !y) return null;
      const st = (n) => { const c = getComputedStyle(n); return [c.borderTopColor, c.borderTopWidth, c.borderBottomColor, c.borderBottomWidth, c.outlineStyle, c.outlineColor, c.boxShadow, c.backgroundColor, c.fontWeight, c.textDecorationLine, c.color].join(','); };
      const sig = (n) => JSON.stringify([st(n), ...Array.from(n.querySelectorAll('*')).filter(shown).map(st)]);
      const r = x.getBoundingClientRect(); const ed = scope().getBoundingClientRect();
      let clip = false;
      for (let p = x.parentElement; p && p !== document.body; p = p.parentElement) { const cs = getComputedStyle(p); if (/(hidden|auto|scroll|clip)/.test(cs.overflowX)) { const pr = p.getBoundingClientRect(); if (r.left < pr.left - 1 || r.right > pr.right + 1) clip = true; } }
      return { differs: sig(x) !== sig(y), whole: r.width > 0 && r.left >= ed.left - 1 && r.right <= ed.right + 1 && !clip, todaySeen: /\btoday\b/i.test(seen(x)), width: Math.round(r.width), editorWidth: Math.round(ed.width) };
    },
    /** The set of views: controls named Home and Plan inside one small group (a tab list, radio group, group, toolbar or navigation); which is marked as the current one. */
    views() {
      const ctl = Array.from(scope().querySelectorAll('button, [role="button"], [role="tab"], [role="radio"], a[href], [role="link"], [role="menuitemradio"]')).filter((n) => shown(n) && /^(home|plan|papers)$/i.test(accName(n)));
      const home = ctl.find((n) => /^home$/i.test(accName(n))); const plan = ctl.find((n) => /^plan$/i.test(accName(n)));
      if (!home || !plan) return { found: false, named: ctl.map(accName) };
      let a = home.parentElement;
      while (a && !a.contains(plan)) a = a.parentElement;
      const set = a ? a.closest('[role="tablist"], [role="radiogroup"], [role="group"], [role="toolbar"], [role="navigation"], nav') : null;
      const n = set ? Array.from(set.querySelectorAll('button, [role="button"], [role="tab"], [role="radio"], a[href]')).filter(shown).length : 0;
      const cur = (x) => (x.hasAttribute('aria-current') && x.getAttribute('aria-current') !== 'false') || x.getAttribute('aria-selected') === 'true' || x.getAttribute('aria-checked') === 'true' || x.getAttribute('aria-pressed') === 'true';
      return { found: true, set: set ? set.getAttribute('role') || set.tagName.toLowerCase() : '', small: !!set && n <= 6, home: { current: cur(home), ...centre(home) }, plan: { current: cur(plan), ...centre(plan) } };
    },
    /** The name of the view the focus is on ("Home", "Plan"), or ''. */
    activeView() { const a = document.activeElement; const n = a ? accName(a) : ''; return /^(home|plan|papers)$/i.test(n) ? n : ''; },
    /** Each phase in the list of weeks: how often its name is written there, whether that once is a heading, and whether it stands over its weeks (`spans`: [first, last] week of each). */
    phasesOverWeeks(M, names, spans) {
      const marks = weekMarks(M);
      if (marks.some((m) => !m)) return { weeks: false };
      let box = marks[0].small.parentElement;
      while (box && !marks.every((m) => box.contains(m.small))) box = box.parentElement;
      if (!box) return { weeks: false };
      const before = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      return { weeks: true, phases: names.map((name, p) => {
        const f = fold(name);
        const hits = [];
        const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
        while (w.nextNode()) { const el = w.currentNode.parentElement; if (el && shown(el) && fold(w.currentNode.nodeValue).includes(f)) hits.push(el); }
        const head = hits.length === 1 ? hits[0].closest(HEAD) : null;
        const el = head || (hits.length === 1 ? hits[0] : null);
        const [a, b] = spans[p];
        const over = !!el && before(el, marks[a - 1].small) && (p === 0 || before(marks[spans[p - 1][1] - 1].small, el));
        return { name, times: hits.length, heading: !!head, overItsWeeks: over, weeks: `${a} to ${b}` };
      }) };
    },
    /** Is a button matching `source` near some words: in a block around them that holds a few controls and little else. */
    nearButton(words, source, flags) {
      const re = new RegExp(source, flags);
      const f = fold(words);
      const els = Array.from(scope().querySelectorAll('*')).filter((n) => shown(n) && fold(n.textContent).includes(f)).sort((a, b) => (a.textContent || '').length - (b.textContent || '').length);
      const el = els[0];
      if (!el) return { words: false };
      for (let a = el, i = 0; a && a !== scope() && i < 6; a = a.parentElement, i++) {
        const btns = Array.from(a.querySelectorAll(CLICK)).filter(shown);
        if ((a.textContent || '').length > 700 || btns.length > 8) break;
        const hit = btns.find((b) => re.test(accName(b)));
        if (hit) return { words: true, button: accName(hit) };
      }
      return { words: true, button: '' };
    },
    /** Elements on the open editor whose own words are exactly `words` (case kept). */
    ownWords(words) { return Array.from(scope().querySelectorAll('*')).filter((n) => shown(n) && norm(Array.from(n.childNodes).filter((c) => c.nodeType === 3).map((c) => c.nodeValue).join(' ')) === words).length; },
    active() {
      const es = window.__parallx_workbench__._services.get({ id: 'IEditorService' });
      const e = es.activeEditor;
      if (!e) return null;
      const tab = Array.from(document.querySelectorAll('.ui-tab.ui-tab--active .ui-tab-label')).map((x) => norm(x.textContent)).filter(Boolean);
      return { id: String(e.id || ''), name: String(e.name || ''), tabs: tab };
    },
  };
  return true;
}

// ── One app ──────────────────────────────────────────────────────────────────
const STUDY = 'parallx-community.study';
const PLANNER = 'parallx.planner';
const pageErrors = [];
let shotN = 0;
async function launch(dir, workspace, zone, fast = false) {
  const appRoot = path.join(dir, 'app');
  await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: workspace }));
  const extDir = path.join(appRoot, 'ext');
  if (!existsSync(extDir)) {
    await fs.mkdir(extDir, { recursive: true });
    for (const d of await fs.readdir(path.join(REPO, 'ext'), { withFileTypes: true })) if (d.isDirectory()) await fs.symlink(path.join(REPO, 'ext', d.name), path.join(extDir, d.name), 'junction');
  }
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && k !== 'ELECTRON_RUN_AS_NODE') env[k] = v;
  Object.assign(env, { PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data', 'chromium-cache'), TZ: zone });
  const args = process.getuid?.() === 0 ? ['--no-sandbox', '.', '--mute-audio', '--disable-gpu'] : ['.', '--mute-audio', '--disable-gpu'];
  const app = await electron.launch({ executablePath: ELECTRON, args, cwd: REPO, env, timeout: 90_000 });
  const page = await app.firstWindow();
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 300)));
  await page.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120_000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60_000 });
  // Fast: back as soon as the workbench is up, Study and the tools still starting (what was on stays on).
  if (fast) { await page.evaluate(installPageHelpers); await page.evaluate(installPlanHelpers); return { app, page }; }
  await page.waitForTimeout(1_200);
  const set = (id, on) => page.evaluate(async ({ id, on }) => { try { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, on); return true; } catch (e) { return String(e); } }, { id, on });
  // Planner off: breaks added in Plan must work without it.
  const off = await set(PLANNER, false);
  if (off !== true) console.log(`   note: Planner could not be turned off: ${off}`);
  const on = await set(STUDY, true);
  if (on !== true) throw new Error(`${STUDY} could not be turned on: ${on}`);
  await waitStudy(page);
  await page.evaluate(installPageHelpers);
  await page.evaluate(installPlanHelpers);
  const r = await page.evaluate(installProbeModel, { good: GOOD_REPLY, marker: MARKER });
  if (r !== 'ok') throw new Error(`scripted model not registered: ${r}`);
  return { app, page };
}
/** Study has finished starting once its last registration (the chat tools) is in. */
const waitStudy = (page) => page.waitForFunction(() => { try { return !!window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).getTool('study_results'); } catch { return false; } }, null, { timeout: 60_000 }).then(() => page.waitForTimeout(600));

function makeSession({ dir, workspace }, zone = ZONE) {
  const S = {
    dir, workspace, zone, app: null, page: null, fills: [],
    async open(fast = false) { const a = await launch(dir, workspace, S.zone, fast); S.app = a.app; S.page = a.page; },
    async close() { try { await S.app?.close(); } catch { /* gone */ } S.app = null; S.page = null; },
    hasCommand: (id) => S.page.evaluate((id) => !!window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand(id), id),
    cmd: (id, ...args) => S.page.evaluate(async ({ id, args }) => {
      const svc = window.__parallx_workbench__._services.get({ id: 'ICommandService' });
      try { const r = await svc.executeCommand(id, ...args); return { ok: true, r: r === undefined ? null : (typeof r === 'object' ? JSON.parse(JSON.stringify(r)) : r) }; } catch (e) { return { ok: false, e: String((e && e.message) || e) }; }
    }, { id, args }),
    run: (id, ...args) => { void S.page.evaluate(({ id, args }) => { void window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args).catch(() => {}); }, { id, args }).catch(() => {}); },
    today: () => S.page.evaluate(() => { const n = new Date(); const p = (v) => String(v).padStart(2, '0'); return { date: `${n.getFullYear()}-${p(n.getMonth() + 1)}-${p(n.getDate())}`, zone: Intl.DateTimeFormat().resolvedOptions().timeZone }; }),
    shot: async (name) => { try { const f = path.join(OUT, 'shots', `${String(++shotN).padStart(2, '0')}-${name}.png`); await S.page.screenshot({ path: f }); return f; } catch { return ''; } },
    /** With `on`, a form drawn on the page (no dialog) is read as the form. */
    loose: (on) => S.page.evaluate((on) => { window.__apLoose = !!on; }, on),
    seen: (scope = 'form') => S.page.evaluate((scope) => window.__ap.seen(scope), scope),
    find: (scope, re, sel) => S.page.evaluate(({ scope, source, flags, sel }) => window.__ap.find(scope, source, flags, sel), { scope, source: re.source, flags: re.flags, sel }),
    control: (re, not = null) => S.page.evaluate(({ source, flags, notSource }) => window.__ap.control(source, flags, notSource), { source: re.source, flags: re.flags, notSource: not ? not.source : null }),
    field: (re, not = null) => S.page.evaluate(({ source, flags, notSource }) => window.__ap.field(source, flags, notSource), { source: re.source, flags: re.flags, notSource: not ? not.source : null }),
    formOpen: () => S.page.evaluate(() => window.__ap.formOpen()),
    formText: () => S.page.evaluate(() => window.__ap.formText()),
    refusal: () => S.page.evaluate(() => window.__ap.refusal()),
    tabs: () => S.page.evaluate(() => window.__ap.tabs()),
    async press(scope, re, sel) {
      const hit = (await S.find(scope, re, sel)).find((h) => !h.disabled);
      if (!hit) return null;
      await S.page.mouse.click(hit.x, hit.y);
      return hit;
    },
    click: (pt, opts) => S.page.mouse.click(pt.x, pt.y, opts),
    answerSystemDialog: (paths) => S.app.evaluate(({ dialog }, paths) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: paths }); dialog.showOpenDialogSync = () => paths; }, paths),
    /** Study turned on or off, as Settings does it; returns when its commands have come or gone. */
    async setStudy(on) {
      const r = await S.page.evaluate(async ({ id, on }) => { try { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, on); return true; } catch (e) { return String(e); } }, { id: STUDY, on });
      if (r !== true) throw new Error(`Study could not be turned ${on ? 'on' : 'off'}: ${r}`);
      must(await until(async () => (await S.hasCommand('study.open')) === on, 30_000, 50), `Study turned ${on ? 'on' : 'off'} (its command study.open)`);
      if (on) await waitStudy(S.page);
    },
  };
  return S;
}

// ── Steps a person takes (New Subject, as the pieces before left it) ────────
const MENU_ITEMS = '[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="option"], .parallx-quickpick-row';
const NEXT = /^(next|continue)\b/i;
/** Point a control at `abs`: type it, pick the option named like `option`, or answer the system dialog. */
async function pointAt(S, ctl, abs, option, dialogPaths) {
  await S.answerSystemDialog(dialogPaths);
  if ((ctl.tag === 'INPUT' || ctl.tag === 'TEXTAREA') && ctl.type !== 'file') {
    await S.click(ctl); await S.page.keyboard.press('Control+A'); await S.page.keyboard.type(abs); await S.page.keyboard.press('Tab');
    return 'typed';
  }
  if (ctl.tag === 'SELECT') {
    const label = (ctl.options || []).find((o) => option.test(o));
    if (!label) return `not offered: ${JSON.stringify(ctl.options).slice(0, 200)}`;
    await S.page.selectOption('[data-probe-field]', { label });
    return 'selected';
  }
  await S.click(ctl);
  await sleep(600);
  const items = await S.find('body', /./, MENU_ITEMS);
  if (items.length) {
    const hit = await S.press('body', option, MENU_ITEMS);
    if (hit) { await sleep(300); return `picked ${hit.name}`; }
    const browse = await S.press('body', /browse|choose|other|folder…|file…|\.\.\.|…/i, MENU_ITEMS);
    if (browse) { await sleep(600); return `menu: ${browse.name}`; }
    await S.page.keyboard.press('Escape');
    return `not offered: ${items.map((i) => i.name).slice(0, 12).join(' / ')}`;
  }
  return 'clicked (system dialog)';
}
async function findOrAdvance(S, finder) {
  for (let i = 0; i < 3; i++) {
    const got = await finder();
    if (got) return got;
    const next = (await S.find('form', NEXT, 'button')).find((h) => !h.disabled);
    if (!next || i === 2) return null;
    await S.click(next);
    await sleep(900);
  }
  return null;
}
const SYLLABUS = /syllabus/i;
const MATERIALS = /material|folder/i;
/** New Subject from the syllabus with the Rising Fellow folder. */
async function makeSubject(S) {
  must(await S.hasCommand('study.newSubject'), 'the command study.newSubject');
  S.run('study.newSubject');
  must(await until(() => S.formOpen(), 8000), 'the New Subject sheet after study.newSubject');
  await sleep(500);
  const abs = path.join(S.workspace, 'Exam 7', SYLLABUS_FILE);
  const chosen = await findOrAdvance(S, async () => { const ctl = await S.control(SYLLABUS); return ctl ? pointAt(S, ctl, abs, new RegExp(esc(noExt(SYLLABUS_FILE)), 'i'), [abs]) : null; });
  must(chosen && !/^not offered/.test(chosen), `the syllabus chosen in New Subject (${chosen || 'no Syllabus control'})`);
  must(await until(async () => { const t = (await S.seen('form')).toLowerCase(); return [PAPERS[0], PAPERS[PAPERS.length - 1]].every((p) => t.includes(p.name.toLowerCase())); }, 20_000, 200), 'the papers read from the syllabus in New Subject');
  const mat = must(await findOrAdvance(S, () => S.control(MATERIALS, SYLLABUS)), 'the materials folder control in New Subject');
  const absRF = path.join(S.workspace, RF);
  const how = await pointAt(S, mat, absRF, new RegExp(`${esc(RF)}$|^Rising Fellow$`, 'i'), [absRF]);
  must(await until(async () => fold(await S.seen('form')).includes(fold(noExt(base(EXAMS[0])))), 10_000, 200), `the materials placed in New Subject (${how})`);
  for (let step = 0; step < 4 && (await S.formOpen()); step++) {
    const create = (await S.find('form', /^create( subject)?\b/i, 'button')).find((h) => !h.disabled) || (await S.find('form', NEXT, 'button')).find((h) => !h.disabled);
    must(create, `Create in New Subject (it shows: ${norm(await S.formText()).slice(0, 160)})`);
    await S.click(create);
    await until(async () => !(await S.formOpen()), 8000);
    await sleep(400);
  }
  must(await until(() => (recPapers(S.workspace).length === PAPERS.length ? true : null), 40_000, 250), `the subject's ${PAPERS.length} papers in Study's record (st_papers)`);
  await sleep(1500);
}
async function typeOver(S, text) {
  await S.page.keyboard.press('Control+A');
  await S.page.keyboard.type(String(text));
}
/** Fill a field of the form found by its label; false when there is none. */
async function fillField(S, re, value, not = null) {
  const f = await S.field(re, not);
  if (!f) return false;
  if (f.kit) { const k = await kitDate(S, f, value); S.fills.push({ label: f.label, kit: true, value, said: k.said, ok: k.ok, why: k.why || '' }); return f.label; }
  if (f.tag === 'INPUT' && f.type === 'date') await S.page.locator('[data-probe-field]').fill(String(value));
  else { await S.click(f); await typeOver(S, value); await S.page.keyboard.press('Tab'); }
  await sleep(80);
  S.fills.push({ label: f.label, kit: false, value, said: String(value), ok: true });
  return f.label;
}
/** "Apr 30, 2027", "30 April 2027": a date as the kit's field speaks it, the year with it. */
const dateSpokenRe = (date) => dateWordsRe(date);
/**
 * The kit's date field (src/ui/dateTimeField.ts) set as a person does: the
 * field pressed opens a month with a field to type a date in; the date typed
 * there (YYYY-MM-DD) and Enter pick it. Read back: the field's spoken name
 * then holds the date in words.
 */
async function kitDate(S, f, iso) {
  await S.click(f);
  const inp = await until(() => S.page.evaluate(() => window.__ap.monthField()), 3000, 100);
  if (!inp) { await S.page.keyboard.press('Escape'); return { ok: false, said: '', why: 'the date field was pressed and no month with a field to type a date in came up' }; }
  await S.page.mouse.click(inp.x, inp.y);
  await typeOver(S, iso);
  await S.page.keyboard.press('Enter');
  await sleep(300);
  const now = await S.page.evaluate(() => window.__ap.markedField());
  const said = now ? now.spoken : '';
  return { ok: dateSpokenRe(iso).test(said), said };
}
/** A date control of the form marked by dateCtls (`i`) set: the kit's route, else typed. */
async function setDateAt(S, i, iso) {
  const pt = await S.page.evaluate((i) => { const n = document.querySelector(`[data-probe-date="${i}"]`); if (!n) return null; document.querySelectorAll('[data-probe-field]').forEach((x) => x.removeAttribute('data-probe-field')); n.setAttribute('data-probe-field', '1'); const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, kit: n.matches('button.px-pickfield'), tag: n.tagName, type: n.getAttribute('type') || '' }; }, i);
  if (!pt) return { ok: false, why: `no date control ${i}` };
  if (pt.kit) return { ...(await kitDate(S, pt, iso)), kit: true };
  if (pt.type === 'date') await S.page.locator('[data-probe-field]').fill(iso);
  else { await S.click(pt); await typeOver(S, iso); await S.page.keyboard.press('Tab'); }
  return { ok: true, kit: false, said: iso };
}

// ── The plan of run 1, written into Study's record with the app closed ──────
const PLAN = 'Spring Block';
const RULE = { Mon: 2, Tue: 2, Wed: 2, Thu: 2, Fri: 2, Sat: 3, Sun: 0 };
const WEEK_HOURS = 13;
const PHASE_NAMES = ['First Pass', 'Problem Drill'];
const read = (i, a, b) => ({ kind: 'read', paper: i, title: `Read ${PAPERS[i].name}, pages ${a} to ${b}`, from: a, to: b, minutes: 120, keys: ['read', fold(PAPERS[i].authors), `pages${a}to${b}`] });
const notes = (i) => ({ kind: 'notes', paper: i, title: `Notes on ${PAPERS[i].name}`, from: 0, to: 0, minutes: 60, keys: ['noteson', fold(PAPERS[i].authors)] });
/** The seeded tasks, by a short name: `at` in days from W (the Monday of today's week), or 'B' for today. */
const SEED = {
  past1: { at: -7, done: true, ...read(0, 1, 10) },
  missed: { at: -6, ...read(0, 11, 20) },
  today: { at: 'B', ...read(0, 21, 30) },
  venter: { at: 7, ...read(1, 1, 7) },
  clark: { at: 8, ...read(2, 1, 9) },
  goldfarb: { at: 9, ...read(3, 1, 6) },
  brehm: { at: 10, ...read(4, 1, 10) },
  notesV: { at: 14, ...notes(1) },
  notesC: { at: 15, done: true, ...notes(2) },
};
function seedPlan(ws, B) {
  const W = mondayOf(B);
  const start = addDays(W, -7); const exam = addDays(W, 46);
  const d = new DatabaseSync(studyFile(ws));
  try {
    if (d.prepare('SELECT COUNT(*) AS n FROM st_plans').get().n !== 0) throw new Error('a plan exists already in the base workspace');
    const sid = d.prepare('SELECT id FROM st_subjects ORDER BY id LIMIT 1').get()?.id;
    if (!sid) throw new Error('no subject in Study\'s record to give the plan to');
    const papers = d.prepare('SELECT id, name FROM st_papers WHERE subject_id = ? AND removed = 0 ORDER BY ord, id').all(sid);
    const pid = (i) => { const p = papers.find((x) => x.name === PAPERS[i].name); if (!p) throw new Error(`no paper "${PAPERS[i].name}" in st_papers`); return Number(p.id); };
    const now = Date.now();
    const planId = Number(d.prepare('INSERT INTO st_plans (subject_id, name, created_at, start_date, exam_date, hours_week, study_days_json, paper_order_json, imported_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(sid, PLAN, now - 8 * DAY_MS, start, exam, WEEK_HOURS, JSON.stringify(RULE), JSON.stringify(PAPERS.map((_, i) => pid(i))), now).lastInsertRowid);
    d.prepare("INSERT OR REPLACE INTO st_import (key, state, note, at) VALUES (?, 'done', '', ?)").run(`plan:${planId}`, now);
    const ph = d.prepare('INSERT INTO st_plan_phases (plan_id, name, work, start_date, end_date, items, ord) VALUES (?, ?, ?, ?, ?, 0, ?)');
    const p1 = Number(ph.run(planId, PHASE_NAMES[0], 'read', start, addDays(W, 20), 1).lastInsertRowid);
    ph.run(planId, PHASE_NAMES[1], 'problems', addDays(W, 21), addDays(exam, -1), 2);
    const ins = d.prepare("INSERT INTO st_tasks (plan_id, date, paper_id, kind, title, target_from, target_to, minutes_planned, minutes_done, done_at, done_on, ord, placed_by, pinned, phase_id, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'study', 0, ?, ?)");
    const ids = {};
    for (const [k, t] of Object.entries(SEED)) {
      const date = t.at === 'B' ? B : addDays(W, t.at);
      ids[k] = Number(ins.run(planId, date, pid(t.paper), t.kind, t.title, t.from, t.to, t.minutes, t.done ? t.minutes : null, t.done ? now - DAY_MS : 0, t.done ? (date < B ? date : B) : '', p1, now).lastInsertRowid);
    }
    return { planId, ids, start, exam, W };
  } finally { d.close(); }
}

// ── Steps on Plan and Home ───────────────────────────────────────────────────
const hm = (S, fn, ...args) => S.page.evaluate(({ fn, args }) => window.__hm[fn](...args), { fn, args });
const flat = (t) => String(t || '').replace(/\s+/g, ' ');
const pageText = async (S) => flat(await hm(S, 'text'));
async function openApp(S) { await S.open(); }
async function restart(S) { await S.close(); await openApp(S); }
const tickOf = async (S, keys) => (await hm(S, 'ticks', [keys]))[0];
async function openHome(S, keysList = [], ms = 8000) {
  const r = await S.cmd('study.openHome');
  if (!r.ok) throw new Error(`study.openHome: ${r.e}`);
  await sleep(700);
  if (!keysList.length) return true;
  return !!(await until(async () => (await hm(S, 'ticks', keysList)).every(Boolean), ms, 200));
}
/** Plan is in front: Study's editor, with every week of the plan named. */
const onPlan = (S, M, ms = 6000) => until(async () => { const a = await hm(S, 'active'); const w = await hm(S, 'weeks', M); return a && a.id.startsWith(STUDY) && w.every(Boolean) ? w : null; }, ms, 200);
/** Plan opened by its command; the weeks it names, or null. */
async function openPlan(S, M, ms = 8000) {
  S.run('study.openPlan');
  await sleep(800);
  return onPlan(S, M, ms);
}
/** A week of Plan opened (where it opens and closes): its seven day controls. */
async function openWeek(S, P, n) {
  const list = weekOf(addDays(mondayOf(P.start), (n - 1) * 7));
  const w = await hm(S, 'weekAt', n, P.M);
  if (!w) return { list, days: list.map(() => null) };
  let days = await hm(S, 'days', list, n, P.M);
  if (w.expanded === 'false' || (!days.some(Boolean) && w.control)) {
    await S.page.mouse.click(w.x, w.y);
    days = (await until(async () => { const d = await hm(S, 'days', list, n, P.M); return d.some(Boolean) ? d : null; }, 4000, 150)) || days;
    await sleep(250);
    days = await hm(S, 'days', list, n, P.M);
  }
  return { list, days };
}
const weekNo = (P, date) => weeksBetween(P.start, date) + 1;
/** A day's control in its open week, or null. */
async function dayCtl(S, P, date) {
  const { list, days } = await openWeek(S, P, weekNo(P, date));
  return days[list.findIndex((d) => d.date === date)] || null;
}
/** A day of Plan pressed so that its tasks show; its control as it then is. */
async function showDay(S, P, date) {
  const d = await dayCtl(S, P, date);
  if (!d) return null;
  if (!d.marked) {
    await S.page.mouse.click(d.x, d.y);
    await sleep(500);
    if ((await S.find('body', /./, '[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]')).length) { await S.page.keyboard.press('Escape'); await sleep(150); }
  }
  return dayCtl(S, P, date);
}
/** Is a task listed on Plan under a day: its tick is on screen with that day shown (marked), or filed under an element named for the day. */
async function planShowsOn(S, P, keys, date) {
  const d = await showDay(S, P, date);
  if (!d) return { on: false, why: `no control for ${weekdayOf(date)} ${Number(date.slice(8))} in week ${weekNo(P, date)}` };
  const t = await until(() => tickOf(S, keys), 2500, 150);
  if (!t) return { on: false, why: 'the task is not listed with that day shown' };
  const g = await hm(S, 'dayGroupOf', keys, weekOf(date));
  if (g) return { on: g === date, why: g === date ? 'filed under the day' : `filed under ${g}` };
  return { on: !!d.marked, why: d.marked ? 'listed with the day marked' : 'listed, but the day is not marked and no element names the day around the task' };
}
const weekLine = async (S, P, n) => flat(await hm(S, 'weekText', n, P.M));
/** What a week's line says of spare hours against what the record gives. */
/** A week's row says its hours as the record gives them (all seven days), and nothing of hours to spare or over. */
async function hoursCheck(S, P, ws, n) {
  const monday = addDays(mondayOf(P.start), (n - 1) * 7);
  const want = Math.round(weekFigures(ws, recPlans(ws).find((p) => Number(p.id) === P.planId), monday).hours * 100) / 100;
  const said = () => S.page.evaluate((n) => { const w = [...document.querySelectorAll('.st-plan__week:not(.st-plan__break)')].filter((x) => x.getClientRects().length)[n - 1]; return w ? w.querySelector('.st-plan__weekhours').textContent.trim() : ''; }, n);
  const fits = (t) => new RegExp(`^(?:\\d+(?:\\.\\d+)? of )?${String(want).replace('.', '\\.')} h$`).test(t);
  const now = (await until(async () => { const t = await said(); return fits(t) ? t : null; }, 4000, 200)) || (await said());
  const spare = spareSaid(await pageText(S));
  return { ok: fits(now) && !spare, want: `${want} h`, said: now || 'no hours on the week\'s row', spareSaid: spare ? spare.said : 'none' };
}
const MORE = /\b(more|actions?|menu|options)\b|…|\.\.\./i;
/** What marks a task or a day as his, in words seen or spoken. */
const HIS = /\b(placed by you|added by you|moved by you|set by you|put by you|chosen by you|by you|you placed|you moved|you added|you set|you put|you chose|pinned|yours)\b/i;
const mineSaid = (w) => !!w && HIS.test(w.spoken);
const mineSeen = (w) => !!w && (HIS.test(w.seen) || w.icons.some((t) => HIS.test(t)));
/** A task's menu, opened as a person does: its button on the line, else a right click on its words. */
async function taskMenu(S, keys) {
  const L = await hm(S, 'line', keys);
  if (!L) return { items: [], how: 'no line for the task' };
  const btn = L.controls.find((c) => !c.isTick && !c.disabled && (c.popup || MORE.test(c.name)) && !/^(start|open)\b/i.test(c.name) && c.tag !== 'INPUT');
  if (btn) await S.page.mouse.click(btn.x, btn.y); else await S.page.mouse.click(L.words.x, L.words.y, { button: 'right' });
  await sleep(350);
  return { items: await S.find('body', /./, MENU_ITEMS), how: btn ? `the button "${btn.name}"` : 'a right click on the task' };
}
const MOVE_TO = /^move to\s*(…|\.\.\.)?$|^move to (a|another) day/i;
/** Move a task to a day from its menu with the mouse: "Move to…", then the day in the list it gives. */
async function menuMove(S, keys, date) {
  const m = await taskMenu(S, keys);
  const lead = m.items.find((i) => MOVE_TO.test(i.name) && !i.disabled);
  if (!lead) { await S.page.keyboard.press('Escape'); return { ok: false, why: m.items.length ? `no "Move to…" (${m.how}): ${m.items.map((i) => i.name).slice(0, 10).join(' / ')}` : `no menu (${m.how})` }; }
  await S.click(lead);
  const hit = await until(async () => (await S.find('body', dayRe(date), `${MENU_ITEMS}, [role="dialog"] button, [role="gridcell"]`)).find((i) => !i.disabled), 4000, 150);
  if (!hit) { const seen = (await S.find('body', /./, MENU_ITEMS)).map((i) => i.name.slice(0, 30)).slice(0, 10); await S.page.keyboard.press('Escape'); await sleep(150); await S.page.keyboard.press('Escape'); return { ok: false, why: `"${lead.name}" gave no list naming ${weekdayOf(date)} ${Number(date.slice(8))} (it shows: ${seen.join(' / ') || 'nothing'})` }; }
  await S.click(hit);
  await sleep(400);
  if (await S.formOpen()) { const yes = (await S.find('dialog', /^(move|ok|confirm|done)\b/i, 'button')).find((h) => !h.disabled); if (yes) { await S.click(yes); await sleep(300); } }
  return { ok: true, how: `${m.how}, "${lead.name}", "${hit.name}"` };
}
/** Tab from the editor's first heading until the focus is in the task's line and `fits`. */
async function tabInto(S, keys, fits = () => true, max = 140) {
  const st = await hm(S, 'start');
  if (!st) return { reached: false, why: 'no heading to start from' };
  await S.page.mouse.click(st.x, st.y);
  const passed = [];
  let was = false;
  for (let k = 0; k < max; k++) {
    await S.page.keyboard.press('Tab');
    await sleep(35);
    const a = await hm(S, 'activeInLine', keys);
    if (a.inLine && fits(a)) return { reached: true, presses: k + 1, at: a };
    if (a.inLine) was = true; else if (was) break;
    passed.push(a.name.slice(0, 24));
  }
  return { reached: false, from: st.text, passed: passed.slice(-12) };
}
/** Move a task to a day by the keys alone: Tab to its menu, Enter, the arrows to "Move to…", Enter, the arrows to the day, Enter. */
async function keyMoveToDay(S, keys, date) {
  const r = await tabInto(S, keys, (a) => !a.isTick && (a.popup || MORE.test(a.name)) && !/^(start|open)\b/i.test(a.name));
  if (!r.reached) return { ok: false, why: { noMenuButtonReachedByTab: r } };
  await S.page.keyboard.press('Enter');
  await sleep(400);
  let at = '';
  for (let k = 0; k < 16; k++) { at = (await hm(S, 'highlighted')).find((n) => MOVE_TO.test(n)) || ''; if (at) break; await S.page.keyboard.press('ArrowDown'); await sleep(70); }
  if (!at) { await S.page.keyboard.press('Escape'); return { ok: false, why: `the arrows did not reach "Move to…" in the menu of "${r.at.name}" (last: ${(await hm(S, 'highlighted')).join(' / ').slice(0, 120)})` }; }
  await S.page.keyboard.press('Enter');
  await sleep(500);
  const re = dayRe(date);
  let on = '';
  for (let k = 0; k < 24; k++) { on = (await hm(S, 'highlighted')).find((n) => re.test(n)) || ''; if (on) break; await S.page.keyboard.press('ArrowDown'); await sleep(70); }
  if (!on) { const last = (await hm(S, 'highlighted')).join(' / ').slice(0, 160); await S.page.keyboard.press('Escape'); await sleep(120); await S.page.keyboard.press('Escape'); return { ok: false, why: `the arrows did not reach ${weekdayOf(date)} ${Number(date.slice(8))} in the list after "Move to…" (last: ${last})` }; }
  await S.page.keyboard.press('Enter');
  await sleep(450);
  if (await S.formOpen()) { await S.page.keyboard.press('Enter'); await sleep(300); }
  return { ok: true, how: `Tab to "${r.at.name}", Enter, the arrows to "${at}", Enter, the arrows to "${on}", Enter` };
}
/** Home's own ⋯ (More Actions of its header): the names in it; with `pick`, that one pressed. */
async function homeMore(S, pick = '') {
  const at = await S.page.evaluate(() => { const b = [...document.querySelectorAll('.st-home__side [data-px-id="pageHeader.more"]')].find((n) => n.getClientRects().length); if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  if (!at) return [];
  await S.page.mouse.click(at.x, at.y); await sleep(400);
  const items = await S.page.evaluate(() => [...document.querySelectorAll('.context-menu [role^="menuitem"]')].map((n) => { const b = n.getBoundingClientRect(); return { name: n.innerText.trim(), x: b.x + b.width / 2, y: b.y + b.height / 2 }; }));
  const it = pick ? items.find((x) => x.name === pick) : null;
  if (it) await S.page.mouse.click(it.x, it.y); else await S.page.keyboard.press('Escape');
  await sleep(300);
  return items.map((x) => x.name);
}
/** Drag a task's line onto a point with the mouse. */
async function dragTask(S, keys, target) {
  const L = await hm(S, 'line', keys);
  if (!L) return { ok: false, why: 'no line for the task' };
  const handle = L.controls.find((c) => !c.isTick && !c.popup && !c.disabled && /drag|reorder|grip|handle|\bmove\b/i.test(c.name) && c.tag !== 'INPUT');
  const from = handle || L.words;
  const to = await target();
  if (!to) return { ok: false, why: 'no day control to drop on' };
  // Reading the target may scroll: both are read again until neither moves between two reads.
  const fromOf = (L) => (handle ? L.controls.find((c) => c.name === handle.name && c.j === handle.j) || L.words : L.words);
  let f2 = from; let to2 = to;
  for (let k = 0; k < 5; k++) {
    const La = await hm(S, 'line', keys); const ta = (await target()) || to2;
    await sleep(150);
    const Lb = await hm(S, 'line', keys); const tb = (await target()) || ta;
    if (!La || !Lb) return { ok: false, why: 'the task\'s line went while the day to drop on was found' };
    f2 = fromOf(Lb); to2 = tb;
    const fa = fromOf(La);
    if (Math.abs(fa.x - f2.x) < 2 && Math.abs(fa.y - f2.y) < 2 && Math.abs(ta.x - tb.x) < 2 && Math.abs(ta.y - tb.y) < 2) break;
  }
  const m = S.page.mouse;
  await m.move(f2.x, f2.y); await sleep(80);
  await m.down(); await sleep(180);
  await m.move(f2.x + 6, f2.y + 6, { steps: 4 }); await sleep(120);
  await m.move((f2.x + to2.x) / 2, (f2.y + to2.y) / 2, { steps: 10 }); await sleep(80);
  await m.move(to2.x, to2.y, { steps: 12 }); await sleep(250);
  await m.move(to2.x + 2, to2.y + 1); await sleep(200);
  await m.up();
  await sleep(500);
  return { ok: true, how: handle ? `pressed on "${handle.name}"` : 'pressed on the task\'s words', onto: to2.name };
}
/** Add Task on the day shown: its button, the title typed, the minutes, Enter (or its Add button). */
async function addTask(S, title, minutes) {
  const btn = (await hm(S, 'buttons', '^add (a )?task\\b', 'i')).find((b) => !b.disabled);
  if (!btn) return { ok: false, why: `no "Add Task" control (buttons: ${(await hm(S, 'buttons', '.', '')).map((b) => b.name.slice(0, 24)).slice(0, 14).join(' / ')})` };
  await S.page.mouse.click(btn.x, btn.y);
  const TITLE = 'task|title|what|name|new';
  const where = await until(async () => ((await S.formOpen()) ? 'form' : (await hm(S, 'activeField')) ? 'field' : (await hm(S, 'fields', TITLE, 'i', 'minute|\\bmin\\b|hours?')).length ? 'loose' : null), 4000, 100);
  if (!where) return { ok: false, why: 'Add Task was pressed and no field to type the task in came up' };
  await sleep(250);
  let gaveMinutes = false;
  if (where === 'form') {
    const f = (await S.field(/task|title|what|name/i)) || (await S.field(/./));
    if (!f) return { ok: false, why: `the Add Task form has no field (${norm(await S.formText()).slice(0, 120)})` };
    await S.click(f); await typeOver(S, title);
    const mf = await S.field(/minute|\bmin\b/i);
    if (mf) { await S.click(mf); await typeOver(S, minutes); gaveMinutes = true; await S.click(f); }
  } else {
    if (where === 'loose' && !(await hm(S, 'activeField'))) { const f = (await hm(S, 'fields', TITLE, 'i', 'minute|\\bmin\\b|hours?'))[0]; await S.page.mouse.click(f.x, f.y); }
    await typeOver(S, title);
    const mf = (await hm(S, 'fields', 'minute|\\bmin\\b', 'i', ''))[0];
    if (mf) { await S.page.mouse.click(mf.x, mf.y); await typeOver(S, minutes); gaveMinutes = true; }
  }
  await S.page.keyboard.press('Enter');
  const keys = [fold(title)];
  let on = await until(() => tickOf(S, keys), 2500, 120);
  if (!on) {
    const add = (await S.formOpen()) ? (await S.find('dialog', /^(add|add task|create|save|done)$/i, 'button')).find((h) => !h.disabled) : (await hm(S, 'buttons', '^(add|save|done|create)$', 'i')).find((b) => !b.disabled);
    if (add) { await S.page.mouse.click(add.x, add.y); on = await until(() => tickOf(S, keys), 3000, 120); }
  }
  if (await S.formOpen()) { await S.page.keyboard.press('Escape'); await sleep(200); }
  return on ? { ok: true, how: where === 'form' ? 'a form' : 'a field on the page', gaveMinutes } : { ok: false, why: `"${title}" was typed (${where}) and no task of that name came onto the day` };
}
const DAY_CTLS = 'button, [role="button"], [role="checkbox"], [role="switch"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="option"]';
const NOT_A_DAY_ACTION = /^week\s+\d|^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+\d/i;
/** A control for the day shown whose name matches: on the page, in a right click on the day, or behind a button named for the day's actions. Not pressed. */
async function dayAction(S, P, date, re) {
  await showDay(S, P, date);
  const look = async () => (await S.find('body', re, DAY_CTLS)).find((h) => !h.disabled && !NOT_A_DAY_ACTION.test(h.name));
  let hit = await look();
  if (hit) return { hit, how: 'with the day shown' };
  const d = await dayCtl(S, P, date);
  if (d) {
    await S.page.mouse.click(d.x, d.y, { button: 'right' }); await sleep(400);
    hit = await look();
    if (hit) return { hit, how: 'in a right click on the day' };
    await S.page.keyboard.press('Escape'); await sleep(150);
  }
  const more = (await hm(S, 'buttons', '\\bday\\b.*\\b(actions?|options|settings|menu)\\b|^(more actions?|edit|change)\\b.*\\bday\\b', 'i')).find((b) => !b.disabled);
  if (more) {
    await S.page.mouse.click(more.x, more.y); await sleep(400);
    hit = await look();
    if (hit) return { hit, how: `behind the button "${more.name}"` };
    await S.page.keyboard.press('Escape'); await sleep(150);
  }
  return { hit: null, how: 'not with the day shown, not in a right click on the day, not behind a button named for the day\'s actions' };
}
const HOURS_NOT = 'week|goal|exam|total';
/** Set the hours of a day: a field named for hours with the day shown, else an item named for hours and then a field. */
async function setDayHours(S, P, date, hours) {
  await showDay(S, P, date);
  let f = (await hm(S, 'fields', '\\bhours?\\b', 'i', HOURS_NOT))[0];
  let how = f ? `the field "${f.name}"` : '';
  if (!f) {
    const a = await dayAction(S, P, date, /\bhours?\b/i);
    if (!a.hit) return { ok: false, why: `no field named for the day's hours, and no control named for them (${a.how})` };
    await S.click(a.hit); await sleep(450);
    how = `"${a.hit.name}" (${a.how})`;
    f = (await hm(S, 'fields', '\\bhours?\\b', 'i', HOURS_NOT))[0] || null;
    if (!f && !(await hm(S, 'activeField'))) return { ok: false, why: `${how} gave no field to type the hours in` };
  }
  if (f) await S.page.mouse.click(f.x, f.y);
  await sleep(100);
  await typeOver(S, hours);
  await S.page.keyboard.press('Enter');
  await sleep(400);
  if (await S.formOpen()) { const ok = (await S.find('dialog', /^(ok|save|set|done|apply)\b/i, 'button')).find((h) => !h.disabled); if (ok) await S.click(ok); await sleep(300); }
  return { ok: true, how };
}
async function pressDayAction(S, P, date, re) {
  const a = await dayAction(S, P, date, re);
  if (!a.hit) return { ok: false, why: a.how };
  await S.click(a.hit);
  await sleep(500);
  if (await S.formOpen()) { const ok = (await S.find('dialog', /^(ok|yes|confirm|done|day off)\b/i, 'button')).find((h) => !h.disabled); if (ok) { await S.click(ok); await sleep(300); } }
  if ((await S.find('body', /./, '[role="menuitem"]')).length) { await S.page.keyboard.press('Escape'); await sleep(120); }
  return { ok: true, how: `"${a.hit.name}" ${a.how}` };
}
/** Add Break…: its form filled and its button pressed. `press` false leaves the form open. */
async function addBreak(S, { name, start, end }, beforeAdd = null) {
  const btn = await pageItem(S, /^add (a )?break\b/i);
  if (!btn) return { ok: false, why: `no "Add Break…" control on Plan (buttons: ${(await hm(S, 'buttons', '.', '')).map((b) => b.name.slice(0, 20)).slice(0, 16).join(' / ')})` };
  await S.page.mouse.click(btn.x, btn.y);
  await S.loose(true);
  const START = /\b(start|from|first)\b/i; const END = /\b(end|until|last|to)\b/i;
  const got = await until(() => S.field(START, /hours?|exam/i), 5000, 150);
  if (!got) { await S.loose(false); return { ok: false, why: `"${btn.name}" was pressed and no field for the break's start came up` }; }
  await sleep(250);
  if (name) await fillField(S, /\bname\b|\bcalled\b|\btitle\b/i, name, /task/i);
  const from = S.fills.length;
  const a = await fillField(S, START, start, /hours?|exam/i);
  const b = await fillField(S, END, end, /hours?|exam|\b(start|from|first)\b/i);
  if (!a || !b) { await S.loose(false); return { ok: false, why: `the break's form has no ${!a ? 'start' : 'end'} field` }; }
  const dates = S.fills.slice(from);
  await sleep(400);
  const seenBefore = beforeAdd ? await beforeAdd() : null;
  const scope = (await S.formOpen()) ? 'dialog' : 'editor';
  const add = (await S.find(scope, /^(add( break)?|save|done|create)$/i, 'button')).find((h) => !h.disabled);
  if (add) await S.click(add); else await S.page.keyboard.press('Enter');
  await sleep(700);
  await S.loose(false);
  return { ok: true, how: `"${btn.name}", fields "${a}" and "${b}", ${add ? `"${add.name}"` : 'Enter'}`, scope, dates, seenBefore };
}
/** A control of the page: a button on it, else an item of its More Actions (the header's ⋯), which is then open. Plan drawn again 2026-12-31: docs/master-list/study.md, "The clutter". */
async function pageItem(S, re) {
  const b = (await hm(S, 'buttons', re.source, re.flags)).find((x) => !x.disabled);
  if (b) return b;
  const at = await S.page.evaluate(() => { const n = [...document.querySelectorAll('.st-home__side [data-px-id="pageHeader.more"]')].find((x) => x.getClientRects().length); if (!n) return null; n.scrollIntoView({ block: 'center' }); const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  if (!at) return null;
  await S.page.mouse.click(at.x, at.y); await sleep(400);
  const item = (await S.find('body', re, MENU_ITEMS)).find((x) => !x.disabled);
  if (!item) { await S.page.keyboard.press('Escape'); await sleep(150); }
  return item || null;
}
const REPLAN = '^replan\\s*(…|\\.\\.\\.)?$';
/** Replan… pressed: the preview's words, or null when no dialog came. */
async function openReplan(S) {
  const btn = await pageItem(S, new RegExp(REPLAN, 'i'));
  if (!btn) return { text: null, why: `no "Replan…" control (buttons: ${(await hm(S, 'buttons', '.', '')).map((b) => b.name.slice(0, 20)).slice(0, 16).join(' / ')})` };
  await S.page.mouse.click(btn.x, btn.y);
  const open = await until(() => S.formOpen(), 6000, 150);
  if (!open) return { text: null, why: `"${btn.name}" was pressed and no dialog came up` };
  await sleep(700);
  return { text: flat(await S.seen('dialog')), button: btn.name };
}
async function confirmReplan(S) {
  const yes = (await S.find('dialog', /^(replan|apply|move|confirm|ok)\b/i, 'button')).find((h) => !h.disabled);
  if (!yes) return null;
  await S.click(yes);
  await until(async () => !(await S.formOpen()), 6000, 150);
  await sleep(700);
  return yes.name;
}
async function pressUndo(S) {
  const u = await until(async () => (await S.find('body', /^undo\b/i, 'button, [role="button"]')).find((h) => !h.disabled), 1500, 200) || (await pageItem(S, /^undo last\b/i));
  if (!u) return null;
  await S.click(u);
  await sleep(900);
  if (await S.formOpen()) { const yes = (await S.find('dialog', /^(undo|ok|yes|confirm)\b/i, 'button')).find((h) => !h.disabled); if (yes) { await S.click(yes); await sleep(500); } }
  return u.name;
}

// ── The runs ─────────────────────────────────────────────────────────────────
const PHASES = [];
const phase = (n, title, checks, fn) => PHASES.push({ n, title, checks, fn });
async function check(c, id, fn) {
  try { const [ok, got] = await fn(); c(id, ok, got); } catch (err) { c(id, false, `stopped: ${String((err && err.message) || err).split('\n')[0].slice(0, 300)}`); }
}
// Checks that hold on the app as it was: kept behaviour, not new (see the header).
const KEPT = new Set(['N2', 'N3', 'N6', 'N10', 'N16', 'O3']);
const ZEBRA = 'Zebra drill'; const QUOKKA = 'Quokka review'; const HIPPO = 'Hippo marathon'; const BREAK = 'Okapi trip';
const K = { zebra: [fold(ZEBRA)], quokka: [fold(QUOKKA)], hippo: [fold(HIPPO)] };

phase(1, 'Plan on a plan in the record: the weeks, the days, adding, moving, hours, day off, breaks, a paper on a day, Replan… and Undo, the keys, a restart (A to K, R, Z)', {
  '0.1': 'ground: the app made the subject and Study\'s record holds its five papers; no plan page is in the canvas',
  '0.2': 'ground: the plan written into Study\'s record with the app closed is the one Home shows (today\'s reading, with its tick), and Planner is off',
  A1: 'study.openPlan puts Plan in front, in Study\'s editor: the weeks of the plan as a list, "Week 1" to "Week 8"',
  A2: 'from Home, the control named "Plan" pressed shows the same list of weeks',
  A3: 'Plan names the plan\'s phases (First Pass, Problem Drill) and says the exam\'s day in words',
  A4: 'this week open is seven days, Monday to Sunday, each a control named with its weekday and date; each says its hours (2 h, Saturday 3 h) or that it is off (Sunday); today is marked as today and no other day is',
  A5: 'a day pressed lists its tasks: today shows today\'s reading; next week\'s Tuesday shows Clark\'s reading and not today\'s',
  A6: 'next week\'s row says its hours (13 h), and nothing of hours to spare',
  // Home drawn again 2026-12-31 (docs/master-list/study.md, "The clutter"): the hours to spare are Plan's, Replan… is in Home's More Actions.
  H1: 'Home says nothing of the hours to spare, nor explains how a task is moved; Replan… is in its More Actions',
  H2: 'a task of 1200 minutes added to today on Home is in the record; Home\'s words stay as short; the task is removed from its menu',
  H3: 'today\'s reading dragged on Home onto another day of the strip: the record has it on that day, his and pinned (placed_by user, pinned 1), and Home shows it there, not on today',
  B1: 'Add Task on next week\'s Friday in Plan ("Zebra drill", 360 min): it is listed on that day; the record has it there, his and pinned, with its minutes',
  B2: 'the hours of the week stay as the days have them (13 h): the work on it is not weighed against them',
  C1: 'a task moved from its menu ("Move to…") to next week\'s Saturday: the record has it there, his and pinned; Plan lists it on Saturday and no longer on Tuesday',
  C2: 'a task dragged with the mouse onto next week\'s Friday: the record has it there, his and pinned; Plan lists it on Friday',
  C3: 'a task moved to another day by the keys alone (its menu, "Move to…", the day): the record has it there, his and pinned',
  C4: 'nothing else moved: every task he did not act on is on the day it was on',
  D1: 'next week\'s Friday set to 5 hours: the record has the day as his (st_plan_days: 5 h, pinned); the day says 5 h; the week\'s hours follow',
  D2: 'next week\'s Saturday marked Day Off: the record has it off and pinned; the day says off; its task stays on it; the week\'s hours follow',
  D3: 'Day Off used again: the day has its 3 h back; the week\'s hours follow',
  D4: 'none of that moved a task by itself',
  E1: 'Add Break… "Okapi trip", next week\'s Monday to Wednesday, with Planner off: the record has the break; the three days say off and the break is named on Plan; Study\'s tasks on those days (Venter\'s and Goldfarb\'s readings) went, each to a day with hours that the dialog had named, still Study\'s; none of his and nothing else moved; none of Study\'s is left on the break; one Undo puts the break and the tasks back (the break is then added again); the week\'s line follows',
  E2: 'a break that ends before it starts is refused in words and nothing is added',
  F1: 'a paper put on a day (Goldfarb (2010) on the Thursday of week 4): the record has the paper on the day, pinned, and a task of that paper on it, his and pinned; the day names the paper',
  K1: 'every control on Plan has a name a screen reader reads; no label is in capitals; "Add Task" is on the day, and "Replan…", "Add Break…" and "Plan Settings…" in More Actions',
  K2: 'by the keys alone: Tab reaches the weeks and the days of Plan, the arrows (or Tab) go from day to day, Enter shows the day the focus is on; the focus is shown at each stop',
  G1: 'Replan… opens a preview that names each task that would move with the day it is on; nothing has changed while it is open; cancelled, nothing changed and nothing is kept for Undo',
  K3: 'the preview keeps Tab inside it and Escape closes it',
  G2: 'Replan… confirmed: only tasks Study placed, not pinned, not ticked and not in the past moved; none of them is left on a day without hours; each is on a day with hours from today to the day before the exam and is still Study\'s; no task was added or dropped; the preview had named each with the day it went to; Undo is kept (st_plan_undo)',
  G3: 'Undo puts every task back exactly: its day, order, who placed it, its pin',
  G4: 'Replan… confirmed again, the app closed and opened: Undo is still offered on Plan and still puts every task back exactly',
  R1: 'after the app is closed and opened everything he placed is as he left it: the record (tasks, days he set, the break) and Plan (Friday 5 h, the break\'s days off, his tasks on their days)',
  R2: 'Study turned off: its commands are gone and Plan with them; turned on: Plan opens as he left it',
  E3: 'the break removed: the record has none; its days have their hours again; no task moved by itself',
  Z1: 'nothing Plan did touched the canvas: no page or database was made, put in the Trash or deleted',
  Y1: 'Plan marks today with aria-current="date" in this week\'s strip, and no other day',
  Y3: 'the week holding today is said to be this week ("this week" in its row or its name)',
  Q2: 'a week\'s row says each fact once: closed, it names no paper (its days do)',
  Q3: 'this week\'s row says done of planned hours ("0 of 13 h"), as the record gives them',
  Q1: 'each week\'s row names its phases (First Pass in weeks 1 to 4, Problem Drill in 5 to 8), with no heading over them, and the exam in its week',
  Y2: 'in a narrow pane (the editor about 500 px wide), today\'s day is on screen whole and still marked by sight (its look differs from the day beside it, or "today" is seen on it)',
  V1: 'Plan has the views as one set (a tab list, radio group, group, toolbar or navigation holding Home and Plan), Plan marked as the current one, Home not',
  V2: 'Home has the same set, Home marked as the current one, Plan not',
  V3: 'by the keys alone from Home: Tab reaches the views with the focus shown, the arrows (or Tab) reach Plan, Enter shows Plan, marked current',
  S1: 'a task moved to another day (Move to…) is said in words, naming the day, in a live region that was there before',
  // His word of 2026-12-31, of these rows: "I kind aliked this, without the yours thing". (They are pinned in the record as before.)
  M1: 'on Plan a task he moved is a row like Study\'s: neither its look nor its name says whose it is',
  M3: 'on Plan a day whose hours he set and a day he put a paper on are told apart by sight and in their spoken names; a day of Study\'s is not',
  K4: 'the day\'s menu has "Change Hours…", "Choose Paper…" and "Day Off", in title case, and none of them is written on Plan',
  E4: 'Add Break… takes its first and last day in the kit\'s date field, set by its own route (the month, the date typed there): each then says its date',
  E5: 'Add Break…, its days set and before Add, names in its dialog each of Study\'s tasks on the break\'s days (Venter\'s and Goldfarb\'s readings) with a day with hours it would go to, and nothing has moved yet',
  S2: 'a replan is said in words in a live region that was there before',
  S3: 'an Undo of the replan is said in words in a live region that was there before',
  S4: 'the break removed is said in words in a live region that was there before',
  E6: 'the break removed is offered as Undo, and Undo puts it back as it was',
  X1: 'a task dragged onto the exam day stays where it was, and the refusal is said in words',
}, async (S, c, ctx) => {
  const ws = S.workspace;
  const B = (await S.today()).date;
  if (B !== ctx.day) throw new Error(`today is ${B} in the app and the plan was written for ${ctx.day}: run it again`);
  const P = { planId: ctx.seed.planId, start: ctx.seed.start, exam: ctx.seed.exam, M: 8, today: B };
  const W = ctx.seed.W; const W1 = addDays(W, 7); const W2 = addDays(W, 14);
  const ids = ctx.seed.ids;
  const D = { mon: W1, tue: addDays(W1, 1), wed: addDays(W1, 2), thu: addDays(W1, 3), fri: addDays(W1, 4), sat: addDays(W1, 5), pin: addDays(W2, 3) };
  const plan = () => recPlans(ws).find((p) => Number(p.id) === P.planId);
  const tasks = () => recTasks(ws, P.planId);
  const byId = (id) => tasks().find((t) => t.id === id) || null;
  const mine = (t) => !!t && t.placed_by === 'user' && t.pinned === 1;
  // Where every task is meant to be: the seed, then each thing the probe did itself.
  const placed = new Map(tasks().map((t) => [t.id, t.date]));
  const drift = () => tasks().filter((t) => placed.has(t.id) && placed.get(t.id) !== t.date).map((t) => `${t.title}: ${placed.get(t.id)} -> ${t.date}`);
  const settle = (...list) => { for (const id of list) { const t = byId(id); if (t) placed.set(t.id, t.date); } };
  const canvasBefore = canvasState(ws);
  const kToday = SEED.today.keys;

  await check(c, '0.1', async () => {
    const papers = recPapers(ws).map((p) => p.name);
    const planPages = coreAll(ws, 'SELECT COUNT(*) AS n FROM pages WHERE title = ?', [PLAN])[0]?.n ?? -1;
    return [same(papers, PAPERS.map((p) => p.name)) && planPages === 0, { papers, canvasPagesNamedForThePlan: planPages }];
  });
  await check(c, '0.2', async () => {
    const shown = await openHome(S, [kToday], 15_000);
    const t = await tickOf(S, kToday);
    const planner = await S.hasCommand('planner.getRegistry');
    await S.shot('1-home');
    return [shown && !!t && !t.checked && !planner && tasks().length === Object.keys(SEED).length, { today: B, weekday: weekdayOf(B), zone: S.zone, todaysTask: t ? t.name : 'not on Home', tasksInRecord: tasks().length, plannerOn: planner }];
  });

  // A. Plan is there.
  await check(c, 'A1', async () => {
    const w = await openPlan(S, P.M, 10_000);
    await S.shot('1-plan');
    const got = w || (await hm(S, 'weeks', P.M));
    return [!!w, { active: await hm(S, 'active'), weeks: got.map((x, i) => (x ? x.name.slice(0, 40) : `no "Week ${i + 1}"`)) }];
  });
  await check(c, 'A2', async () => {
    await openHome(S, [kToday], 8000);
    const b = (await hm(S, 'buttons', '^plan$', 'i')).find((x) => !x.disabled) || (await hm(S, 'buttons', '^(open |see |the )*plan\\b(?!\\s*settings)', 'i')).find((x) => !x.disabled && !/new plan/i.test(x.name));
    if (!b) return [false, `no control named "Plan" on Home (buttons: ${(await hm(S, 'buttons', '.', '')).map((x) => x.name.slice(0, 20)).slice(0, 16).join(' / ')})`];
    await S.page.mouse.click(b.x, b.y);
    const w = await onPlan(S, P.M, 8000);
    return [!!w, { pressed: b.name, active: await hm(S, 'active'), weeksNamed: (await hm(S, 'weeks', P.M)).filter(Boolean).length }];
  });
  // Without Plan the checks below are still run: each then fails on what it cannot find.
  let planOpened = !!(await openPlan(S, P.M, 8000));
  await check(c, 'A3', async () => {
    const t = await pageText(S);
    const missing = PHASE_NAMES.filter((n) => !t.toLowerCase().includes(n.toLowerCase()));
    const dated = /\bexam on \d{1,2} [a-z]+/i.exec(t);
    const onIt = !!(await onPlan(S, P.M, 500));   // Home names them too: this is a check of Plan
    return [onIt && missing.length === 0 && !!dated, { planInFront: onIt, phasesNotNamed: missing, examDate: P.exam, said: dated ? dated[0] : 'not in words on Plan' }];
  });
  await check(c, 'A4', async () => {
    const { list, days } = await openWeek(S, P, 2);
    await S.shot('1-plan-week-open');
    const said = (i) => (days[i] ? `${days[i].name} ${days[i].text}` : '');
    const hoursOk = list.map((d, i) => { const h = RULE[d.wd]; return !!days[i] && (h > 0 ? hoursSaidRe(h).test(said(i)) : OFF_WORDS.test(said(i))); });
    const todays = list.filter((d, i) => days[i] && days[i].today).map((d) => d.date);
    const onIt = !!(await onPlan(S, P.M, 500));   // Home has this week's strip too: this is a check of Plan's open week
    return [onIt && days.every(Boolean) && hoursOk.every(Boolean) && same(todays, [B]), { planInFront: onIt, days: list.map((d, i) => (days[i] ? `${d.wd} ${d.d}: "${said(i).slice(0, 50)}"` : `${d.wd} ${d.d}: no control`)), hoursSaid: hoursOk, markedToday: todays, today: B }];
  });
  // Y, Q. Today and this week marked; the phases over their weeks; each week's papers; done of planned. Week 3 is read while it is closed.
  await check(c, 'Y1', async () => {
    const { list, days } = await openWeek(S, P, 2);
    const cur = list.filter((d, i) => days[i] && days[i].current === 'date').map((d) => d.date);
    const onIt = !!(await onPlan(S, P.M, 500));
    return [onIt && same(cur, [B]), { planInFront: onIt, ariaCurrentDate: cur, today: B, days: list.map((d, i) => (days[i] ? `${d.wd} ${d.d}: ${days[i].current || '-'}` : `${d.wd} ${d.d}: no control`)) }];
  });
  await check(c, 'Y3', async () => {
    const t = await weekLine(S, P, 2);
    const w = (await hm(S, 'weeks', P.M))[1];
    const said = /\bthis week\b/i.test(t) || /\bthis week\b/i.test(w ? w.name : '');
    return [said, { weekTwoNamed: w ? w.name : 'no "Week 2"', weekTwoSays: t.slice(0, 220) }];
  });
  await check(c, 'Q2', async () => {
    const w = (await hm(S, 'weeks', P.M))[2];
    if (w && w.expanded === 'true') { await S.page.mouse.click(w.x, w.y); await sleep(400); }
    const row = await weekLine(S, P, 3);
    const days = weekOf(W1).map((d) => d.date);
    const papers = [...new Set(tasks().filter((t) => days.includes(t.date)).map((t) => t.paper_id))].map((id) => recPapers(ws).find((p) => Number(p.id) === id)).filter(Boolean).map((p) => p.name);
    const missing = papers.filter((n) => !fold(row).includes(fold(n.split(/[\s(]/)[0])));
    return [papers.length >= 3 && missing.length === papers.length, { papersOfTheWeek: papers, notNamedInItsRow: missing, row: row.slice(0, 220) }];
  });
  await check(c, 'Q3', async () => {
    const days = weekOf(B).map((d) => d.date);
    const planned = days.reduce((a, d) => a + hoursOn(ws, plan(), d), 0);
    const done = tasks().filter((t) => days.includes(t.date) && t.done_at).reduce((a, t) => a + t.minutes_planned, 0) / 60;
    const t = await weekLine(S, P, 2);
    const re = new RegExp(`(^|[^\\d.])${done}\\s*(?:h|hrs?|hours?)?\\s+of\\s+${planned}\\s*(?:h|hrs?|hours?)\\b`, 'i');
    return [re.test(t), { want: `${done} of ${planned} h`, weekTwoSays: t.slice(0, 220) }];
  });
  await check(c, 'Q1', async () => {
    const said = await S.page.evaluate(() => [...document.querySelectorAll('.st-plan__week:not(.st-plan__break) .st-plan__weekphases')].filter((x) => x.getClientRects().length).map((x) => x.textContent.trim()));
    const ph = recPhases(ws, P.planId);
    const want = said.map((_, i) => { const a = addDays(mondayOf(P.start), i * 7); const b = addDays(a, 6); return [...ph.filter((p) => p.start_date <= b && p.end_date >= a).map((p) => p.name), ...(P.exam >= a && P.exam <= b ? ['Exam on'] : [])]; });
    const heads = (await hm(S, 'headings')).filter((h) => PHASE_NAMES.some((n) => h.includes(n)));
    await S.shot('1-plan-weeks');
    return [said.length === P.M && want.every((w, i) => w.length > 0 && w.every((n) => said[i].includes(n))) && !heads.length, { said, headings: heads }];
  });
  await check(c, 'Y2', async () => {
    const list = weekOf(B);
    const ti = list.findIndex((d) => d.date === B);
    const other = ti + 1 <= 5 ? ti + 1 : ti - 1;
    const third = list.findIndex((d, i) => i !== ti && i !== other && RULE[d.wd] > 0);
    const vp = S.page.viewportSize() || { width: 1440, height: 900 };
    const ed = await S.page.evaluate(() => document.querySelector('[data-part-id="workbench.parts.editor"]').getBoundingClientRect().width);
    await S.page.setViewportSize({ width: Math.max(640, Math.round(vp.width - (ed - 500))), height: vp.height });
    await sleep(900);
    try {
      let { days } = await openWeek(S, P, 2);
      // Another day shown, so that today's mark is not the mark of the day shown.
      if (days[third]) { await S.page.mouse.click(days[third].x, days[third].y); await sleep(500); }
      ({ days } = await openWeek(S, P, 2));
      const look = days[ti] && days[other] ? await hm(S, 'dayLook', ti, other) : null;
      await S.shot('1-plan-narrow');
      return [!!look && look.whole && (look.differs || look.todaySeen), look || 'no control for today or the day beside it'];
    } finally { await S.page.setViewportSize(vp); await sleep(600); }
  });
  await check(c, 'A5', async () => {
    const a = await planShowsOn(S, P, kToday, B);
    const b = await planShowsOn(S, P, SEED.clark.keys, D.tue);
    const stillToday = !!(await tickOf(S, kToday)) && (await hm(S, 'dayGroupOf', kToday, weekOf(B))) !== B;
    await S.shot('1-plan-day-shown');
    return [a.on && b.on && !stillToday, { todaysReadingOnToday: a, clarkOnNextTuesday: b, todaysReadingListedUnderTuesday: stillToday }];
  });
  await check(c, 'A6', async () => {
    await openWeek(S, P, 3);
    const line = await weekLine(S, P, 3);
    const s = await hoursCheck(S, P, ws, 3);
    return [s.ok && hoursSaidRe(WEEK_HOURS).test(line) && near(weekFigures(ws, plan(), W1).spare, 5), { ...s, saysItsHours: hoursSaidRe(WEEK_HOURS).test(line), block: line.slice(0, 200) }];
  });

  // V. Home and Plan, one header with the views as a set.
  await check(c, 'V1', async () => {
    if (!(await openPlan(S, P.M, 8000))) return [false, 'Plan is not in front'];
    const v = await hm(S, 'views');
    return [v.found && v.small && v.plan.current && !v.home.current, v];
  });
  await check(c, 'V2', async () => {
    await openHome(S, [kToday], 8000);
    const v = await hm(S, 'views');
    return [v.found && v.small && v.home.current && !v.plan.current, v];
  });
  await check(c, 'V3', async () => {
    await openHome(S, [kToday], 8000);
    const st = await hm(S, 'start');
    if (!st) return [false, 'no heading on Home to start from'];
    await S.page.mouse.click(st.x, st.y);
    let at = ''; const passed = [];
    for (let k = 0; k < 90 && !at; k++) { await S.page.keyboard.press('Tab'); await sleep(35); at = await hm(S, 'activeView'); if (!at) passed.push((await hm(S, 'activeName')).slice(0, 20)); }
    if (!at) return [false, { viewsReachedByTab: false, passed: passed.slice(-10) }];
    const ring = await hm(S, 'focusRing');
    for (let k = 0; k < 3 && !/^plan$/i.test(at); k++) { await S.page.keyboard.press('ArrowRight'); await sleep(120); at = await hm(S, 'activeView'); }
    if (!/^plan$/i.test(at)) { await S.page.keyboard.press('Tab'); await sleep(100); at = await hm(S, 'activeView'); }
    if (!/^plan$/i.test(at)) return [false, { viewsReachedByTab: true, planReached: false, focusOn: await hm(S, 'activeName') }];
    await S.page.keyboard.press('Enter');
    const w = await onPlan(S, P.M, 6000);
    const v = await hm(S, 'views');
    return [!!w && ring && v.found && v.small && v.plan.current, { planInFront: !!w, focusShown: ring, views: v }];
  });

  // H. Home: spare hours, over, a drag onto the strip.
  await openHome(S, [kToday], 10_000);
  await check(c, 'H1', async () => {
    const t = await pageText(S);
    const items = await homeMore(S);
    return [!/\bto spare\b|\bnot ticked\b|drag a task/i.test(t) && items.includes('Replan…'), { moreActions: items, spare: (spareSaid(t) || { said: 'none' }).said }];
  });
  await check(c, 'H2', async () => {
    const r = await addTask(S, HIPPO, 1200);
    if (!r.ok) return [false, r.why];
    const row = await until(() => recTitled(ws, P.planId, HIPPO)[0] || null, 4000, 150);
    const quiet = !spareSaid(await pageText(S));
    await S.shot('1-home-over');
    const m = await taskMenu(S, K.hippo);
    const rm = m.items.find((i) => /^(remove|delete)\b/i.test(i.name) && !i.disabled);
    if (rm) { await S.click(rm); await sleep(400); } else await S.page.keyboard.press('Escape');
    const gone = await until(() => (recTitled(ws, P.planId, HIPPO).length === 0 ? true : null), 4000, 150);
    return [!!row && row.minutes_planned === 1200 && quiet && !!gone, { minutesInRecord: row ? row.minutes_planned : 'no such task in the record', quiet, removed: !!gone }];
  });
  await check(c, 'H3', async () => {
    const week = weekOf(B);
    const to = addDays(B, 1);
    const i = week.findIndex((d) => d.date === to);
    if (i < 0) return [false, `tomorrow (${to}) is not in this week: today is a Sunday in ${S.zone}`];
    await openHome(S, [kToday], 8000);
    const r = await dragTask(S, kToday, async () => (await hm(S, 'days', week))[i]);
    if (!r.ok) return [false, r.why];
    const rec = await until(() => { const t = byId(ids.today); return t && t.date === to ? t : null; }, 4000, 150);
    const t = byId(ids.today);
    const left = await until(async () => !(await tickOf(S, kToday)), 3000, 150);
    const d = (await hm(S, 'days', week))[i];
    if (d) { await S.page.mouse.click(d.x, d.y); await sleep(500); }
    const there = await until(() => tickOf(S, kToday), 3000, 150);
    await S.shot('1-home-dragged');
    settle(ids.today);
    return [!!rec && mine(t) && !!left && !!there, { how: r.how, onto: r.onto, record: t ? { date: t.date, placed_by: t.placed_by, pinned: t.pinned } : 'gone', want: to, leftToday: !!left, shownOnThatDay: !!there }];
  });

  // B. Add Task on any day.
  planOpened = !!(await openPlan(S, P.M, 8000)) || planOpened;
  let zebraId = 0; let quokkaId = 0;
  await check(c, 'B1', async () => {
    const d = await showDay(S, P, D.fri);
    if (!d) return [false, 'no control for next week\'s Friday'];
    const r = await addTask(S, ZEBRA, 360);
    if (!r.ok) return [false, r.why];
    const t = await until(() => recTitled(ws, P.planId, ZEBRA)[0] || null, 4000, 150);
    const on = await planShowsOn(S, P, K.zebra, D.fri);
    await S.shot('1-plan-added');
    if (t) { zebraId = t.id; placed.set(t.id, t.date); }
    return [!!t && t.date === D.fri && mine(t) && t.minutes_planned === 360 && on.on, { how: r.how, record: t ? { date: t.date, placed_by: t.placed_by, pinned: t.pinned, minutes: t.minutes_planned } : 'no such task in the record', want: D.fri, listed: on }];
  });
  await check(c, 'B2', async () => {
    const s = await hoursCheck(S, P, ws, 3);
    return [s.ok && near(weekFigures(ws, plan(), W1).spare, -1), s];
  });

  // C. Moving a task.
  await check(c, 'C1', async () => {
    const was = await planShowsOn(S, P, SEED.clark.keys, D.tue);
    if (!was.on) return [false, { clarkNotOnTuesdayToBeginWith: was }];
    await hm(S, 'liveMark');
    const r = await menuMove(S, SEED.clark.keys, D.sat);
    if (r.ok) {
      const said = await until(async () => { const s = await hm(S, 'liveSaid'); return s.find((t) => /\bmov(e|ed|es|ing)\b/i.test(t) && (dayMarks(D.sat).some((re) => re.test(t)) || /\bsaturday\b/i.test(t))) || null; }, 3000, 150);
      c('S1', !!said, said || { saidInARegionThatWasThere: await hm(S, 'liveSaid') });
    }
    if (!r.ok) return [false, r.why];
    const rec = await until(() => { const t = byId(ids.clark); return t && t.date === D.sat ? t : null; }, 4000, 150);
    const t = byId(ids.clark);
    const on = await planShowsOn(S, P, SEED.clark.keys, D.sat);
    const off = await planShowsOn(S, P, SEED.clark.keys, D.tue);
    settle(ids.clark);
    return [!!rec && mine(t) && on.on && !off.on, { how: r.how, record: t ? { date: t.date, placed_by: t.placed_by, pinned: t.pinned, carried_from: t.carried_from } : 'gone', want: D.sat, listedOnSaturday: on, listedOnTuesday: off.on }];
  });
  await check(c, 'C2', async () => {
    const was = await planShowsOn(S, P, SEED.brehm.keys, D.thu);
    if (!was.on) return [false, { brehmNotOnThursdayToBeginWith: was }];
    const r = await dragTask(S, SEED.brehm.keys, () => dayCtl(S, P, D.fri));
    if (!r.ok) return [false, r.why];
    const rec = await until(() => { const t = byId(ids.brehm); return t && t.date === D.fri ? t : null; }, 4000, 150);
    const t = byId(ids.brehm);
    const on = await planShowsOn(S, P, SEED.brehm.keys, D.fri);
    await S.shot('1-plan-dragged');
    settle(ids.brehm);
    return [!!rec && mine(t) && on.on, { how: r.how, onto: r.onto, record: t ? { date: t.date, placed_by: t.placed_by, pinned: t.pinned } : 'gone', want: D.fri, listedOnFriday: on }];
  });
  await check(c, 'C3', async () => {
    if (!(await showDay(S, P, D.mon))) return [false, 'no control for next week\'s Monday'];
    const a = await addTask(S, QUOKKA, 60);
    const q = a.ok ? await until(() => recTitled(ws, P.planId, QUOKKA)[0] || null, 4000, 150) : null;
    if (!q || q.date !== D.mon) return [false, a.ok ? { addedOn: q ? q.date : 'not in the record', want: D.mon } : `the task to move could not be added: ${a.why}`];
    quokkaId = q.id; placed.set(q.id, q.date);
    const r = await keyMoveToDay(S, K.quokka, D.tue);
    if (!r.ok) return [false, r.why];
    const rec = await until(() => { const t = byId(quokkaId); return t && t.date === D.tue ? t : null; }, 4000, 150);
    const t = byId(quokkaId);
    settle(quokkaId);
    return [!!rec && mine(t), { how: r.how, record: t ? { date: t.date, placed_by: t.placed_by, pinned: t.pinned } : 'gone', want: D.tue }];
  });
  await check(c, 'M1', async () => {
    const a = await planShowsOn(S, P, SEED.clark.keys, D.sat);
    const his = a.on ? await hm(S, 'whose', SEED.clark.keys) : null;
    const b = await planShowsOn(S, P, SEED.venter.keys, D.mon);
    const st = b.on ? await hm(S, 'whose', SEED.venter.keys) : null;
    if (!his || !st) return [false, { hisListed: a, studysListed: b }];
    return [!mineSaid(his) && !mineSeen(his) && !mineSaid(st) && !mineSeen(st), { his, studys: st }];
  });
  await check(c, 'C4', async () => {
    const d = drift();
    const acted = [ids.today, ids.clark, ids.brehm].map(byId).filter((t) => t && t.placed_by === 'user').length;
    return [d.length === 0 && acted > 0, { movedWithoutHim: d, tasksHePlacedSoFar: acted }];
  });

  // D. A day's hours, a day off.
  await check(c, 'D1', async () => {
    const r = await setDayHours(S, P, D.fri, 5);
    if (!r.ok) return [false, r.why];
    const row = await until(() => { const d = recDays(ws, P.planId).find((x) => x.date === D.fri); return d && Number(d.hours) === 5 ? d : null; }, 4000, 150);
    const d = await until(async () => { const x = await dayCtl(S, P, D.fri); return x && hoursSaidRe(5).test(`${x.name} ${x.text}`) ? x : null; }, 4000, 200);
    const s = await hoursCheck(S, P, ws, 3);
    await S.shot('1-plan-hours');
    return [!!row && Number(row.pinned) === 1 && !Number(row.off) && !!d && s.ok, { how: r.how, record: row || recDays(ws, P.planId), daySays: d ? d.name.slice(0, 60) : ((await dayCtl(S, P, D.fri)) || { name: 'no control' }).name.slice(0, 60), line: s }];
  });
  await check(c, 'K4', async () => {
    const a = await dayAction(S, P, D.sat, /^day off\b/i);
    const items = await S.page.evaluate(() => [...document.querySelectorAll('.context-menu [role^="menuitem"]')].map((x) => x.textContent.trim()));
    await S.page.keyboard.press('Escape'); await sleep(150);
    const onPage = (await Promise.all(['Day Off', 'Change Hours', 'Choose Paper'].map((w) => hm(S, 'ownWords', w)))).reduce((x, y) => x + y, 0);
    return [!!a.hit && same(items, ['Change Hours…', 'Choose Paper…', 'Day Off']) && onPage === 0, { how: a.how, items, writtenOnPlan: onPage }];
  });
  await check(c, 'D2', async () => {
    const r = await pressDayAction(S, P, D.sat, /^day off\b/i);
    if (!r.ok) return [false, `no "Day Off" control for the day: ${r.why}`];
    const row = await until(() => { const d = recDays(ws, P.planId).find((x) => x.date === D.sat); return d && Number(d.off) === 1 ? d : null; }, 4000, 150);
    const d = await until(async () => { const x = await dayCtl(S, P, D.sat); return x && OFF_WORDS.test(`${x.name} ${x.text}`) && !hoursSaidRe(3).test(`${x.name} ${x.text}`) ? x : null; }, 4000, 200);
    const clark = byId(ids.clark);
    const s = await hoursCheck(S, P, ws, 3);
    await S.shot('1-plan-day-off');
    return [!!row && Number(row.pinned) === 1 && !!d && !!clark && clark.date === D.sat && s.ok, { how: r.how, record: row || recDays(ws, P.planId), daySays: d ? d.name.slice(0, 60) : ((await dayCtl(S, P, D.sat)) || { name: 'no control' }).name.slice(0, 60), itsTaskStillOn: clark ? clark.date : 'gone', line: s }];
  });
  await check(c, 'D3', async () => {
    const isOff = () => recDays(ws, P.planId).some((x) => x.date === D.sat && Number(x.off) === 1);
    if (!isOff()) return [false, 'the day is not off to begin with (D2)'];
    let r = await pressDayAction(S, P, D.sat, /^(study day|day on|not off|undo day off|remove day off)\b/i);
    if (!r.ok || isOff()) { await sleep(300); if (isOff()) r = await pressDayAction(S, P, D.sat, /^day off\b/i); }
    const back = await until(() => (!isOff() && hoursOn(ws, plan(), D.sat) === 3 ? true : null), 4000, 150);
    const d = await until(async () => { const x = await dayCtl(S, P, D.sat); return x && hoursSaidRe(3).test(`${x.name} ${x.text}`) ? x : null; }, 4000, 200);
    const s = await hoursCheck(S, P, ws, 3);
    return [r.ok && !!back && !!d && s.ok, { how: r.ok ? r.how : r.why, record: recDays(ws, P.planId).filter((x) => x.date === D.sat), daySays: d ? d.name.slice(0, 60) : ((await dayCtl(S, P, D.sat)) || { name: 'no control' }).name.slice(0, 60), line: s }];
  });
  await check(c, 'D4', async () => {
    const d = drift();
    return [d.length === 0 && recDays(ws, P.planId).length > 0, { movedWithoutHim: d, daysHeSet: recDays(ws, P.planId).length }];
  });

  // E. Breaks.
  await check(c, 'E1', async () => {
    const snap = tasks();
    const snapById = new Map(snap.map((t) => [t.id, t]));
    const inBreak = (d) => d >= D.mon && d <= D.wed;
    // What must go: Study's tasks on the break's days, not his, not ticked (Venter's and Goldfarb's readings).
    const toGo = snap.filter((t) => inBreak(t.date) && t.placed_by === 'study' && t.pinned === 0 && !t.done_at);
    const paperWordOf = (t) => { const p = recPapers(ws).find((x) => Number(x.id) === t.paper_id); return p ? fold(p.name.split(/[\s(,]/)[0]) : fold(t.title); };
    const r = await addBreak(S, { name: BREAK, start: D.mon, end: D.wed }, async () => ({ dialog: await S.formOpen(), text: flat(await S.seen('form')), untouched: same(placedOf(tasks()), placedOf(snap)) }));
    // E4: its days set in the kit's date field. E5: before Add, it names each task that would go, with a day it would go to, and nothing has moved.
    c('E4', r.ok && r.dates.length === 2 && r.dates.every((x) => x.kit && x.ok), r.ok ? r.dates : r.why);
    const t = r.ok && r.seenBefore ? r.seenBefore.text : '';
    if (r.ok) {
      const pl = plan();
      const elsewhere = [];
      for (let d = B; d < P.exam; d = addDays(d, 1)) if (!inBreak(d) && hoursOn(ws, pl, d) > 0) elsewhere.push(d);
      const goesTo = elsewhere.filter((d) => dayMarks(d).some((re) => re.test(t)));
      const unnamed = toGo.filter((x) => !fold(t).includes(paperWordOf(x))).map((x) => x.title);
      c('E5', !!r.seenBefore && r.seenBefore.dialog && toGo.length > 0 && !unnamed.length && goesTo.length > 0 && r.seenBefore.untouched, { inADialog: r.seenBefore ? r.seenBefore.dialog : false, mustGo: toGo.map((x) => x.title), notNamed: unnamed, daysItWouldGoTo: goesTo, nothingMovedYet: r.seenBefore ? r.seenBefore.untouched : 'not read', dialogSays: t.slice(0, 300) });
    }
    if (!r.ok) return [false, r.why];
    const row = await until(() => recBreaks(ws, P.planId).find((b) => b.start_date === D.mon && b.end_date === D.wed) || null, 5000, 150);
    if (await S.formOpen()) { await S.page.keyboard.press('Escape'); await sleep(200); }
    await until(() => (toGo.every((x) => { const n = byId(x.id); return n && !inBreak(n.date); }) ? true : null), 5000, 200);
    await sleep(400);
    const now = tasks();
    const pl = plan();
    // Exactly those went, each to a day with hours that the dialog named, still Study's; nothing else moved.
    const went = toGo.map((x) => { const n = now.find((y) => y.id === x.id); return { task: x.title, from: x.date, to: n ? n.date : 'gone', ok: !!n && !inBreak(n.date) && n.date >= B && n.date < P.exam && hoursOn(ws, pl, n.date) > 0 && n.placed_by === 'study' && n.pinned === 0 && dayMarks(n.date).some((re) => re.test(t)) }; });
    const others = now.filter((x) => !toGo.some((y) => y.id === x.id) && snapById.has(x.id) && !same(placedOf([x]), placedOf([snapById.get(x.id)]))).map((x) => `${x.title}: ${snapById.get(x.id).date} -> ${x.date}`);
    const leftOnBreak = now.filter((x) => inBreak(x.date) && x.placed_by === 'study' && x.pinned === 0 && !x.done_at).map((x) => x.title);
    const sameIds = same(now.map((x) => x.id), snap.map((x) => x.id));
    // One Undo puts the break and the tasks back; the break is then added again for what follows.
    let undo = { pressed: 'not tried' };
    if (row) {
      const u = await pressUndo(S);
      const back = u ? await until(() => (!recBreaks(ws, P.planId).some((b) => b.name === BREAK) && same(placedOf(tasks()), placedOf(snap)) ? true : null), 5000, 200) : null;
      undo = { pressed: u || 'no "Undo" offered after the break was added', breakAndTasksBack: !!back, breaksNow: recBreaks(ws, P.planId).length };
      if (!recBreaks(ws, P.planId).some((b) => b.name === BREAK)) {
        const again = await addBreak(S, { name: BREAK, start: D.mon, end: D.wed });
        if (!again.ok) throw new Error(`the break could not be added again after its Undo: ${again.why}`);
        await until(() => recBreaks(ws, P.planId).find((b) => b.start_date === D.mon && b.end_date === D.wed) || null, 5000, 150);
        if (await S.formOpen()) { await S.page.keyboard.press('Escape'); await sleep(200); }
        await sleep(800);
      }
      undo.ok = !!u && !!back;
    }
    // Where the break sent them is where they are meant to be from here on.
    settle(...toGo.map((x) => x.id));
    const { list, days } = await openWeek(S, P, 3);
    const offNow = await until(async () => { const x = (await openWeek(S, P, 3)).days; return [0, 1, 2].every((i) => x[i] && OFF_WORDS.test(`${x[i].name} ${x[i].text}`) && !hoursSaidRe(2).test(`${x[i].name} ${x[i].text}`)) ? true : null; }, 4000, 250);
    const named = fold(await pageText(S)).includes(fold(BREAK)) || (await openWeek(S, P, 3)).days.some((x) => x && fold(`${x.name} ${x.text}`).includes(fold(BREAK)));
    const s = await hoursCheck(S, P, ws, 3);
    const d = drift();
    await S.shot('1-plan-break');
    const ok = !!row && row.source === 'user' && !!offNow && named && s.ok && toGo.length > 0 && went.every((x) => x.ok) && !others.length && !leftOnBreak.length && sameIds && d.length === 0 && !!undo.ok;
    return [ok, { how: r.how, record: row || recBreaks(ws, P.planId), daysSay: list.slice(0, 3).map((x, i) => (days[i] ? days[i].name.slice(0, 40) : 'no control')), breakNamedOnPlan: named, line: s, studysTasksWent: went, otherTasksMoved: others, studysLeftOnTheBreak: leftOnBreak, sameTasks: sameIds, undo, movedWithoutHimAfterAddingAgain: d }];
  });
  await check(c, 'E2', async () => {
    const before = recBreaks(ws, P.planId).length;
    const r = await addBreak(S, { name: 'Backwards', start: addDays(W2, 2), end: W2 });
    if (!r.ok) return [false, r.why];
    await sleep(600);
    const ref = await S.refusal();
    const words = /\b(before|after|earlier|later)\b/i.test(ref.text) && /\b(start|end|first|last|begin)/i.test(ref.text);
    const after = recBreaks(ws, P.planId).length;
    await S.shot('1-break-refused');
    if (await S.formOpen()) { await S.page.keyboard.press('Escape'); await sleep(250); } else { const cancel = (await hm(S, 'buttons', '^cancel$', 'i'))[0]; if (cancel) { await S.page.mouse.click(cancel.x, cancel.y); await sleep(250); } }
    return [after === before && (ref.alerts.length > 0 || ref.invalid > 0 || words), { breaksBefore: before, breaksAfter: after, alerts: ref.alerts, fieldsMarkedWrong: ref.invalid, saysWhy: words }];
  });

  // F. A paper put on a day.
  const goldfarb = recPapers(ws).find((p) => p.name === PAPERS[3].name);
  await check(c, 'F1', async () => {
    if (!(await openPlan(S, P.M, 6000))) return [false, 'Plan is not in front'];
    const a = await dayAction(S, P, D.pin, /^(pin|put|set|choose|change|add)\b.*\bpaper\b|^paper\b/i);
    if (!a.hit) return [false, `no control to put a paper on the day: ${a.how}`];
    await S.click(a.hit); await sleep(500);
    const pick = await until(async () => (await S.find('body', /goldfarb/i, `${MENU_ITEMS}, [role="dialog"] button, [role="dialog"] [role="radio"]`)).find((h) => !h.disabled), 4000, 150);
    if (!pick) { await S.page.keyboard.press('Escape'); return [false, `"${a.hit.name}" gave no list naming Goldfarb (2010)`]; }
    await S.click(pick); await sleep(500);
    if (await S.formOpen()) { const ok = (await S.find('dialog', /^(ok|pin|put|set|done|save|confirm)\b/i, 'button')).find((h) => !h.disabled); if (ok) { await S.click(ok); await sleep(400); } }
    const row = await until(() => recDays(ws, P.planId).find((x) => x.date === D.pin && Number(x.paper_id) === Number(goldfarb.id)) || null, 5000, 150);
    const its = tasks().filter((t) => t.date === D.pin && t.paper_id === Number(goldfarb.id) && !t.done_at);
    const d = await until(async () => { const x = await dayCtl(S, P, D.pin); return x && fold(`${x.name} ${x.text}`).includes('goldfarb') ? x : null; }, 4000, 200);
    await S.shot('1-plan-paper-pinned');
    // The paper's work now on the day is his: it is where he put it.
    for (const t of tasks().filter((x) => x.paper_id === Number(goldfarb.id))) placed.set(t.id, t.date);
    for (const t of tasks()) if (!placed.has(t.id)) placed.set(t.id, t.date);
    return [!!row && Number(row.pinned) === 1 && its.length > 0 && its.every(mine) && !!d, { how: `"${a.hit.name}" ${a.how}, "${pick.name}"`, record: row || recDays(ws, P.planId).filter((x) => x.date === D.pin), itsTasks: its.map((t) => ({ title: t.title, placed_by: t.placed_by, pinned: t.pinned })), dayNamesThePaper: !!d }];
  });

  await check(c, 'M3', async () => {
    const at = async (date) => {
      const n = weekNo(P, date); const list = weekOf(date);
      await openWeek(S, P, n);
      const days = await hm(S, 'days', list, n, P.M);
      const i = list.findIndex((d) => d.date === date);
      return days[i] ? hm(S, 'dayWhose', i) : null;
    };
    const fri = await at(D.fri); const thu = await at(D.thu);
    const pin = await at(D.pin); const plain = await at(addDays(D.pin, 1));
    const his = (w) => !!w && HIS.test(w.spoken) && (HIS.test(w.seen) || w.icons.some((t) => HIS.test(t)));
    const studys = (w) => !!w && !HIS.test(w.spoken) && !HIS.test(w.seen) && !w.icons.some((t) => HIS.test(t));
    return [his(fri) && his(pin) && studys(thu) && studys(plain), { hoursHeSet: fri, paperHePut: pin, dayNotHis: thu, dayNotHis2: plain }];
  });

  // K. Names, copy, the keys.
  planOpened = !!(await openPlan(S, P.M, 8000)) || planOpened;
  await check(c, 'K1', async () => {
    await showDay(S, P, D.fri);
    const un = await hm(S, 'unnamed');
    const caps = await hm(S, 'uppercase');
    const names = (await hm(S, 'buttons', '.', '')).map((b) => b.name);
    names.push(...(await homeMore(S)));
    const fixed = ['Add Task', 'Replan…', 'Add Break…', 'Plan Settings…'];
    const missing = fixed.filter((f) => !names.includes(f));
    return [un.length === 0 && caps.length === 0 && missing.length === 0, { unnamed: un, inCapitals: caps, actionsNotNamedSo: missing, near: names.filter((n) => /replan|add (a )?(task|break)/i.test(n)).slice(0, 6) }];
  });
  await check(c, 'K2', async () => {
    const list = weekOf(D.mon);
    await openWeek(S, P, 3);
    const st = await hm(S, 'start');
    if (!st) return [false, 'no heading on Plan to start from'];
    await S.page.mouse.click(st.x, st.y);
    const rings = []; const stops = [];
    let weekStop = false; let at = -1;
    for (let k = 0; k < 160 && at < 0; k++) {
      await S.page.keyboard.press('Tab'); await sleep(35);
      const wk = await hm(S, 'activeWeek', P.M);
      if (wk) { weekStop = true; rings.push(await hm(S, 'focusRing')); stops.push(`Week ${wk}`); }
      at = await hm(S, 'activeDay', list);
    }
    if (at < 0) return [false, { reachedAWeekByTab: weekStop, reachedADayOfNextWeekByTab: false, lastStop: await hm(S, 'activeName') }];
    rings.push(await hm(S, 'focusRing')); stops.push(`${list[at].wd} ${list[at].d}`);
    const to = at < 6 ? at + 1 : at - 1;
    await S.page.keyboard.press(to > at ? 'ArrowRight' : 'ArrowLeft'); await sleep(120);
    let now = await hm(S, 'activeDay', list);
    let how = 'the arrows';
    if (now !== to) { await S.page.keyboard.press(to > at ? 'Tab' : 'Shift+Tab'); await sleep(120); now = await hm(S, 'activeDay', list); how = 'Tab'; }
    if (now !== to) return [false, { reachedDay: stops[stops.length - 1], nextDayByArrowOrTab: false, focusNowOn: await hm(S, 'activeName') }];
    rings.push(await hm(S, 'focusRing')); stops.push(`${list[to].wd} ${list[to].d}`);
    await S.page.keyboard.press('Enter'); await sleep(500);
    if ((await S.find('body', /./, '[role="menuitem"]')).length) { await S.page.keyboard.press('Escape'); await sleep(150); }
    const d = (await hm(S, 'days', list, 3, P.M))[to];
    const tasksOfDay = tasks().filter((t) => t.date === list[to].date);
    const shows = !!d && (d.marked || tasksOfDay.length === 0 || !!(await hm(S, 'dayGroupOf', [fold(tasksOfDay[0].title)], list)));
    return [weekStop && rings.every(Boolean) && shows, { stops, focusShownAtEach: rings, dayToDayBy: how, enterShowedTheDay: shows }];
  });

  // G. Replan… and Undo. Add Break sends its own tasks away, so a day off holding a task of Study's gives the replan one to move:
  // Monday of week 4, with Study's notes on Venter (a day off moves nothing by itself, D2).
  planOpened = !!(await openPlan(S, P.M, 8000)) || planOpened;
  {
    const notesDay = addDays(W, 14);
    const off = await pressDayAction(S, P, notesDay, /^day off\b/i);
    if (!off.ok) console.log(`   note: Monday of week 4 could not be taken off before G: ${off.why}`);
    await until(() => (recDays(ws, P.planId).some((x) => x.date === notesDay && Number(x.off) === 1) ? true : null), 4000, 150);
    await openPlan(S, P.M, 8000);
  }
  const movable = (t) => t.placed_by === 'study' && t.pinned === 0 && !t.done_at && t.date >= B;
  const before = tasks();
  const beforeById = new Map(before.map((t) => [t.id, t]));
  const stuck = before.filter((t) => movable(t) && hoursOn(ws, plan(), t.date) === 0);
  const paperWord = (t) => { const p = recPapers(ws).find((x) => Number(x.id) === t.paper_id); return p ? fold(p.name.split(/[\s(,]/)[0]) : fold(t.title); };
  let preview = '';
  await check(c, 'G1', async () => {
    if (!stuck.length) return [false, 'no task Study placed sits on a day without hours (Monday of week 4 taken off, with Study\'s notes on Venter), so there is nothing a replan must move'];
    // What is kept for Undo before the preview (the break E1 added again keeps one): a cancelled replan must leave it as it was.
    const undoBefore = JSON.stringify(recUndo(ws, P.planId));
    const r = await openReplan(S);
    if (r.text === null) return [false, r.why];
    preview = r.text;
    await S.shot('1-replan-preview');
    const named = stuck.map((t) => ({ task: t.title, named: fold(preview).includes(paperWord(t)), fromDaySaid: dayMarks(t.date).some((re) => re.test(preview)) }));
    const untouched = same(placedOf(tasks()), placedOf(before));
    // K3 is read here, with the preview open.
    const inside = [];
    for (let k = 0; k < 12; k++) { await S.page.keyboard.press('Tab'); await sleep(40); inside.push(await S.page.evaluate(() => window.__ap.focusInDialog())); }
    await S.page.keyboard.press('Escape');
    const closed = await until(async () => !(await S.formOpen()), 3000, 100);
    c('K3', inside.every(Boolean) && !!closed, { tabStayedInside: inside.every(Boolean), escapeClosedIt: !!closed });
    if (!closed) { const cancel = (await S.find('dialog', /^cancel$/i, 'button'))[0]; if (cancel) await S.click(cancel); await until(async () => !(await S.formOpen()), 3000, 100); }
    await sleep(500);
    const after = same(placedOf(tasks()), placedOf(before));
    const undoAfter = JSON.stringify(recUndo(ws, P.planId));
    return [named.every((n) => n.named && n.fromDaySaid) && untouched && after && undoAfter === undoBefore, { opened: r.button, mustMove: named, unchangedWhileOpen: untouched, unchangedAfterCancel: after, keptForUndoUnchangedByTheCancel: undoAfter === undoBefore, undoBefore, undoAfter, preview: preview.slice(0, 260) }];
  });
  let afterFirst = null;
  const replanNow = async () => { const r = await openReplan(S); if (r.text === null) return { ok: false, why: r.why }; const yes = await confirmReplan(S); if (!yes) { await S.page.keyboard.press('Escape'); return { ok: false, why: `the preview has no button to confirm (Replan, Apply, Move, Confirm or OK): ${r.text.slice(0, 160)}` }; } return { ok: true, text: r.text, pressed: yes }; };
  await check(c, 'G2', async () => {
    await hm(S, 'liveMark');
    const r = await replanNow();
    if (!r.ok) return [false, r.why];
    {
      const said = await until(async () => (await hm(S, 'liveSaid')).find((t) => /\b(moved|replann?ed)\b/i.test(t)) || null, 3000, 150);
      c('S2', !!said, said || { saidInARegionThatWasThere: await hm(S, 'liveSaid') });
    }
    await until(() => (same(placedOf(tasks()), placedOf(before)) ? null : true), 5000, 200);
    await sleep(600);
    const now = tasks(); afterFirst = now;
    const pl = plan();
    const moved = now.filter((t) => beforeById.has(t.id) && beforeById.get(t.id).date !== t.date);
    const sameIds = same(now.map((t) => t.id), before.map((t) => t.id));
    const wrongly = moved.filter((t) => !movable(beforeById.get(t.id))).map((t) => `${t.title}: ${beforeById.get(t.id).date} -> ${t.date}`);
    const guarded = now.filter((t) => beforeById.has(t.id) && !movable(beforeById.get(t.id)) && !same(placedOf([t]), placedOf([beforeById.get(t.id)]))).map((t) => t.title);
    const leftStuck = now.filter((t) => movable(t) && hoursOn(ws, pl, t.date) === 0).map((t) => `${t.title} on ${t.date}`);
    const badDay = moved.filter((t) => !(t.date >= B && t.date < P.exam && hoursOn(ws, pl, t.date) > 0)).map((t) => `${t.title} to ${t.date}`);
    const notStudys = moved.filter((t) => t.placed_by !== 'study' || t.pinned !== 0).map((t) => t.title);
    const unnamed = moved.filter((t) => !(fold(r.text).includes(paperWord(t)) && dayMarks(t.date).some((re) => re.test(r.text)))).map((t) => `${t.title} -> ${t.date}`);
    const kept = recUndo(ws, P.planId).length;
    await S.shot('1-replanned');
    const ok = moved.length > 0 && stuck.every((s) => moved.some((t) => t.id === s.id)) && sameIds && !wrongly.length && !guarded.length && !leftStuck.length && !badDay.length && !notStudys.length && !unnamed.length && kept === 1;
    return [ok, { pressed: r.pressed, moved: moved.map((t) => `${t.title}: ${beforeById.get(t.id).date} -> ${t.date}`), movedThatMustNot: wrongly, pinnedDoneOrPastChanged: guarded, leftOnADayWithoutHours: leftStuck, putOnADayWithoutHoursOrOutsideThePlan: badDay, noLongerStudys: notStudys, sameTasksAsBefore: sameIds, notNamedInThePreviewWithTheirNewDay: unnamed, keptForUndo: kept }];
  });
  await check(c, 'G3', async () => {
    if (same(placedOf(tasks()), placedOf(before))) return [false, 'the replan changed nothing (G2), so there is nothing to undo'];
    await hm(S, 'liveMark');
    const u = await pressUndo(S);
    if (!u) return [false, 'no "Undo" button after the replan, on Plan or in a notice'];
    const back = await until(() => (same(placedOf(tasks()), placedOf(before)) ? true : null), 5000, 200);
    {
      const said = await until(async () => (await hm(S, 'liveSaid')).find((t) => /\b(undone|undid|put back|back where|moved back|restored|undo)\b/i.test(t)) || null, 3000, 150);
      c('S3', !!said, said || { saidInARegionThatWasThere: await hm(S, 'liveSaid') });
    }
    const diff = tasks().filter((t) => !same(placedOf([t]), placedOf([beforeById.get(t.id) || {}]))).map((t) => `${t.title}: ${t.date}`);
    return [!!back, { pressed: u, everyTaskBack: !!back, notBack: diff }];
  });
  await check(c, 'G4', async () => {
    if (!same(placedOf(tasks()), placedOf(before))) return [false, 'the plan is not as it was before the first replan (G3)'];
    const r = await replanNow();
    if (!r.ok) return [false, r.why];
    await until(() => (same(placedOf(tasks()), placedOf(before)) ? null : true), 5000, 200);
    await sleep(800);
    const replanned = tasks();
    if (same(placedOf(replanned), placedOf(before))) return [false, 'the second replan changed nothing'];
    await restart(S);
    if (!(await openPlan(S, P.M, 15_000))) return [false, 'Plan does not open after the restart'];
    const held = same(placedOf(tasks()), placedOf(replanned));
    const u = await pressUndo(S);
    if (!u) return [false, { replanKeptOverRestart: held, undo: 'no "Undo" button on Plan after the restart', keptForUndo: recUndo(ws, P.planId).length }];
    const back = await until(() => (same(placedOf(tasks()), placedOf(before)) ? true : null), 5000, 200);
    return [held && !!back, { sameAsFirstReplan: afterFirst ? same(placedOf(replanned), placedOf(afterFirst)) : 'the first did not run', replanKeptOverRestart: held, pressed: u, everyTaskBack: !!back }];
  });

  // R. A restart, Study off and on. (The plan stands as before the replans when G3 and G4 held.)
  for (const t of tasks()) placed.set(t.id, t.date);
  const recordNow = () => ({ tasks: placedOf(tasks()), days: recDays(ws, P.planId), breaks: recBreaks(ws, P.planId).map((b) => [b.name, b.start_date, b.end_date]) });
  const planShows = async () => {
    const fri = await dayCtl(S, P, D.fri);
    const wk = (await openWeek(S, P, 3)).days;
    const zebra = await planShowsOn(S, P, K.zebra, D.fri);
    const clark = await planShowsOn(S, P, SEED.clark.keys, D.sat);
    return { friday5h: !!fri && hoursSaidRe(5).test(`${fri.name} ${fri.text}`), breakDaysOff: [0, 1, 2].every((i) => wk[i] && OFF_WORDS.test(`${wk[i].name} ${wk[i].text}`)), zebraOnFriday: zebra.on, clarkOnSaturday: clark.on };
  };
  const shownRight = (s) => s.friday5h && s.breakDaysOff && s.zebraOnFriday && s.clarkOnSaturday;
  await check(c, 'R1', async () => {
    if (!(await openPlan(S, P.M, 8000))) return [false, 'Plan is not in front'];
    const was = recordNow(); const sawBefore = await planShows();
    await restart(S);
    if (!(await openPlan(S, P.M, 15_000))) return [false, 'Plan does not open after the restart'];
    await sleep(800);
    const now = recordNow(); const saw = await planShows();
    await S.shot('1-plan-after-restart');
    return [same(was, now) && was.days.length > 0 && was.breaks.length > 0 && shownRight(sawBefore) && shownRight(saw), { recordTheSame: same(was, now), daysHeSet: now.days.length, breaks: now.breaks.length, planBefore: sawBefore, planAfter: saw }];
  });
  await check(c, 'R2', async () => {
    const was = recordNow();
    await S.setStudy(false);
    await sleep(900);
    const gone = !(await S.hasCommand('study.openPlan'));
    const a = await hm(S, 'active').catch(() => null);
    const weeksLeft = (await hm(S, 'weeks', P.M).catch(() => [])).filter(Boolean).length;
    await S.setStudy(true);
    await S.page.evaluate(installPlanHelpers);
    const w = await openPlan(S, P.M, 15_000);
    await sleep(600);
    const now = recordNow();
    const saw = w ? await planShows() : null;
    return [gone && !(a && a.id.startsWith(STUDY)) && weeksLeft === 0 && !!w && same(was, now) && !!saw && shownRight(saw), { commandGoneWhileOff: gone, studyEditorStillInFrontWhileOff: !!(a && a.id.startsWith(STUDY)), weeksStillShownWhileOff: weeksLeft, planOpensWhenOn: !!w, recordTheSame: same(was, now), plan: saw }];
  });

  // E3. The break removed.
  await check(c, 'E3', async () => {
    if (!(await openPlan(S, P.M, 8000))) return [false, 'Plan is not in front'];
    if (!recBreaks(ws, P.planId).length) return [false, 'no break in the record to remove (E1)'];
    await openWeek(S, P, 3);
    const at = await S.page.evaluate((name) => { const b = [...document.querySelectorAll('.st-plan__break')].find((x) => x.textContent.includes(name))?.querySelector('button'); if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, BREAK);
    if (at) { await S.page.mouse.click(at.x, at.y); await sleep(400); }
    const rm = at ? (await S.find('body', /^remove$/i, MENU_ITEMS))[0] : null;
    const how = 'Remove in the menu of its row';
    if (!rm) return [false, `no control beginning Remove or Delete for the break "${BREAK}" (by its name on Plan, or for a day of it)`];
    await hm(S, 'liveMark');
    await S.page.mouse.click(rm.x, rm.y); await sleep(450);
    if (await S.formOpen()) { const yes = (await S.find('dialog', /^(remove|delete|yes|ok|confirm)\b/i, 'button')).find((h) => !h.disabled); if (yes) { await S.click(yes); await sleep(400); } }
    const gone = await until(() => (recBreaks(ws, P.planId).length === 0 ? true : null), 5000, 150);
    const back = await until(async () => { const x = (await openWeek(S, P, 3)).days; return [0, 1, 2].every((i) => x[i] && hoursSaidRe(2).test(`${x[i].name} ${x[i].text}`)) ? true : null; }, 4000, 250);
    const s = await hoursCheck(S, P, ws, 3);
    const d = drift();
    if (gone) {
      const said = await until(async () => (await hm(S, 'liveSaid')).find((t) => /\b(removed|taken off|deleted)\b/i.test(t) && (/\bbreak\b/i.test(t) || fold(t).includes(fold(BREAK)))) || null, 3000, 150);
      c('S4', !!said, said || { saidInARegionThatWasThere: await hm(S, 'liveSaid') });
    }
    return [!!gone && !!back && s.ok && d.length === 0, { how, scrolledIntoViewFromUnder: rm.wasUnder || 'no', breaksInRecord: recBreaks(ws, P.planId).length, daysHaveTheirHours: !!back, line: s, movedWithoutHim: d }];
  });
  await check(c, 'E6', async () => {
    if (recBreaks(ws, P.planId).length) return [false, 'the break is still in the record (E3)'];
    const u = await until(async () => (await S.find('body', /^undo\b/i, 'button, [role="button"]')).find((h) => !h.disabled), 4000, 200);
    if (!u) return [false, 'no "Undo" offered after the break was removed'];
    await S.click(u); await sleep(900);
    const back = await until(() => recBreaks(ws, P.planId).find((b) => b.name === BREAK && b.start_date === D.mon && b.end_date === D.wed) || null, 4000, 150);
    return [!!back, { pressed: u.name, breakBack: back || recBreaks(ws, P.planId) }];
  });

  // X. A task dropped on a day it cannot go to: the exam day, a day gone by. Refused in words; it stays.
  const dropRefused = async (keys, id, date, wordsRe) => {
    const was = byId(id);
    if (!was) return [false, 'the task is not in the record'];
    if (!(await planShowsOn(S, P, keys, was.date)).on) return [false, `the task is not listed on its day (${was.date})`];
    await hm(S, 'liveMark');
    const r = await dragTask(S, keys, () => dayCtl(S, P, date));
    if (!r.ok) return [false, r.why];
    await sleep(900);
    const now = byId(id);
    const words = [...(await hm(S, 'liveSaid')), ...(await hm(S, 'newNotices'))].join(' / ');
    const stayed = !!now && now.date === was.date;
    // Put back where it was, so nothing after leans on what this did.
    if (now && !stayed) await S.cmd('study.home.moveTask', id, was.date);
    return [stayed && wordsRe.test(words), { how: r.how, onto: date, record: now ? now.date : 'gone', itWasOn: was.date, said: words || 'nothing new in a live region or a notice' }];
  };
  await check(c, 'X1', async () => dropRefused(K.zebra, zebraId, P.exam, /\bexam\b.*\b(can.?t|cannot|not|no|only|before)\b|\b(can.?t|cannot|not|no|only|before)\b.*\bexam\b/i));
  await check(c, 'Z1', async () => {
    const diff = canvasDiff(canvasBefore, canvasState(ws));
    return [diff.ok && planOpened, { ...diff, planWasOpened: planOpened }];
  });
});

phase(2, 'New Plan… on the record: no plan, the form, a wrong date refused, Create, no canvas page, tasks on days, the plan shown, a restart (N)', {
  '0.3': 'ground: Study\'s record holds the subject and its five papers and no plan',
  N1: 'with no plan, study.openPlan shows Study\'s editor saying so, with a button named "New Plan…"',
  N2: '"New Plan…" pressed asks for the exam date, the start and the hours of the week',
  N3: 'an exam date on or before the start is refused in words (or Create is not available) and no plan is made',
  N4: 'Create writes the plan to Study\'s record: the subject, the start and exam typed, the week\'s hours as typed (13 a week), no canvas page of its own, and its phases in order, without overlap, inside its dates',
  N5: 'no canvas page and no canvas database was made',
  N6: 'tasks are laid on days: all Study\'s (not pinned), each on a day from the start to the day before the exam that has hours, and the first paper\'s readings cover its guide\'s 30 pages once, in order',
  N7: 'when done Study shows the plan (Home with today\'s task, or Plan); Plan lists its weeks, names its phases, marks today, lists the first reading on today, and the first week\'s line says its spare or over hours as the record gives them',
  N8: 'the plan is there after the app is closed and opened: the record the same, Plan with its weeks',
  N9: 'the exam and start dates are the kit\'s date field (src/ui/dateTimeField.ts), set by its own route (the month, the date typed there); each then says its date, and the record has them',
  N14: 'a press outside the form, on the workbench beside it, loses nothing typed: the form is still open with its name and exam date',
  N11: 'time off is given as a range of days in the form (two date fields), and the plan made has it as a break (st_plan_breaks) from its first to its last day',
  N12: 'the papers are put in order in the form, Clark dragged to the top with the mouse and Brehm moved up one by the keys alone: the form shows Clark, Mack, Venter, Brehm, Goldfarb; the record has that order (paper_order_json) and the first reading laid is Clark\'s',
  N13: 'before Create the form shows the plan it would make as Plan shows one (its weeks, Week 1 to the last), and in words whether its hours are enough, while nothing is in the record',
  N10: 'the form asks the hours of each weekday, a field for each of the seven',
  N15: 'a plan with no day with hours inside its dates (start today, exam in three days, hours only on a weekday after it) is refused in words and not made',
}, async (S, c, ctx) => {
  const ws = S.workspace;
  const B = (await S.today()).date;
  const exam = addDays(B, 40);
  const M = weeksBetween(B, exam) + 1;
  const canvasBefore = canvasState(ws);
  await check(c, '0.3', async () => {
    const papers = recPapers(ws).map((p) => p.name);
    return [same(papers, PAPERS.map((p) => p.name)) && recPlans(ws).length === 0, { papers, plans: recPlans(ws).length, today: B, zone: S.zone }];
  });
  const NEW = '^new plan…$';
  await check(c, 'N1', async () => {
    S.run('study.openPlan');
    const b = await until(async () => { const a = await hm(S, 'active'); const x = (await hm(S, 'buttons', NEW, 'i')).find((y) => !y.disabled); return a && a.id.startsWith(STUDY) && x ? x : null; }, 8000, 200);
    await S.shot('2-no-plan');
    const t = await pageText(S);
    return [!!b && b.name === 'New Plan…' && /\bno plan\b|\bplan\b/i.test(t), { active: await hm(S, 'active'), button: b ? b.name : 'none', says: t.slice(0, 160) }];
  });
  const EXAM = /^exam( date)?\b/i; const START = /^start( date)?\b/i; const WEEKLY = /hours (a|per|each) week|weekly hours|hours in a week/i;
  const dayField = (d) => new RegExp(`^(?=.*\\b${d}(?:${WEEKDAY_REST[d]})?\\b)(?!.*\\bwork\\b)`, 'i');
  let typedDays = false;
  const openForm = async () => {
    if (await S.field(EXAM)) return true;
    const b = (await hm(S, 'buttons', NEW, 'i')).find((y) => !y.disabled);
    if (b) await S.page.mouse.click(b.x, b.y); else S.run('study.newPlan');
    const subj = new RegExp(`^${esc(SUBJECT)}(?![A-Za-z0-9])`);
    const sel = '.parallx-quickpick-row, [role="dialog"] [role="option"]';
    const seen = await until(async () => ((await S.field(EXAM)) ? 'form' : (await S.find('body', subj, sel)).length ? 'asked' : null), 8000, 100);
    if (seen === 'asked') await S.press('body', subj, sel);
    return !!(await until(() => S.field(EXAM), 8000, 100));
  };
  const fillForm = async (start, examDate) => {
    await fillField(S, /^(plan )?name\b/i, 'Summer Sitting');
    const e = await fillField(S, EXAM, examDate);
    const s = await fillField(S, START, start);
    let week = '';
    if (await S.field(dayField('Mon'))) { for (const d of WEEKDAYS) await fillField(S, dayField(d), RULE[d]); typedDays = true; week = 'a field a weekday'; }
    else if (await fillField(S, WEEKLY, WEEK_HOURS)) week = 'hours a week';
    return { exam: e, start: s, week };
  };
  const CREATE = /^(create( plan)?|make plan|finish|done)$/i;
  await S.loose(true);
  await check(c, 'N2', async () => {
    const open = await openForm();
    if (!open) return [false, 'no field named for the exam date came up after "New Plan…"'];
    await sleep(400);
    await S.shot('2-new-plan');
    const start = await S.field(START);
    const week = (await S.field(dayField('Mon'))) || (await S.field(WEEKLY)) || (await findOrAdvance(S, async () => (await S.field(dayField('Mon'))) || (await S.field(WEEKLY))));
    return [!!start && !!week, { examField: true, startField: !!start, weekField: week ? week.label : 'none (a field a weekday, or one for the hours a week)' }];
  });
  await check(c, 'N3', async () => {
    if (!(await openForm())) return [false, 'the New Plan form is not open'];
    const f = await fillForm(B, B);
    if (!f.exam || !f.start) return [false, { filled: f }];
    await sleep(400);
    let pressed = '';
    for (let i = 0; i < 4 && !pressed; i++) {
      const scope = (await S.formOpen()) ? 'dialog' : 'editor';
      const create = (await S.find(scope, CREATE, 'button')).find((h) => !h.disabled);
      if (create) { await S.click(create); pressed = create.name; break; }
      const next = (await S.find(scope, NEXT, 'button')).find((h) => !h.disabled);
      if (!next) break;
      await S.click(next); await sleep(600);
    }
    await sleep(1200);
    const ref = await S.refusal();
    const words = /\b(before|after|earlier|later|on or)\b/i.test(ref.text) && /\b(exam|start)\b/i.test(ref.text);
    const plans = recPlans(ws).length;
    await S.shot('2-new-plan-refused');
    return [plans === 0 && (ref.alerts.length > 0 || ref.invalid > 0 || words || !pressed), { plansMade: plans, createPressed: pressed || 'not available', alerts: ref.alerts, fieldsMarkedWrong: ref.invalid, saysWhy: words }];
  });
  let made = null;
  // What the second round asks of the form, read while N4 fills it.
  const OFF = { start: addDays(B, 10), end: addDays(B, 12) };
  const ORDER_WANT = [2, 0, 1, 4, 3].map((i) => PAPERS[i].name);
  let outside = null; let timeOff = null; let ordered = null; let preview = null;
  const NEXT2 = /^(next|continue|preview|see (the )?plan|show (the )?plan)\b/i;
  /** Time off as a range of days: its control pressed, then the two new date controls of the form set. */
  const addTimeOff = async () => {
    const before = (await S.page.evaluate(() => window.__ap.dateCtls())).length;
    const btn = (await S.find((await S.formOpen()) ? 'dialog' : 'editor', /time off|days? off|add (a )?break/i, 'button')).find((h) => !h.disabled);
    if (btn) { await S.click(btn); await sleep(500); }
    const ctls = await S.page.evaluate(() => window.__ap.dateCtls());
    const fresh = ctls.slice(before);
    const named = ctls.filter((x) => /time off|off|break|away/i.test(x.label));
    const two = fresh.length >= 2 ? fresh.slice(0, 2) : named.length >= 2 ? named.slice(0, 2) : null;
    if (!two) return { ok: false, why: `no fields for time off as a range of days (pressed: ${btn ? btn.name : 'nothing named for time off'}; date fields: ${ctls.map((x) => x.label || '?').join(', ')})` };
    const a = await setDateAt(S, two[0].i, OFF.start); const b = await setDateAt(S, two[1].i, OFF.end);
    return { ok: a.ok && b.ok, fields: two.map((x) => x.label), said: [a.said, b.said] };
  };
  /** The papers put in order: Clark dragged to the top with the mouse, then Brehm moved up one by the keys. */
  const orderPapers = async () => {
    const names = PAPERS.map((p) => p.name);
    let rows = await S.page.evaluate((n) => window.__ap.paperRows(n), names);
    if (rows.some((r) => !r)) return { ok: false, why: `the form does not list the papers (${rows.map((r, i) => (r ? '' : names[i])).filter(Boolean).join(', ')} not found)` };
    const clark = rows[2]; const top = rows.reduce((a, r) => (r.top < a.top ? r : a));
    const from = clark.handle || clark;
    await S.page.mouse.move(from.x, from.y); await S.page.mouse.down();
    for (let k = 1; k <= 12; k++) { await S.page.mouse.move(from.x, from.y + ((top.top + 2 - from.y) * k) / 12); await sleep(30); }
    await S.page.mouse.up(); await sleep(500);
    rows = await S.page.evaluate((n) => window.__ap.paperRows(n), names);
    const afterDrag = names.map((n, i) => ({ n, y: rows[i] ? rows[i].y : 1e9 })).sort((a, b) => a.y - b.y).map((x) => x.n);
    // By the keys: Tab until the focus is in Brehm's row, then Alt+ArrowUp; else Space, ArrowUp, Space.
    let reached = false;
    for (let k = 0; k < 40 && !reached; k++) { await S.page.keyboard.press('Tab'); reached = await S.page.evaluate((n) => window.__ap.focusInRow(n), PAPERS[4].name); }
    let how = reached ? 'Alt+ArrowUp' : 'the focus never reached Brehm\'s row by Tab';
    const order = async () => { const r = await S.page.evaluate((n) => window.__ap.paperRows(n), names); return names.map((n, i) => ({ n, y: r[i] ? r[i].y : 1e9 })).sort((a, b) => a.y - b.y).map((x) => x.n); };
    if (reached) {
      const was = await order();
      await S.page.keyboard.press('Alt+ArrowUp'); await sleep(300);
      if (same(await order(), was)) { how = 'Space, ArrowUp, Space'; await S.page.keyboard.press('Space'); await S.page.keyboard.press('ArrowUp'); await S.page.keyboard.press('Space'); await sleep(300); }
    }
    const shown = await order();
    return { ok: same(shown, ORDER_WANT), afterDrag, byKeys: how, shown };
  };
  await check(c, 'N4', async () => {
    if (!(await openForm())) return [false, 'the New Plan form is not open'];
    const f = await fillForm(B, exam);
    if (!f.exam || !f.start || !f.week) return [false, { filled: f }];
    // A press outside the form, on the workbench beside it.
    {
      const vp = S.page.viewportSize() || { width: 1440, height: 900 };
      await S.page.mouse.click(8, Math.round(vp.height / 2)); await sleep(600);
      const name = await S.field(/^(plan )?name\b/i); const ex = await S.field(EXAM);
      outside = { formStillOpen: !!(await S.field(EXAM)), name: name ? name.value : 'gone', exam: ex ? (ex.kit ? ex.spoken : ex.value) : 'gone' };
      if (!outside.formStillOpen && (await openForm())) await fillForm(B, exam);
    }
    timeOff = await addTimeOff();
    ordered = await orderPapers();
    const steps = [];
    for (let i = 0; i < 7 && !recPlans(ws).some((p) => p.exam_date === exam); i++) {
      // A later step may hold the week's fields.
      if (!typedDays && (await S.field(dayField('Mon')))) { for (const d of WEEKDAYS) await fillField(S, dayField(d), RULE[d]); typedDays = true; }
      const scope = (await S.formOpen()) ? 'dialog' : 'editor';
      const pv = await S.page.evaluate((M) => window.__ap.previewShown(M), M);
      if (!preview && pv.first && pv.last && pv.spare && !recPlans(ws).length) { preview = pv; await S.shot('2-new-plan-preview'); }
      const create = (await S.find(scope, CREATE, 'button')).find((h) => !h.disabled);
      const ahead = (await S.find(scope, NEXT2, 'button')).find((h) => !h.disabled);
      const next = (!preview && ahead) || create || ahead;
      if (!next) break;
      if (i === 0) await S.shot('2-new-plan-filled');
      await S.click(next); steps.push(next.name);
      await until(() => (recPlans(ws).some((p) => p.exam_date === exam) ? true : null), next === create ? 20_000 : 900, 150);
    }
    made = await until(() => recPlans(ws).find((p) => p.exam_date === exam) || null, 5000, 200);
    if (!made) return [false, { filled: f, pressed: steps, plansInRecord: recPlans(ws).length }];
    const subject = (studyAll(ws, 'SELECT id FROM st_subjects ORDER BY id LIMIT 1') || [])[0]?.id;
    const rule = (() => { try { return JSON.parse(made.study_days_json || '{}') || {}; } catch { return {}; } })();
    const sum = WEEKDAYS.reduce((a, d) => a + (Number(rule[d]) || 0), 0);
    const ruleOk = typedDays ? WEEKDAYS.every((d) => (Number(rule[d]) || 0) === RULE[d]) : near(sum, WEEK_HOURS);
    const phases = await until(() => { const p = recPhases(ws, made.id); return p.length ? p : null; }, 8000, 250) || [];
    const inOrder = phases.every((p, i) => p.start_date <= p.end_date && p.start_date >= B && p.end_date < exam && (i === 0 || phases[i - 1].end_date < p.start_date));
    const ok = Number(made.subject_id) === Number(subject) && made.start_date === B && ruleOk && near(sum, WEEK_HOURS) && !made.page_id && !made.plan_db && !made.days_db && phases.length > 0 && inOrder;
    return [ok, { pressed: steps, weekTypedAs: f.week, record: { subject_id: made.subject_id, start: made.start_date, exam: made.exam_date, hours_week: made.hours_week, rule, page_id: made.page_id, plan_db: made.plan_db }, phases: phases.map((p) => `${p.name} ${p.start_date} to ${p.end_date}`), phasesInOrderInsideThePlan: inOrder }];
  });
  await S.loose(false);
  if (!made) throw new Error('New Plan… made no plan in Study\'s record (st_plans with the exam date typed)');
  const P = { planId: Number(made.id), start: B, exam, M, today: B };
  const tasks = () => recTasks(ws, P.planId);
  await check(c, 'N9', async () => {
    const dates = S.fills.filter((x) => EXAM.test(x.label) || START.test(x.label)).slice(-2);
    return [dates.length === 2 && dates.every((x) => x.kit && x.ok) && made.start_date === B, { fields: dates, recordStart: made.start_date, recordExam: made.exam_date }];
  });
  await check(c, 'N14', async () => [!!outside && outside.formStillOpen && outside.name === 'Summer Sitting' && (dateWordsRe(exam).test(outside.exam) || outside.exam === exam), outside || 'not reached']);
  await check(c, 'N11', async () => {
    const br = recBreaks(ws, P.planId);
    return [!!timeOff && timeOff.ok && br.some((b) => b.start_date === OFF.start && b.end_date === OFF.end), { form: timeOff, breaksInRecord: br.map((b) => `${b.name}: ${b.start_date} to ${b.end_date}`), want: `${OFF.start} to ${OFF.end}` }];
  });
  await check(c, 'N12', async () => {
    const ids = (() => { try { return JSON.parse(made.paper_order_json || '[]').map(Number); } catch { return []; } })();
    const pap = recPapers(ws);
    const rec = ids.map((id) => (pap.find((p) => Number(p.id) === id) || { name: `#${id}` }).name);
    const first = tasks().filter((t) => t.kind === 'read').sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.ord - b.ord))[0];
    const firstPaper = first ? (pap.find((p) => Number(p.id) === first.paper_id) || {}).name : 'none';
    return [!!ordered && ordered.ok && same(rec, ORDER_WANT) && firstPaper === PAPERS[2].name, { form: ordered, want: ORDER_WANT, record: rec, firstReading: first ? first.title : 'none' }];
  });
  await check(c, 'N13', async () => [!!preview, preview || 'no preview of the plan (its weeks and a spare figure) was on screen before Create']);
  await check(c, 'N10', async () => [typedDays, typedDays ? 'a field for the hours of each of the seven weekdays' : 'no field a weekday (the week\'s hours as one figure, or none)']);
  // The tasks are laid right after; they are waited for, then left to settle.
  let last = ''; let since = Date.now();
  await until(() => { const t = JSON.stringify(placedOf(tasks())); if (t !== last) { last = t; since = Date.now(); } return tasks().length > 0 && Date.now() - since > 2500; }, 30_000, 250);
  await check(c, 'N5', async () => {
    const diff = canvasDiff(canvasBefore, canvasState(ws));
    return [diff.ok, diff];
  });
  await check(c, 'N6', async () => {
    const all = tasks();
    const pl = recPlans(ws).find((p) => Number(p.id) === P.planId);
    const notStudys = all.filter((t) => t.placed_by !== 'study' || t.pinned !== 0).map((t) => t.title);
    const badDay = all.filter((t) => !(t.date >= B && t.date < exam && hoursOn(ws, pl, t.date) > 0)).map((t) => `${t.title} on ${t.date}`);
    const mack = recPapers(ws).find((p) => p.name === PAPERS[0].name);
    const reads = all.filter((t) => t.kind === 'read' && t.paper_id === Number(mack.id)).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.ord - b.ord));
    let next = 1; let once = reads.length > 0;
    for (const t of reads) { if (Number(t.target_from) !== next || Number(t.target_to) < Number(t.target_from)) { once = false; break; } next = Number(t.target_to) + 1; }
    once = once && next === PAPERS[0].pages + 1;
    return [all.length > 0 && !notStudys.length && !badDay.length && once, { tasks: all.length, notStudys: notStudys.slice(0, 5), onADayWithoutHoursOrOutsideThePlan: badDay.slice(0, 5), firstPapersReadings: reads.map((t) => `${t.date}: ${t.target_from} to ${t.target_to}`).slice(0, 8), coverItsPagesOnceInOrder: once }];
  });
  await check(c, 'N7', async () => {
    const first = tasks().filter((t) => t.date === B).sort((a, b) => a.ord - b.ord)[0] || null;
    const keys = first ? (first.kind === 'read' && first.target_from ? ['read', `pages${first.target_from}to${first.target_to}`] : [fold(first.title)]) : null;
    const a = await hm(S, 'active');
    const shownNow = !!a && a.id.startsWith(STUDY) && !(await S.field(EXAM).catch(() => null)) && ((keys && !!(await until(() => tickOf(S, keys), 6000, 200))) || (await hm(S, 'weeks', M)).every(Boolean));
    await S.shot('2-after-create');
    const w = await openPlan(S, M, 10_000);
    if (!w) return [false, { shownAfterCreate: shownNow, plan: `study.openPlan does not list Week 1 to Week ${M}`, weeks: (await hm(S, 'weeks', M)).map((x, i) => (x ? 'ok' : `no Week ${i + 1}`)) }];
    const t = (await pageText(S)).toLowerCase();
    const phases = recPhases(ws, P.planId).map((p) => p.name);
    const notNamed = phases.filter((n) => !t.includes(String(n).toLowerCase()));
    const { list, days } = await openWeek(S, P, 1);
    const todays = list.filter((d, i) => days[i] && days[i].today).map((d) => d.date);
    const on = keys ? await planShowsOn(S, P, keys, B) : { on: false, why: 'no task on today in the record' };
    const s = await hoursCheck(S, P, ws, 1);
    await S.shot('2-plan');
    return [shownNow && !notNamed.length && same(todays, [B]) && on.on && s.ok, { shownAfterCreate: shownNow, firstTaskOfToday: first ? first.title : 'none', phasesNotNamed: notNamed, markedToday: todays, firstReadingOnToday: on, weekOneLine: s }];
  });
  await check(c, 'N8', async () => {
    const was = { plan: recPlans(ws).map((p) => [p.id, p.start_date, p.exam_date, p.study_days_json]), tasks: placedOf(tasks()), phases: recPhases(ws, P.planId).length };
    await restart(S);
    const w = await openPlan(S, M, 15_000);
    await sleep(800);
    const now = { plan: recPlans(ws).map((p) => [p.id, p.start_date, p.exam_date, p.study_days_json]), tasks: placedOf(tasks()), phases: recPhases(ws, P.planId).length };
    const diff = canvasDiff(canvasBefore, canvasState(ws));
    return [!!w && same(was, now) && was.tasks.length > 0 && diff.ok, { planListsItsWeeks: !!w, recordTheSame: same(was, now), tasks: now.tasks.length, canvas: diff }];
  });
  await check(c, 'N15', async () => {
    const exam2 = addDays(B, 3); const only = weekdayOf(addDays(B, 4));
    S.run('study.newPlan');
    const subj = new RegExp(`^${esc(SUBJECT)}(?![A-Za-z0-9])`);
    const sel = '.parallx-quickpick-row, [role="dialog"] [role="option"]';
    const seen = await until(async () => ((await S.field(EXAM)) ? 'form' : (await S.find('body', subj, sel)).length ? 'asked' : null), 8000, 100);
    if (seen === 'asked') await S.press('body', subj, sel);
    if (!(await until(() => S.field(EXAM), 8000, 100))) return [false, 'New Plan… did not open its form with a plan already made'];
    await S.loose(true);
    await fillField(S, /^(plan )?name\b/i, 'No Days');
    await fillField(S, EXAM, exam2); await fillField(S, START, B);
    for (const d of WEEKDAYS) await fillField(S, dayField(d), d === only ? 2 : 0);
    let pressed = '';
    for (let i = 0; i < 5; i++) {
      const scope = (await S.formOpen()) ? 'dialog' : 'editor';
      const create = (await S.find(scope, CREATE, 'button')).find((h) => !h.disabled);
      const next = create || (await S.find(scope, NEXT2, 'button')).find((h) => !h.disabled);
      if (!next) break;
      await S.click(next); if (create) { pressed = create.name; break; }
      await sleep(700);
    }
    await sleep(1500);
    const ref = await S.refusal();
    await S.loose(false);
    const madeIt = recPlans(ws).some((p) => p.exam_date === exam2);
    const words = /\bno (study )?days?\b(?! (off|yet))|\bno days? (with|that ha(s|ve)) hours\b|\bno hours (inside|between|before)\b/i.test(`${ref.text} ${ref.alerts.join(' ')}`);
    await S.shot('2-no-study-day');
    if (await S.formOpen()) await S.page.keyboard.press('Escape');
    return [!madeIt && words, { createPressed: pressed || 'not available', planMade: madeIt, alerts: ref.alerts, saysWhy: words, text: flat(ref.text).slice(0, 200) }];
  });
});

// ── Run 3: a late day of the week, with days gone by ticked ────────────────
/** The zone where today is latest in its week (never a Monday where another is later): the days before today are gone by. */
const ZONE_LATE = ['America/Chicago', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Europe/London', 'Asia/Tokyo', 'America/Los_Angeles'].reduce((a, z) => (wdIndex(todayIn(z)) > wdIndex(todayIn(a)) ? z : a), 'America/Chicago');
const LATE_RULE = { Mon: 2, Tue: 2, Wed: 2, Thu: 2, Fri: 2, Sat: 2, Sun: 2 };
/**
 * The plan of run 3, written with the app closed. Every day has 2 h; today
 * is weekday e (Monday 0). Each day before today holds a ticked warm-up;
 * each day after today this week a filler of 2 h; today Mack's reading of
 * 3 h. So the hours left this week are 2(7-e) against 2(7-e)+1 of open
 * work (1 h over), while the seven days come to 14 h against less (over
 * none). Next Monday is a break holding two of Study's readings (Venter,
 * Clark); next Tuesday is his 4 h day with Goldfarb's reading (Study's)
 * then his own "Hippo review"; the exam day holds Brehm's reading.
 */
function seedLate(ws, B) {
  const W = mondayOf(B); const e = wdIndex(B);
  if (e < 1) throw new Error(`today (${B}) is a Monday in every zone tried: run 3 needs a day gone by in this week`);
  const start = addDays(W, -7); const exam = addDays(W, 30);
  const d = new DatabaseSync(studyFile(ws));
  try {
    if (d.prepare('SELECT COUNT(*) AS n FROM st_plans').get().n !== 0) throw new Error('a plan exists already in the base workspace');
    const sid = d.prepare('SELECT id FROM st_subjects ORDER BY id LIMIT 1').get()?.id;
    const papers = d.prepare('SELECT id, name FROM st_papers WHERE subject_id = ? AND removed = 0 ORDER BY ord, id').all(sid);
    const pid = (i) => Number(papers.find((x) => x.name === PAPERS[i].name).id);
    const now = Date.now();
    const planId = Number(d.prepare('INSERT INTO st_plans (subject_id, name, created_at, start_date, exam_date, hours_week, study_days_json, paper_order_json, imported_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(sid, 'Late Block', now - 8 * DAY_MS, start, exam, 14, JSON.stringify(LATE_RULE), JSON.stringify(PAPERS.map((_, i) => pid(i))), now).lastInsertRowid);
    d.prepare("INSERT OR REPLACE INTO st_import (key, state, note, at) VALUES (?, 'done', '', ?)").run(`plan:${planId}`, now);
    const p1 = Number(d.prepare("INSERT INTO st_plan_phases (plan_id, name, work, start_date, end_date, items, ord) VALUES (?, 'First Pass', 'read', ?, ?, 0, 1)").run(planId, start, addDays(exam, -1)).lastInsertRowid);
    const ins = d.prepare('INSERT INTO st_tasks (plan_id, date, paper_id, kind, title, target_from, target_to, minutes_planned, minutes_done, done_at, done_on, ord, placed_by, pinned, phase_id, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    const put = (date, paper, kind, title, from, to, minutes, ord, { done = false, his = false } = {}) => Number(ins.run(planId, date, pid(paper), kind, title, from ?? 0, to ?? 0, minutes, done ? minutes : null, done ? now - DAY_MS : 0, done ? date : '', ord, his ? 'user' : 'study', his ? 1 : 0, p1, now).lastInsertRowid);
    for (let i = 0; i < e; i++) put(addDays(W, i), 0, 'other', `Warm-up ${i + 1}`, null, null, 120, 1, { done: true });
    for (let i = e + 1; i < 7; i++) put(addDays(W, i), 0, 'other', `Filler ${i + 1}`, null, null, 120, 1);
    const ids = {
      today: put(B, 0, 'read', read(0, 1, 10).title, 1, 10, 180, 1),
      a1: put(addDays(W, 7), 1, 'read', read(1, 1, 7).title, 1, 7, 60, 1),
      a2: put(addDays(W, 7), 2, 'read', read(2, 1, 9).title, 1, 9, 60, 2),
      bt: put(addDays(W, 8), 3, 'read', read(3, 1, 6).title, 1, 6, 60, 1),
      hippo: put(addDays(W, 8), 0, 'other', 'Hippo review', null, null, 60, 2, { his: true }),
      s: put(exam, 4, 'read', read(4, 1, 10).title, 1, 10, 60, 1),
    };
    d.prepare("INSERT INTO st_plan_breaks (plan_id, name, start_date, end_date, source) VALUES (?, 'Okapi trip', ?, ?, 'user')").run(planId, addDays(W, 7), addDays(W, 7));
    d.prepare('INSERT INTO st_plan_days (plan_id, date, hours, off, paper_id, pinned) VALUES (?, ?, 4, 0, 0, 1)').run(planId, addDays(W, 8));
    return { planId, ids, start, exam, W, e };
  } finally { d.close(); }
}
function studyWrite(ws, fn) { const d = new DatabaseSync(studyFile(ws)); try { return fn(d); } finally { d.close(); } }

phase(3, 'A late day of the week: the week\'s line from today on, a drop on a day gone by, his task told apart, Undo on Home, the order a replan keeps, the plan\'s settings, no day left (W, X2, M2, U1, O, T)', {
  '0.5': 'ground: the plan written with the app closed holds, by the record, 1 h over for the days of this week left (today on) and hours to spare over all seven days',
  W1: 'late in the week, 1 h over (today on): Plan says nothing of it (Plan Settings does, T1)',
  W2: 'Plan\'s row for this week says its hours as the record gives them, with "Yak notes" added',
  X2: 'a task dragged onto a day gone by (yesterday) stays where it was, and the refusal is said in words',
  M2: 'a task he adds on Home ("Yak notes") is a row like Study\'s: neither its look nor its name says whose it is (as M1)',
  U1: 'Replan… pressed on Home with Plan open in another tab: Undo is offered on Home (in Home\'s editor or a notice), and it puts every task back',
  O1: 'a replan keeps the order of the work: on each day that received a moved task, Study\'s tasks stand in the order they had before (by day, then their order), in the record and on Plan',
  O2: 'a replan leaves none of Study\'s open tasks on a day without hours, the exam day or after while a day with hours remains: the reading on the exam day goes to a day with hours before it',
  T1: 'Plan has its settings after creation: the exam date in the kit\'s date field, the hours of each weekday, time off, and a figure of spare (or over) hours for the whole plan as the record gives it',
  T2: 'Saturday set to 3 h in the settings: the record has it, no task moved, and the whole-plan figure follows',
  T3: 'the exam set to tomorrow by the kit\'s date field: the record has it, no task moved, the whole-plan figure says over and "Replan…" is offered beside it',
  O3: 'with no day with hours left before the exam (a break over every one), Replan… says so in words and moves nothing',
}, async (S, c, ctx) => {
  const ws = S.workspace;
  const B = (await S.today()).date;
  if (B !== ctx.day) throw new Error(`today is ${B} in the app and the plan was written for ${ctx.day}: run it again`);
  const { planId, ids, W, e } = ctx.seed;
  const P = { planId, start: ctx.seed.start, exam: ctx.seed.exam, M: weeksBetween(ctx.seed.start, ctx.seed.exam) + 1, today: B };
  const plan = () => recPlans(ws).find((p) => Number(p.id) === planId);
  const tasks = () => recTasks(ws, planId);
  const byId = (id) => tasks().find((t) => t.id === id) || null;
  const kToday = read(0, 1, 10).keys;
  const left = weekFigures(ws, plan(), W, B); const all7 = weekFigures(ws, plan(), W);
  await check(c, '0.5', async () => [near(left.spare, -1) && all7.spare > 0, { today: B, weekday: WEEKDAY_LONG[e], zone: S.zone, leftThisWeek: left, allSevenDays: all7 }]);
  const EXAM = /^exam( date)?\b/i;
  const dayField = (d) => new RegExp(`^(?=.*\\b${d}(?:${WEEKDAY_REST[d]})?\\b)(?!.*\\bwork\\b)`, 'i');

  await check(c, 'W1', async () => {
    await openPlan(S, P.M, 8000);
    const s = await hoursCheck(S, P, ws, weekNo(P, B));
    await S.shot('3-plan-late');
    return [s.ok, s];
  });
  await openHome(S, [kToday], 10_000);
  await check(c, 'M2', async () => {
    const r = await addTask(S, 'Yak notes', 30);
    if (!r.ok) return [false, r.why];
    const his = await until(() => hm(S, 'whose', [fold('Yak notes')]), 3000, 150);
    const studys = await hm(S, 'whose', kToday);
    const told = !mineSaid(his) && !mineSeen(his) && !mineSaid(studys) && !mineSeen(studys);
    return [told, { his, studys }];
  });
  if (!(await openPlan(S, P.M, 10_000))) throw new Error('study.openPlan does not list the weeks of run 3');
  await check(c, 'W2', async () => { const s = await hoursCheck(S, P, ws, weekNo(P, B)); return [s.ok, s]; });
  await check(c, 'X2', async () => {
    const was = byId(ids.today);
    if (!(await planShowsOn(S, P, kToday, B)).on) return [false, 'today\'s reading is not listed on today'];
    await hm(S, 'liveMark');
    const r = await dragTask(S, kToday, () => dayCtl(S, P, addDays(B, -1)));
    if (!r.ok) return [false, r.why];
    await sleep(900);
    const now = byId(ids.today);
    const words = [...(await hm(S, 'liveSaid')), ...(await hm(S, 'newNotices'))].join(' / ');
    const stayed = !!now && now.date === was.date;
    if (now && !stayed) await S.cmd('study.home.moveTask', ids.today, was.date);
    return [stayed && /\b(past|gone by|before today|already|earlier than today|has passed)\b/i.test(words), { how: r.how, onto: addDays(B, -1), record: now ? now.date : 'gone', itWasOn: was.date, said: words || 'nothing new in a live region or a notice' }];
  });

  // U1: Plan open in one tab, Home in another; Replan… pressed on Home.
  await check(c, 'U1', async () => {
    const before = placedOf(tasks());
    const groupsNow = () => S.page.evaluate(() => Array.from(document.querySelectorAll('.editor-group')).map((g) => ({ tab: (g.querySelector('.tab.active, [role="tab"][aria-selected="true"]') || {}).textContent || '', plan: Array.from(g.querySelectorAll('*')).some((n) => /^week 1$/i.test((n.getAttribute('aria-label') || n.textContent || '').trim())), home: /\btoday\b/i.test(g.innerText || '') && /add task/i.test(g.innerText || '') })));
    await openHome(S, [kToday], 8000);
    // Plan in a tab of its own: Ctrl+click on it in Study's column.
    await S.page.evaluate(() => { if (![...document.querySelectorAll('[data-px-id^="study.side.plan."]')].some((n) => n.getClientRects().length)) document.querySelector('.activity-bar-item[data-icon-id="study-container"]')?.click(); });
    await sleep(900);
    const side = await S.page.evaluate(() => { const n = [...document.querySelectorAll('[data-px-id^="study.side.plan."]')].find((x) => x.getClientRects().length); if (!n) return null; const b = n.getBoundingClientRect(); return { x: b.x + 40, y: b.y + b.height / 2 }; });
    if (side) { await S.page.keyboard.down('Control'); await S.page.mouse.click(side.x, side.y); await S.page.keyboard.up('Control'); }
    await sleep(1500);
    const tabs = () => S.page.evaluate(() => [...document.querySelectorAll('.ui-tab')].map((t) => { const b = t.getBoundingClientRect(); return { label: (t.querySelector('.ui-tab-label')?.textContent || '').trim(), active: t.classList.contains('ui-tab--active'), x: b.x + 30, y: b.y + b.height / 2 }; }));
    const list = await tabs();
    const homeTab = list.filter((t) => t.label === 'Home').pop();
    if (list.length < 2 || !homeTab || homeTab.active) return [false, { setUp: 'Plan could not be kept open in another tab beside Home', tabs: list.map((t) => t.label) }];
    await S.page.mouse.click(homeTab.x, homeTab.y); await sleep(700);
    const where = () => S.page.evaluate(() => {
      const name = (n) => (n.getAttribute('aria-label') || n.textContent || '').trim();
      const undo = [...document.querySelectorAll('button')].find((n) => n.getClientRects().length && /^undo\b/i.test(name(n)));
      if (!undo) return { undo: null };
      const b = undo.getBoundingClientRect();
      return { undo: { x: b.x + b.width / 2, y: b.y + b.height / 2, name: name(undo), toast: !!undo.closest('.px-toast-region') } };
    });
    let how = '';
    if ((await homeMore(S, 'Replan…')).includes('Replan…')) how = 'Replan… in Home\'s More Actions'; else return [false, { setUp: 'no Replan… in Home\'s More Actions' }];
    if (!(await until(() => S.formOpen(), 6000, 150))) return [false, { how, setUp: 'no preview came up' }];
    await sleep(500);
    const yes = await confirmReplan(S);
    if (!yes) { await S.page.keyboard.press('Escape'); return [false, { how, setUp: 'the preview has no button to confirm' }]; }
    const moved = await until(() => (same(placedOf(tasks()), before) ? null : true), 5000, 200);
    if (!moved) return [false, { how, setUp: 'the replan moved nothing' }];
    // The notice slides in: pressed once it stands still.
    let was = null;
    const u = await until(async () => { const n = (await where()).undo; const still = !!n && !!was && Math.abs(n.y - was.y) < 1; was = n; return still ? n : null; }, 6000, 300);
    // Pressed before the photograph: one takes seconds here, and the notice stays only a few.
    if (u) { await S.click(u); await sleep(1000); }
    await S.shot('3-home-undo');
    const back = u ? await until(() => (same(placedOf(tasks()), before) ? true : null), 5000, 200) : null;
    const notBack = back ? [] : placedOf(tasks()).map((t, i) => ({ now: t, was: before[i] })).filter((x) => !same(x.now, x.was)).slice(0, 4);
    const noticeNow = back ? '' : await S.page.evaluate(() => (document.querySelector('.px-toast-region')?.innerText || 'no notice') + ' | ' + [...document.querySelectorAll('[role="status"], [aria-live]')].map((n) => n.textContent).filter(Boolean).join(' / '));
    if (!back) await S.cmd('study.plan.undo', { planId });
    return [!!u && !!back, { how, planInAnotherTab: true, undoOnHome: u ? `${u.name}${u.toast ? ' (a notice)' : ' (in Home\'s editor)'}` : 'none on Home', everyTaskBack: !!back, ...(back ? {} : { notBack, noticeNow }) }];
  });
  // The second group closed: Plan and Home back to one editor.
  for (let k = 0; k < 6 && (await S.page.evaluate(() => document.querySelectorAll('.editor-group').length)) > 1; k++) { await S.cmd('workbench.action.focusSecondEditorGroup'); await sleep(200); await S.cmd('workbench.action.closeActiveEditor'); await sleep(400); }
  await S.cmd('workbench.action.focusFirstEditorGroup');
  // Every editor closed, so Study opens afresh in one place.
  for (let k = 0; k < 8; k++) { const r = await S.cmd('workbench.action.closeActiveEditor'); if (!r.ok) break; await sleep(250); }
  // Today's reading ticked: the replan has a day of the past and a tick to keep.
  await openHome(S, [kToday], 10_000);
  { const t = await tickOf(S, kToday); if (t && !t.checked) { await S.click(t); await sleep(800); } }
  if (!byId(ids.today).done_at) await S.cmd('study.home.tickTask', ids.today);

  if (!(await openPlan(S, P.M, 10_000))) throw new Error(`study.openPlan does not list the weeks of run 3 after Undo on Home (${await S.page.evaluate(() => document.querySelectorAll('.editor-group').length)} editor groups)`);
  const before = tasks(); const beforeById = new Map(before.map((t) => [t.id, t]));
  const key = (t) => [t.date, t.ord, t.id];
  const cmpKey = (a, b) => { for (let i = 0; i < 3; i++) { if (a[i] < b[i]) return -1; if (a[i] > b[i]) return 1; } return 0; };
  let after = null;
  const r = await (async () => { const o = await openReplan(S); if (o.text === null) return { ok: false, why: o.why }; const yes = await confirmReplan(S); if (!yes) { await S.page.keyboard.press('Escape'); return { ok: false, why: 'the preview has no button to confirm' }; } return { ok: true, text: o.text }; })();
  if (r.ok) { await until(() => (same(placedOf(tasks()), placedOf(before)) ? null : true), 5000, 200); await sleep(600); after = tasks(); }
  await check(c, 'O1', async () => {
    if (!after) return [false, r.why || 'the replan did not run'];
    const moved = after.filter((t) => beforeById.get(t.id).date !== t.date);
    const days = [...new Set(moved.map((t) => t.date))].sort();
    const out = []; let ok = moved.length > 0;
    for (const day of days) {
      const st = after.filter((t) => t.date === day && t.placed_by === 'study');
      const byOrd = [...st].sort((a, b) => a.ord - b.ord || a.id - b.id).map((t) => t.id);
      const want = [...st].sort((a, b) => cmpKey(key(beforeById.get(a.id)), key(beforeById.get(b.id)))).map((t) => t.id);
      const n = weekNo(P, day);
      let shown = null;
      if (await showDay(S, P, day)) {
        const ks = st.map((t) => (t.kind === 'read' ? ['read', `pages${t.target_from}to${t.target_to}`, fold(PAPERS.find((p) => t.title.includes(p.name)).authors)] : [fold(t.title)]));
        const ticks = await hm(S, 'ticks', ks);
        shown = ticks.every(Boolean) ? st.map((t, i) => ({ id: t.id, at: ticks[i].order })).sort((a, b) => a.at - b.at).map((x) => x.id) : null;
      }
      const title = (id) => after.find((t) => t.id === id).title.replace(/, pages.*/, '');
      const good = same(byOrd, want) && same(shown, want);
      ok = ok && good;
      out.push({ day, week: n, want: want.map(title), record: byOrd.map(title), onPlan: shown ? shown.map(title) : 'not all listed' });
    }
    await S.shot('3-replanned');
    return [ok, { moved: moved.map((t) => `${t.title.replace(/, pages.*/, '')}: ${beforeById.get(t.id).date} -> ${t.date}`), days: out }];
  });
  await check(c, 'O2', async () => {
    if (!after) return [false, r.why || 'the replan did not run'];
    const pl = plan();
    const open = (t) => t.placed_by === 'study' && !t.pinned && !t.done_at && t.date >= B;
    const stuck = after.filter((t) => open(t) && (t.date >= pl.exam_date || hoursOn(ws, pl, t.date) === 0)).map((t) => `${t.title.replace(/, pages.*/, '')} on ${t.date}${t.date >= pl.exam_date ? ' (the exam day or after)' : ' (no hours)'}`);
    const s = after.find((t) => t.id === ids.s);
    return [!stuck.length && s.date < pl.exam_date && hoursOn(ws, pl, s.date) > 0, { examDayReading: `${beforeById.get(ids.s).date} -> ${s.date}`, leftOnADayWithoutHours: stuck }];
  });
  if (after) { await pressUndo(S).catch(() => null); await sleep(500); }

  // T. The plan's settings.
  const figureNear = (text, f) => sparesSaid(text).find((s) => near(s.hours, f.spare) || near(s.hours, f.spareWithMissed)) || null;
  const scopeText = async () => ((await S.formOpen()) ? flat(await S.formText()) : await pageText(S));
  const openSettings = async () => {
    if (await S.field(EXAM)) return 'open';
    const SET = '^((plan )?settings|edit plan|plan settings|change plan)\\s*(…|\\.\\.\\.)?$';
    const b = await pageItem(S, new RegExp(SET, 'i'));
    if (!b) return '';
    await S.page.mouse.click(b.x, b.y);
    return (await until(() => S.field(EXAM), 4000, 150)) ? b.name : '';
  };
  const saveSettings = async () => { if (!(await S.formOpen())) return ''; const y = (await S.find('dialog', /^(save|apply|done|ok)$/i, 'button')).find((h) => !h.disabled); if (y) { await S.click(y); await sleep(800); return y.name; } return ''; };
  let opened = '';
  await check(c, 'T1', async () => {
    opened = await openSettings();
    if (!opened) return [false, `no settings for the plan on Plan (a control named Settings, Plan Settings or Edit Plan, in its header or its More menu); buttons: ${(await hm(S, 'buttons', '.', '')).map((b) => b.name.slice(0, 20)).slice(0, 16).join(' / ')}`];
    const ex = await S.field(EXAM);
    const wk = []; for (const d of WEEKDAYS) wk.push(!!(await S.field(dayField(d))));
    const off = (await hm(S, 'buttons', 'time off', 'i')).length > 0 || !!(await S.field(/time off/i));
    const want = planFigures(ws, plan(), B);
    const fig = figureNear(await scopeText(), want);
    await S.shot('3-settings');
    return [!!ex && ex.kit && wk.every(Boolean) && off && !!fig, { opened, examField: ex ? (ex.kit ? 'the kit date field' : `${ex.tag} ${ex.type}`) : 'none', weekdayFields: wk, timeOff: off, want: want, figure: fig ? fig.said : 'none matching' }];
  });
  await check(c, 'T2', async () => {
    if (!opened && !(opened = await openSettings())) return [false, 'no settings for the plan (T1)'];
    const was = placedOf(tasks());
    const f = await fillField(S, dayField('Sat'), 3);
    if (!f) return [false, 'no field for Saturday\'s hours'];
    const saved = await saveSettings();
    const rule = await until(() => { try { const r = JSON.parse(plan().study_days_json || '{}'); return Number(r.Sat) === 3 ? r : null; } catch { return null; } }, 4000, 200);
    if (saved) opened = await openSettings();
    const want = planFigures(ws, plan(), B);
    const fig = await until(async () => figureNear(await scopeText(), want), 3000, 200);
    return [!!rule && same(placedOf(tasks()), was) && !!fig, { field: f, saved: saved || 'no save button (or none needed)', recordSat: rule ? rule.Sat : JSON.parse(plan().study_days_json || '{}').Sat, nothingMoved: same(placedOf(tasks()), was), want, figure: fig ? fig.said : 'none matching' }];
  });
  await check(c, 'T3', async () => {
    if (!opened && !(opened = await openSettings())) return [false, 'no settings for the plan (T1)'];
    const was = placedOf(tasks());
    const ex = await S.field(EXAM);
    if (!ex) return [false, 'no exam date field'];
    if (!ex.kit) return [false, `the exam date is not the kit's date field (${ex.tag} ${ex.type})`];
    const k = await kitDate(S, ex, addDays(B, 1));
    const saved = await saveSettings();
    const rec = await until(() => (plan().exam_date === addDays(B, 1) ? true : null), 4000, 200);
    if (saved) opened = await openSettings();
    const want = planFigures(ws, plan(), B);
    const text = await scopeText();
    const fig = figureNear(text, want);
    // Beside the figure, in the settings' own dialog.
    const replan = (await S.find('dialog', new RegExp(REPLAN, 'i'), 'button')).find((b) => !b.disabled);
    await S.shot('3-settings-over');
    return [k.ok && !!rec && same(placedOf(tasks()), was) && !!fig && fig.hours < 0 && !!replan, { fieldSays: k.said, recordExam: plan().exam_date, nothingMoved: same(placedOf(tasks()), was), want, figure: fig ? fig.said : 'none matching', replanOffered: replan ? replan.name : 'no' }];
  });
  if (await S.formOpen()) { await S.page.keyboard.press('Escape'); await sleep(300); }

  // O3: no day with hours left; written with the app closed.
  await S.close();
  const exam = plan().exam_date;
  studyWrite(ws, (d) => d.prepare("INSERT INTO st_plan_breaks (plan_id, name, start_date, end_date, source) VALUES (?, 'Long leave', ?, ?, 'user')").run(planId, B, addDays(exam, -1)));
  studyWrite(ws, (d) => d.prepare('DELETE FROM st_plan_days WHERE plan_id = ? AND date >= ?').run(planId, B));
  await openApp(S);
  await check(c, 'O3', async () => {
    if (!(await openPlan(S, weeksBetween(P.start, exam) + 1, 10_000))) return [false, 'Plan does not open'];
    const was = placedOf(tasks());
    const o = await openReplan(S);
    let words = o.text || '';
    if (o.text !== null && (await S.formOpen())) { const yes = await confirmReplan(S); if (yes) { await sleep(800); words += ' / ' + [...(await hm(S, 'notices'))].join(' / '); } else await S.page.keyboard.press('Escape'); }
    else words += ' / ' + (await pageText(S));
    const said = /\bno (day|days|study day|room|hours?)\b|\bnowhere\b|\bnot enough (days|hours|room)\b|\bno .{0,20}day.{0,20}hours\b/i.test(words);
    return [said && same(placedOf(tasks()), was), { saidInWords: said, nothingMoved: same(placedOf(tasks()), was), said: flat(words).slice(0, 300) }];
  });
});

// ── Run 4: New Plan… as the first thing opened, with a tool holding problems ─
const WS_TOOL = 'parallx.worksheet';
phase(4, 'New Plan… from the palette right after launch, Worksheets holding problems for Mack (N16)', {
  '0.6': 'ground: Worksheets is on and holds four problems for Mack (1994) (ws_items), and there is no plan',
  N16: 'New Plan… run from the command palette as the first thing after launch, filled and created: the plan\'s phases include problems (a phase of problems, mixed or hard ones)',
}, async (S, c) => {
  const ws = S.workspace;
  // Worksheets turned on once, its table made, then four problems written with the app closed.
  const on = await S.page.evaluate(async (id) => { try { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, true); return true; } catch (e) { return String(e); } }, WS_TOOL);
  if (on !== true) throw new Error(`Worksheets could not be turned on: ${on}`);
  await until(() => (coreAll(ws, "SELECT name FROM sqlite_master WHERE name = 'ws_items'").length ? true : null), 20_000, 250);
  await sleep(1500);
  await S.close();
  {
    const d = new DatabaseSync(coreFile(ws));
    try {
      const sheet = (title) => JSON.stringify({ id: 'wb', sheetOrder: ['s1'], appVersion: '0.1', sheets: { s1: { id: 's1', name: 'Sheet1', rowCount: 40, columnCount: 12, cellData: { 0: { 0: { v: title } }, 2: { 1: { v: 'Given the following information:' } }, 7: { 1: { v: 'Question: estimate the ultimate loss.' } } } } } });
      const ins = d.prepare("INSERT INTO ws_items (title, question_md, created_at, sheet_json, paper, source, kind, quadrant, sheet_name, source_label) VALUES (?, '', ?, ?, 'mack1994', 'rf', 'quant', 1, ?, 'Probe workbook')");
      for (let i = 1; i <= 4; i++) { const t = `RF Mack 1994 - ${i}`; ins.run(t, Date.now() - (40 + i) * DAY_MS, sheet(t), t); }
    } finally { d.close(); }
  }
  // Opened as he opens it: the palette is used as soon as the workbench is up.
  await S.open(true);
  const B = todayIn(S.zone);
  await S.page.waitForFunction(() => { try { return window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand('study.newPlan'); } catch { return false; } }, null, { timeout: 60_000 });
  const wsOn = await S.page.evaluate((id) => window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).isEnabled(id), WS_TOOL);
  const problems = coreAll(ws, "SELECT COUNT(*) AS n FROM ws_items WHERE paper = 'mack1994'")[0]?.n ?? 0;
  await check(c, '0.6', async () => [wsOn && problems === 4 && recPlans(ws).length === 0, { worksheetsOn: wsOn, problemsForMack: problems, plans: recPlans(ws).length }]);
  await check(c, 'N16', async () => {
    await S.page.keyboard.press('Control+Shift+P');
    await sleep(500);
    await S.page.keyboard.type('New Plan');
    await sleep(500);
    await S.page.keyboard.press('Enter');
    const EXAM = /^exam( date)?\b/i; const START = /^start( date)?\b/i;
    const subj = new RegExp(`^${esc(SUBJECT)}(?![A-Za-z0-9])`);
    const sel = '.parallx-quickpick-row, [role="dialog"] [role="option"]';
    const seen = await until(async () => ((await S.field(EXAM)) ? 'form' : (await S.find('body', subj, sel)).length ? 'asked' : null), 8000, 100);
    if (seen === 'asked') await S.press('body', subj, sel);
    if (!(await until(() => S.field(EXAM), 8000, 100))) return [false, 'no New Plan form came up from the palette'];
    const exam = addDays(B, 60);
    await S.loose(true);
    await fillField(S, /^(plan )?name\b/i, 'Palette Plan');
    await fillField(S, EXAM, exam);
    await fillField(S, START, B);
    const dayField = (d) => new RegExp(`^(?=.*\\b${d}(?:${WEEKDAY_REST[d]})?\\b)(?!.*\\bwork\\b)`, 'i');
    for (const d of WEEKDAYS) await fillField(S, dayField(d), RULE[d]);
    const steps = [];
    for (let i = 0; i < 7 && !recPlans(ws).some((p) => p.exam_date === exam); i++) {
      const scope = (await S.formOpen()) ? 'dialog' : 'editor';
      const next = (await S.find(scope, /^(create( plan)?|make plan|finish|done)$/i, 'button')).find((h) => !h.disabled) || (await S.find(scope, /^(next|continue|preview|see (the )?plan|show (the )?plan)\b/i, 'button')).find((h) => !h.disabled);
      if (!next) break;
      await S.click(next); steps.push(next.name);
      await until(() => (recPlans(ws).some((p) => p.exam_date === exam) ? true : null), 3000, 150);
    }
    await S.loose(false);
    const made = await until(() => recPlans(ws).find((p) => p.exam_date === exam) || null, 8000, 200);
    if (!made) return [false, { pressed: steps, plans: recPlans(ws).length }];
    const phases = await until(() => { const p = recPhases(ws, made.id); return p.length ? p : null; }, 8000, 250) || [];
    const prob = phases.filter((p) => /problem|mixed|hard/i.test(`${p.work} ${p.name}`));
    return [prob.length > 0, { pressed: steps, phases: phases.map((p) => `${p.name} (${p.work}) ${p.start_date} to ${p.end_date}`) }];
  });
});

// ── The workspace the runs start from: made by the app, once ────────────────
const BASE_WORKSPACE = path.join(OUT, 'runs', 'workspace');
let baseMade = null;
async function baseOf() {
  if (baseMade) { if (baseMade.failed) throw new Error(baseMade.failed); return baseMade; }
  const b = (baseMade = { snapshot: '', failed: '' });
  const fixtures = await makeFixtures();
  const S = makeSession(await newRoot('base', fixtures, BASE_WORKSPACE), ZONE);
  try {
    await S.open();
    await makeSubject(S);
    console.log(`[probe] the base workspace was made by the app (zone ${ZONE}, today ${(await S.today()).date}): the subject "${SUBJECT}" from the syllabus, its papers in Study's record: ${recPapers(S.workspace).map((p) => p.name).join(', ')}`);
    await sleep(2000);
  } catch (err) {
    b.failed = `the base workspace: ${String((err && err.message) || err).split('\n')[0].slice(0, 280)}`;
    if (S.page) await S.shot('base-stopped');
    console.log(`[probe] ${b.failed}`);
  } finally {
    await S.close();
  }
  if (b.failed) throw new Error(b.failed);
  b.snapshot = path.join(OUT, 'runs', 'snapshot');
  await fs.rm(b.snapshot, { recursive: true, force: true });
  await fs.cp(BASE_WORKSPACE, b.snapshot, { recursive: true });
  await fs.rename(BASE_WORKSPACE, path.join(OUT, 'runs', 'base', 'workspace-after')).catch(() => {});
  return b;
}

async function main() {
  await fs.mkdir(path.join(OUT, 'shots'), { recursive: true });
  await fs.rm(path.join(OUT, 'runs'), { recursive: true, force: true });
  const t0 = Date.now();
  console.log(`[probe] zone ${ZONE}: today is ${todayIn(ZONE)}, a ${WEEKDAY_LONG[wdIndex(todayIn(ZONE))]}`);
  for (const p of PHASES) {
    if (ONLY && !ONLY.has(p.n)) continue;
    console.log(`\n── ${p.n}. ${p.title}`);
    const tp = Date.now();
    const done = new Set();
    const c = (id, ok, got) => { if (done.has(id)) return; done.add(id); record(id, p.checks[id] ?? '(unnamed check)', ok, got); };
    let S = null; let stopped = '';
    try {
      const b = await baseOf();
      const root = await newRoot(`run-${p.n}`, b.snapshot, BASE_WORKSPACE);
      const zone = p.n === 3 ? ZONE_LATE : ZONE;
      const ctx = { day: todayIn(zone), seed: null };
      if (p.n === 1) ctx.seed = seedPlan(root.workspace, ctx.day);
      if (p.n === 3) ctx.seed = seedLate(root.workspace, ctx.day);
      S = makeSession(root, zone);
      await openApp(S);
      await p.fn(S, c, ctx);
    } catch (err) {
      stopped = String((err && err.message) || err).split('\n')[0].slice(0, 300);
      if (S && S.page) await S.shot(`${p.n}-stopped`);
    } finally {
      if (S) await S.close();
      if (S) await fs.rename(BASE_WORKSPACE, path.join(S.dir, 'workspace-after')).catch(() => {});
    }
    for (const id of Object.keys(p.checks)) if (!done.has(id)) c(id, false, stopped ? `not reached: ${stopped}` : 'not reached');
    console.log(`   (${Math.round((Date.now() - tp) / 1000)} s)`);
  }
  console.log('\n── Over the whole run');
  const isGround = (r) => r.id.startsWith('0.');
  const reached = results.some((r) => !isGround(r) && !KEPT.has(r.id) && r.ok);
  record('Z2', 'no page errors, over a run that reached the piece (a check of the new behaviour passed)', pageErrors.length === 0 && reached, pageErrors.length ? [...new Set(pageErrors)].slice(0, 6) : reached ? 'none' : 'none, but no check of the new behaviour passed');
  const failed = results.filter((r) => !r.ok);
  const ground = results.filter(isGround);
  const kept = results.filter((r) => KEPT.has(r.id));
  const fresh = results.filter((r) => !isGround(r) && !KEPT.has(r.id));
  console.log(`\n[probe] ${results.length} checks: ${results.length - failed.length} ok, ${failed.length} FAIL${failed.length ? ` (${failed.map((r) => r.id).join(' ')})` : ''}`);
  console.log(`[probe] the ground: ${ground.filter((r) => r.ok).length} of ${ground.length} ok; kept from the app as it was (${[...KEPT].join(' ') || 'none'}): ${kept.filter((r) => r.ok).length} of ${kept.length} ok; the new behaviour: ${fresh.filter((r) => r.ok).length} of ${fresh.length} ok`);
  console.log(`[probe] ${Math.round((Date.now() - t0) / 1000)} s; screenshots in ${path.join(OUT, 'shots')}`);
  process.exitCode = failed.length ? 1 : 0;
}
main().catch((err) => { console.log(`[probe] FAIL the probe itself stopped: ${err && err.stack ? err.stack : err}`); process.exitCode = 1; });
