# AI chat: message times, model speed, dates on old chats

**His words (2026-11-12, spelling corrected):** "currently AI chat does
not track the times of messages back and forth, this is annoying. There
also is no way for me to see how fast the model responds (tokens per
second). These are improvements we need to make. Also on old chats
instead of saying how far ago they were, after any day before
yesterday, we really should just use the date." He called it "a needed
update". His go (2026-11-13): "start with AI chat times and speed."

**Shipped 2026-11-13** (in the code and its tests; checked in a hidden
copy of the app, `tests/probes/chat-times-probe.mjs`, 0 problems):

- *Times.* Every message he sends shows its time under it. Today it is
  the time alone ("9:14 PM"); then "Yesterday, 9:14 PM"; then "Nov 11,
  9:14 PM"; another year adds the year. The whole date and time, to the
  second, is on hover. The stamps on screen are rewritten when the day
  turns.
- *Speed, under each answer.* Beside Regenerate and Copy, one small line:
  when the answer was finished, how long it took from the moment he sent
  the message, and tokens a second ("9:14 PM · 20 s · 62.2 tokens/s").
  The line is a button. Opened, it lists where the time went: when the
  first word came, the whole answer, the speed and what it is made of
  (tokens written and the time writing them, reasoning included), the
  prompt the engine read and how long that took, a model that had to be
  loaded first (when that took a second or more), the time spent
  reasoning, the model, and the number of model calls when tools were
  used.
- *Where the numbers come from.* Speed is the engine's own figure: Ollama
  reports, at the end of every call, the tokens it wrote and the time it
  spent writing them, and the answer keeps the sum over its calls. The
  times are the app's clock. An engine that reports no writing time (a
  cloud model, another server) shows the times and no speed; none is
  worked out from the app's clock.
- *Kept.* An answer's timing is saved with it (a new `timing_json` on
  `chat_messages`; a database from before is upgraded in place), so the
  line is there after a restart. Answers from before this was built show
  their time alone: nothing more was ever recorded for them.
- *Dates on old chats.* The chat list says how long ago through yesterday
  ("now", "5m ago", "14h ago", "yesterday") and the date for any chat
  older ("Nov 10", "Nov 13, 2025"). The chat's list only, as he settled.

**Decided by Claude while building, for him to overrule:**

- No line is drawn between messages where the day changes. Each stamp
  carries its own day instead. (This was the entry's one unknown.)
- The time on an answer is when it finished, not when it started.
- "First word" is the first thing the model itself writes, reasoning
  included. The app's own status lines ("Searching the workspace") do not
  count.
- The date format is "Nov 12", with the year when it is not this year
  (he said the format does not matter to him).

**Found on the way, and fixed.** The "Thought for 12s" row above an
answer could be opened by the mouse only. It is a button now: in the Tab
order, Enter or Space opens and closes it, and a screen reader hears
whether it is open. The keyboard audit never met it because no audited
chat had an answer; the audit now has a chat with one
(`seed:chat`, `seed:chat.timing`).

**Owed.** His verdict in the app. One real answer through his own model:
every check so far used a stand-in that replies in Ollama's format (the
field names are from Ollama's API reference), so what his Ollama reports
for his models has not been seen in the line yet.

**Memory handed to each answer, found by meaning: on, for him to try
(2026-12-24).** His pick on the work board (`memory-auto-recall`: "try"),
after his question of how necessary it is and whether other assistants do
it (answered there: not necessary; others do).

- What it does. Before each answer the chat's recall looks through his
  memory files for passages that match the question by meaning and hands
  over up to three, beside the memory files it already handed over. It had
  never run: the search it uses is made with the knowledge index, after
  the chat starts, and the chat looked for it once at its own start. It
  is now looked up at each turn (`src/built-in/chat/main.ts`).
- His switch: `memory.autoRecall` in AI Settings, under Agent, on as it
  comes. Off, nothing is searched before an answer and the AI opens a
  lesson or searches memory only when it decides to.
- Checked: `chat-memory-archive-probe`, three more checks (22 of 22) on
  the real app, hidden: the search is asked once per recall with the
  setting on, not at all with it off, and again when it is back on.
- Not proved here: whether what it finds makes his model's answers
  better. A stand-in answers the embedding calls in the cloud, so only
  that the search runs was seen. His verdict on his machine decides
  whether it stays on.

**Default's real size, and a chat read once (2026-12-31).** His question:
"how well we use the GPU and computer with parallx"; his go, the same day:
"I am aligned with your fixes."

- *Size.* The chat said 256K on Default while the model was given 64K. Now
  what is shown is what is sent, and Default becomes the largest size that
  has really fitted on his card, his own picks included. A Creations thread
  on Auto uses the same size, so the two do not make the model load twice.
- *Reading.* On a local model the whole chat was read again at most
  messages. Each prompt now starts with the last one word for word. Found on
  2026-09-11, paused on his word then, and never put on this list: that is
  why it waited until now.
- `docs/ai/CHAT_CONTEXT_WINDOW.md` has how both work and when a full read
  still happens.
- Checked: `chat-context-reuse-probe`, 12 checks in the real app, hidden,
  with a stand-in for Ollama. Then one run with his real Qwen3.8 at 160K,
  started by mistake and stopped after four minutes: all 11 later requests
  resumed (`restored context checkpoint`), none read the chat from the top.
  A new message still reads again what the tools returned for the message
  before it (5 s after a message that opened eight notes): most likely the model's
  own chat format, which changes there (read from the log, not proved).
- Parked on his word, 2026-12-31 ("don't worry about generate for now"; no
  test runs on his card): Generate keeps its model loaded for a few
  minutes between edits and leaves when chat needs the card; reading
  documents is measured on the card before anything is decided.
