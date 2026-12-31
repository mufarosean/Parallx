# Chat context window

How a chat's context size is chosen, what the context meter shows, and the
open issues in how the size is kept. Written 2026-09-11 from the code; the
open issues were found by reading it and have not been seen in use.

## How the size is chosen today

The `Ctx` dropdown under the chat input sets a chat's context size.

- A pick is saved on the chat (`contextWindowOverride`, kept in
  `chat_sessions.context_window_override`). It is also written into a single
  provider-wide override on the Ollama provider (`setContextLengthOverride`).
  See `ChatWidget` in `src/built-in/chat/widgets/chatWidget.ts`: the picker's
  `onPick`, and `setSession`, which pushes the chat's own value (or 0) each
  time a chat is shown.
- **With no pick and no workspace default ("Default")**, one function answers:
  `OllamaContextSizes.sizeFor` (`src/built-in/chat/providers/ollamaContextSizes.ts`).
  The request, the turn's token budget, the meter and a Creations thread on
  Auto (`lm.getModelInfo().defaultContext`) all read it, so what the meter
  says is what the model was given. In order:
  1. the size the model is loaded at (another would make Ollama load it again);
  2. the largest size known to fit on this card;
  3. its own length capped at 65536.

  A size once picked is not a default: it may have been a small one for a
  quick task. A background call that names no size also falls back to the
  size last named, so it does not make the model load again.
- **"Known to fit" is learned from real loads, never guessed.** When the app
  sees a model loaded above 64K and wholly on the card, it reads the card
  (`runtimes:cards`); with at least 768 MiB still free, that size becomes the
  model's default and is kept (`chat.contextFits`). His own picks teach it.
  The card is read because Ollama can call a load "on the card" after Windows
  has moved it off: a 31B model at 131072 was reported so and wrote 4 tokens
  a second. A default later seen spilling goes back to 64K. Nothing is loaded
  or reloaded for this: a new default is used at the next load.
- **A first load that spills is corrected** (`ollamaContextFit.ts`): the size
  that fits is worked out from Ollama's numbers and the request sent again
  once at that size. A size the user names is never changed.
- Measured on his card, 2026-12-31: Qwen4 at 262144 sits wholly on the card
  with 1.3 GB free, and read its first prompt at 903 tokens a second (826 to
  842 at 65536).
- A call that names no size runs at the engine's loaded size (the engine
  broker's loaded shape, `docs/AGENT_RUNTIME_DESIGN.md` §3); a call that
  names one keeps it and becomes the loaded shape. A request never leaves
  without `num_ctx`: Ollama's own default for a sizeless request is whatever
  its app setting says, 262144 on the owner's machine.
- Each turn, the runtime reads that provider-wide value, not the chat's own
  field. `buildOpenclawTurnContext` (`src/openclaw/participants/openclawDefaultParticipant.ts`)
  calls `getModelContextLength()`, which reaches `OllamaProvider.getCachedContextLength`.
  That function returns the override when it is set. Otherwise it returns the
  model's length as Ollama reports it, and 0 if none is known yet. A 0 becomes
  8,192.
- The resulting number is the turn's token budget. It is sent to Ollama as
  `num_ctx`, and compaction runs at 80% of it (85% inside a tool loop). The
  context meter divides by the same number (`ChatDataService.getContextLength`).

Evidence that the pick reaches the model: with `Ctx: 160K`, `ollama ps` listed
`qwen3.8:27b` at context 163840, and Ollama's `llama-server.exe` was running
with `-c 163840` (2026-09-11).

## What Ollama's log shows (2026-09-11)

- **Graphics memory at `Ctx: 160K`.** For `qwen3.8:27b`, Ollama reserved:
  - 15.0 GB for the weights;
  - 10.0 GB for the 160K context cache;
  - about 3 GB more: the vision module (up to 1.1 GB), the speculative-draft
    cache (0.6 GB), recurrent state (0.7 GB) and working buffers.

  Measured per process, that came to 29.2 GB of the RTX 5090's 32.6 GB.
  `ollama ps` reported 18 GB. The context cache grows with the context size,
  so a smaller `Ctx` frees graphics memory in proportion.
- **Model reloads.** On 2026-09-10 and 2026-09-11 the same model was loaded
  many times at 262,144 tokens (its maximum), alternating with 163,840.
  `qwen3.6:latest` was also loaded at 262,144 in between, and each switch
  unloads and reloads a model. At 262,144, 16 of the 66 layers and 4 GB of the
  context cache went to system RAM (`offloaded 50/66 layers to GPU`), which
  is slower. Traced the same day: Ollama's own Context Length setting is
  262,144 (its app settings), so any request that names no size loads the
  model at its full length. Two sources did that:
  - **Parallx's launch warm-up.** It loaded the first model Ollama lists, with
    no size. It now warms the model and size the chat last used, and every
    request names a size (`OllamaProvider`: `setWarmupTarget`, and the
    last-size fallback in `sendChatRequest`).
  - **A live test in the unit suite.** `tests/unit/autonomyValueProbe.test.ts`
    sent two requests to `qwen3.6:latest` on every full test run: 345 and 695
    tokens, no size, and no cap on length. The first ran until its
    110-second timeout. The test now runs only when `PROBE_MODEL` names a
    model.

## The context meter (fixed 2026-09-11)

The percentage under the chat input (`src/built-in/chat/widgets/chatTokenStatusBar.ts`):

- **Base:** the size the model reported for the most recent answer
  (`promptTokens`, which already reflects any compaction) plus that answer's
  length (`completionTokens`). Only the message just sent, and the answer
  while it streams, are estimated on top.
- **Saved:** these counts are kept with each answer
  (`chat_messages.prompt_tokens`, `completion_tokens`), so a reopened chat
  shows the real number.
- **Before any count exists** (a new chat, or one saved before 2026-09-11):
  it estimates at characters ÷ 4. History counts only up to 30% of the window,
  the most the context engine sends (`computeElasticBudget`,
  `src/openclaw/openclawTokenBudget.ts`). Compaction never rewrites the chat's
  visible history, so estimating all of it overstated the size. That is what
  showed 100% after a compaction, and again after a restart.

## Reading a chat once (2026-12-31)

A local engine reuses what it has read only while the new prompt starts like
the last one, and models such as Qwen3.8 can resume only at the end of an
earlier prompt. Parallx used to rebuild the history from the saved words, so
the clock, the screen line, the attached files and the standing context of
the last message vanished from it, and the whole chat was read again: 19
times for Qwen3.8 between 26 and 31 December, about 18 seconds each.

Now, on a local model, each message stays in the prompt as it was sent
(`src/openclaw/openclawSentPrompt.ts`):

- standing context sections that have not changed are not sent again; a plan
  that ended, or rules that applied to one message, are said to be over;
- the memory index keeps the text the chat began with, and what changed since
  is sent as a note;
- this material may take 20% of the window. Past that the oldest goes, down
  to half: one full read, then none for a while. A summary drops all of it.

A full read still happens after the model was unloaded, after a summary, when
a tool is loaded into the chat (the tool list comes first in the prompt), and
at midnight (the date). Cloud models and background runs are as before.
`tests/probes/chat-context-reuse-probe.mjs` holds both this and the size.

## Open issues

All three come from the provider-wide override standing in for the chat's
own choice. None of them changes what the dropdown shows.

### 1. Changing a setting resets the context size

- **Any AI Settings change.** `UnifiedAIConfigService` fires its change event
  on every change (`_fireChange`), and also when a workspace's AI settings
  load (`loadWorkspaceConfig`). The listener in `src/built-in/chat/main.ts`
  (after the default model is set) writes Settings → Model → Default Context
  Length into the override, or 0, which means the model's maximum. Whether
  the load-time event lands before or after a restored chat pushes its own
  size has not been checked.
- **Any `chat.*` setting change:** font size, font family, default mode, or
  the Ollama address. The configuration listener next to `applyFontSettings`
  in `src/built-in/chat/main.ts` reads `chat.contextLength`. That key is
  deliberately unregistered (`src/tools/builtinManifests.ts`), so it reads 0,
  and the size falls back to the model's maximum.
- **What happens:** until the user switches chats or picks a size again, each
  turn asks Ollama for a different context than the one picked. For a large
  local model that means more graphics memory, which can make it spill out of
  the card and slow down. Compaction also comes later than expected. The meter
  follows the new number, so it does not look wrong.

### 2. Default Context Length does nothing for chats

Settings → Model → Default Context Length says it sizes new chats. It is
applied once at startup (`setContextLengthOverride(configuredContextLength)`
in `src/built-in/chat/main.ts`). Showing any chat without a size of its own
then writes 0 (`ChatWidget.setSession`), so chats run at the model's maximum.

### 3. Claude with `Ctx` on Default gets an 8,192-token budget

For a Claude model, `getModelContextLength()` still asks the Ollama provider
(`ChatDataService.getModelContextLength`). Ollama does not know the model, so
nothing is cached and it returns 0. The turn then falls back to 8,192
(`buildOpenclawTurnContext`), and compaction runs at about 6,500 tokens. The
meter's own lookup returns 0 too, so it shows 0%. Claude's real limits
(1,000,000 or 200,000 tokens) are already known to `LanguageModelsService`,
but this path doesn't use them. Picking a size in the dropdown avoids the
problem.

## Proposed fix

One resolver for a chat's context size, read by the turn budget, `num_ctx`
and the meter alike:

1. the chat's own pick (`contextWindowOverride`);
2. otherwise Default Context Length;
3. otherwise the model's real limit, from `LanguageModelsService` (Claude
   included);
4. otherwise 8,192.

Settings changes would then stop writing the provider-wide override. The
resolver would need tests for each issue above.
