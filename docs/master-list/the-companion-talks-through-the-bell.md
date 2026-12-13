# The companion talks through the bell (agreed 2026-12-09; steps 1 and 2 shipped, 3 and 4 next)

His words: "Currently, things fail, routines run in background and I dont know until I decide to check. I should get a notification that says routine ran successfully or something, or if AI is stuck and needs my input, something that tells me it needs my input." Then: "It does not need to be a separate inbox from the regular notifications we get in app." Then: "lets do it" to the order: saved, replyable bell messages; routine "Done" and "Needs you"; Windows notifications; the urgent level.

Shipped (step 1, the bell):
- Tools can keep things in the bell until he answers (`src/api/notificationFeeds.ts`, `NotificationService.feeds`). They sit under "Waiting on you" at the top, count in the bell's badge until answered (also after the panel is opened), survive Clear All, and come back after a restart because the companion keeps them in its own table.
- A question has a reply box (Enter or Reply). A notice has Do It (when it offers something), Not Now, and Stop Telling Me This. Buttons run the commands `notificationCenter.reply` / `notificationCenter.answer`.
- The companion's notices go to the bell from the core (`src/services/companion/companionBell.ts`, wired in companionBootstrap), so they still reach him with the Agents view turned off. The "N to read" status entry and the Agents icon count for them are gone.

Shipped (step 2, routines):
- When a routine's run ends, a notice says how it went: "Daily Quote finished in 4 min: <its last line>", or "did not finish: <why>". A failure the companion will retry says nothing yet; one out of tries waits in the bell with Try Again, Open in Chat and Not Now.
- Each routine has Tell Me (More menu): When It Finishes (default), Only If It Fails, Never.
- What a routine's run asks or tells him is tied to that routine (each its own notice). His answer starts the routine again at once if it is not done, with his answer in the brief.

How it was checked: an acceptance probe written first by a separate verifier (`tests/probes/bell-companion-acceptance.mjs`, 24 checks, 0 problems on the final build); unit tests (`notificationBellWaiting.test.ts`, a new test in `companionNoticing.test.ts`); full suite and typecheck; touch-drag probe all ok; keyboard audit over 641 screens found nothing on the bell or routines (13 older items elsewhere: Budget chart bars and contrast, Flashcards card id contrast, a segmented "Screen" control, a Study replan dialog trap). Correctness, modularity and access reviewers read the diff; a skeptic reproduced their findings; fixed: questions from one routine merging and one Stop silencing a routine, keyboard focus lost after answering, rows of buttons with no group name.

Reported and left (judged not to matter by the skeptic): a reply that fails on a database error loses its typed words; a failed Run Now before a routine's first slot (or on a routine turned off) is told nowhere but its card; Tell Me: Never also hides a routine out of tries; the bell says "N new" for waiting items; nothing is announced when an answer is sent; the Clear All hint says "every notification"; extensions cannot register a feed yet (needs an api.window entry).

Only his machine can show: real routine runs ending, and a real model asking him something mid-run.
