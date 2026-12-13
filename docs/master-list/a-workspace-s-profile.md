# A workspace's profile: who you are and what it is for, in its own files

**Not agreed: an idea to develop.** His words (2026-11-28): "We need to
change something about home. Currently, Home is scoped to ask user their
name and that name is persisted across workspaces. I think this is a bad
design. We will chat about this more, but my idea is that we have a user
doc, currently our files that chat uses soul, user, memory, etc.. Are all
markdown files. We could change this and create more accessible ways to
edit these files. We know that these are important. Is it possible to
create UI for these things. so something like the name of the user
becomes an environment variable, this is just an idea. We would not
change anything about the way the app is built, just how information is
set up for those files. Imagine user creates new workspace, we take them
through a set of welcome settings. The app asks their name, if they want
to override default name of workspace (Default is folder name), they can
enter some information about themselves, name, age, occupation, their
objective for the workspace, extensions and tools they want to enable,
set their appearance, etc. This is a bigger design question, but this
essentially would walk the user through what they need. they can list
the skills in their workspace, decide the ones they want to enable. We
can discuss this further." Then: "yes, add to master list, but we have
to develop the idea more. simplify. Really think about it."

**What the app does today (read in the code, 2026-11-28):**
- Home's name is the setting `home.name`, scope `user`
  (`src/built-in/home/homeSettings.ts`): one value for every workspace.
- The chat never reads it. It reads `.parallx/USER.md` per workspace
  (`src/services/promptFileService.ts`), beside `SOUL.md` (personality),
  `AGENTS.md` (what the workspace is for), `TOOLS.md`, `rules/*.md`, and
  `.parallx/memory/MEMORY.md` with its lessons
  (`src/services/workspaceMemoryService.ts`). So "who you are" has two
  homes that do not know each other: Home can greet a name the AI has
  never seen.
- None of these files has a screen. AI Settings
  (`src/aiSettings/ui/sections/`) covers models, agents, tools and MCP,
  not personality, you or memory. A Markdown file opens in a preview
  (`src/editor/panes/markdownEditorPane.ts`) that does not show or edit
  frontmatter; the prompt files already parse frontmatter for rules.
- The workspace's name is the first folder's name unless renamed
  (`workspaceService`, `onDidRename`).
- "Introduce This Workspace To The AI" went with Welcome when Home was
  built (Home's question 5 above).

**The simplest shape found so far (Claude's, for him to develop):**
three parts, each small, nothing about how the app is built changed.
1. *Properties on Markdown files.* A file whose top has frontmatter shows
   it as fields you can edit, above the text, and writes back to the
   file. Generic: every note gains it. `USER.md` gets `name`, and
   whatever else he adds (age, occupation); the body stays free text.
   The AI's files become editable without knowing YAML, and they stay
   files he can open, diff and keep.
2. *The name lives in the workspace, in `USER.md`.* The core reads the
   profile from it (his "environment variable": one value every tool
   reads through the core, none reading the file itself); Home greets
   with it; `home.name` goes. A new workspace's `USER.md` starts as a
   copy of the one he filled last, so the name is typed once ever, yet
   each workspace owns its copy and changing one changes no other.
3. *A new workspace asks four things on one page* (a workspace is new
   when it has no `.parallx/USER.md` or `AGENTS.md`): your name (filled
   from the last one), the workspace's name (the folder's by default),
   what it is for in a sentence (to `AGENTS.md`), and which tools and
   extensions to turn on (the list comes from what is installed, so the
   core names none). Done, or skip, which writes nothing. Changing any of
   it later is opening the file, which now has its fields.

**Set aside to keep it simple, and why:**
- A store of your profile across workspaces: a copy at creation gives
  the convenience without the coupling he called bad design.
- A many-step wizard: the more it asks, the more is skipped; age,
  occupation and personality are in the files' fields instead.
- Appearance in the walk: it is the app's, not the workspace's, and
  already set once.
- Skills in the walk: a new workspace has none of its own; the tools
  turned on bring theirs.
- A page that edits the files apart from the files: properties do it
  where the file is.
- Real operating-system environment variables: invisible, and the app
  could not edit them.

**Later, if wanted:** the objective read by his local model to suggest
the tools to tick; the AI asking the questions instead of a form; a
"What the AI Knows" page over the memory lessons, to read, correct or
delete them.

**Open for him:**
1. Name once with a copy per workspace (as above), or one name for all?
2. Should existing workspaces get the four questions once?
3. Does the AI's personality (`SOUL.md`) belong in the four, or only in
   its file?
4. Is properties-on-Markdown wanted for every note, or only for the AI's
   files?

**Before it is built:** read how the best products handle a profile and
first-run setup (the `research-bar` skill), then mock-ups for his picks.
