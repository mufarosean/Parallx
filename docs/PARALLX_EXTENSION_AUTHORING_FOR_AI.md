# Parallx Extension Authoring Guide — For Local AI Models

> **Audience.** A small local language model (3B–14B parameters).
> **Goal.** Generate a working Parallx extension from a user's natural-language request without reasoning.
> **Method.** Copy a template, fill blanks, follow checklists. Do not invent APIs. Do not import from `src/`.

---

## 0. How to use this document

1. Read Section 1 to understand what an extension is.
2. Read Section 2 to pick the **template** that matches the user's request.
3. Read Section 3 (Manifest Reference) and Section 4 (API Reference) to fill in the template.
4. Read Section 5 (Patterns) for the most common code blocks. Copy them verbatim.
5. Read Section 6 (UI Design Rules) — every visual choice MUST follow these. Do not improvise styles.
6. Read Section 7 (Forbidden) before emitting any code.
7. Output exactly two files: `parallx-manifest.json` and `main.js`. Never output anything else unless the user asks for SQL migrations (Section 5.3) or icons.

---

## 1. What a Parallx extension is

A Parallx extension is a folder with two required files:

```
my-extension/
├── parallx-manifest.json   ← required, declares identity + contributions
└── main.js                 ← required, exports activate() and deactivate()
```

Optional files:

```
my-extension/
└── db/
    └── migrations/
        ├── ext_001_initial.sql
        └── ext_002_add_table.sql
```

Where extensions live:

| Location | Purpose |
|---|---|
| `<repo>/ext/<name>/` | Development. Loaded automatically when running from source. |
| `<APP_ROOT>/data/extensions/<id>/` | Installed extensions. Loaded at startup. |

**The user installs an extension by:**
1. Running command `Tools: Install Tool from File…` from the command palette.
2. Picking a `.plx` file (a zip of the extension folder, renamed `.plx`).

**Lifecycle.**
- On startup, Parallx scans both directories for `parallx-manifest.json`.
- It reads each manifest, registers the contributions, then waits for an activation event.
- When an activation event fires, it dynamically `import()`s `main.js` and calls `activate(api, context)`.
- On shutdown or uninstall, it calls `deactivate()`.

---

## 2. Pick a template

Match the user's request to **exactly one** of these templates. If no template fits perfectly, pick the closest one and adapt only what the user explicitly asked for.

| User asks for… | Template |
|---|---|
| "a sidebar view that shows X" | **T1: Sidebar View** |
| "a button in the activity bar that opens X" | **T2: Activity Bar Container + View** |
| "a page for X", "a tab that shows X", "screens for X" (anything drawn in a tab) | **T3: A Tool with Places** |
| "a command that does X", "a command palette entry" | **T4: Command Only** |
| "a tool the AI chat can call" | **T5: Chat Tool** |
| "a status bar item showing X" | **T6: Status Bar Item** |
| "an extension that uses Gmail / MCP" | **T7: MCP Consumer** |
| "an extension that runs every N minutes" | **T8: Cron Job** |
| "an extension that stores data" | **T9: Database** (combine with T1–T3) |

Each template is defined in Section 8. A tool's screens are always places in
its one tab (Section 4.3b); only a thing the person made or opened gets a tab
of its own.

---

## 3. Manifest reference (`parallx-manifest.json`)

### 3.1 Required fields (always include)

```json
{
  "manifestVersion": 1,
  "id": "<publisher>.<name>",
  "name": "<Human-Readable Name>",
  "version": "0.1.0",
  "publisher": "<publisher>",
  "description": "<one sentence>",
  "main": "main.js",
  "activationEvents": ["onStartupFinished"],
  "engines": { "parallx": "^0.1.0" },
  "contributes": { }
}
```

### 3.2 Field rules (deterministic)

| Field | Rule |
|---|---|
| `id` | Lowercase. Must contain exactly one dot. Example: `acme.todo-list`. Must be globally unique. |
| `name` | Title Case. Shown in the Tool Gallery. |
| `version` | Semver. Start at `0.1.0`. |
| `main` | Always `"main.js"`. Do not change. |
| `activationEvents` | Pick from Section 3.3. **Default: `["onStartupFinished"]`**. |
| `engines.parallx` | Always `"^0.1.0"`. Do not change. |

### 3.3 Activation events (pick one or more)

| Value | Fires when |
|---|---|
| `"*"` | At startup, before workbench is ready. **Avoid** unless required. |
| `"onStartupFinished"` | After workbench is ready. **Default for most extensions.** |
| `"onCommand:<commandId>"` | First time the command is invoked. |
| `"onView:<viewId>"` | First time the view is opened. |

### 3.4 Contributions

Every contribution is a JSON object inside `contributes`. **All keys are optional** — only include what the extension uses.

#### `contributes.commands`

Declares command IDs. Each command must also be registered at runtime via `api.commands.registerCommand(id, handler)` in `activate()`.

```json
"commands": [
  { "id": "myExt.doThing", "title": "Do The Thing", "category": "My Ext" }
]
```

| Field | Required | Notes |
|---|---|---|
| `id` | yes | Unique. Convention: `<extId>.<verb>`. |
| `title` | yes | Shown in command palette. |
| `category` | no | Groups items in palette. Use the extension's display name. |
| `icon` | no | Lucide icon ID (Section 4.7). |
| `keybinding` | no | E.g. `"Ctrl+Shift+D"`. |
| `when` | no | Context expression. |

#### `contributes.icons`

Icons the extension draws itself, for the rare mark no registry icon fits (typically its activity-bar icon). Prefer a Lucide id (Section 4.7); bring an icon only when none fits.

```json
"icons": [
  { "id": "px-myext", "svg": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"12\" cy=\"12\" r=\"8\"/></svg>" }
]
```

| Field | Required | Notes |
|---|---|---|
| `id` | yes | Non-empty string. Convention: `px-<extId>`. Any `icon` field (view container, command, `api.icons.*`) can then name it. |
| `svg` | yes | Complete `<svg>…</svg>` markup: must start with `<svg` (leading whitespace allowed). Draw in `currentColor`, 24×24 viewBox, 2px stroke, like Lucide, so it follows the theme. |

- The validator rejects a non-array `icons`, an entry that is not an object, an empty or non-string `id`, and an `svg` that is not `<svg>` markup.
- The icons exist only while the extension runs: registered as it starts (before its view containers, so they can name them) and removed when it is turned off.
- An extension cannot replace an icon that already exists. If `id` is a core icon (or one another tool registered first), that entry is skipped with a console warning and the existing icon stays. Pick an id of your own.

#### `contributes.viewContainers`

A **view container** is a slot in the activity bar (left edge icons). Use this when the extension needs its own activity-bar icon. Otherwise, attach views to a built-in container.

```json
"viewContainers": [
  { "id": "myExt-container", "title": "My Ext", "icon": "wallet", "location": "sidebar" }
]
```

| Field | Required | Notes |
|---|---|---|
| `id` | yes | Globally unique. |
| `title` | yes | Tooltip on the activity bar icon. |
| `icon` | yes | Lucide icon ID, or the `id` of an icon from `contributes.icons`. |
| `location` | yes | One of `"sidebar"`, `"panel"`, `"auxiliaryBar"`. Use `"sidebar"` for activity bar. |

#### `contributes.views`

A **view** is rendered content inside a container. Multiple views may share a container.

```json
"views": [
  { "id": "myExt.main", "name": "My Ext", "defaultContainerId": "myExt-container" }
]
```

| Field | Required | Notes |
|---|---|---|
| `id` | yes | Globally unique. |
| `name` | yes | View title. |
| `defaultContainerId` | yes | Either your own `viewContainers.id`, or one of the **built-in containers** below. |

**Built-in container IDs (reuse instead of creating your own):**

| ID | Where it lives |
|---|---|
| `view.explorer` | File explorer sidebar |
| `view.canvas` | Canvas pages sidebar |
| `view.chat` | AI chat sidebar |

#### `contributes.editors`

Declares an editor type that opens as a tab: a kind of **thing** (a deck, a
character). Your screens are not editor types: they are places (Section 4.3b),
and `api.places.register` makes their one tab itself.

```json
"editors": [
  { "typeId": "myExt.deck", "displayName": "Deck" }
]
```

The runtime must call `api.editors.registerEditorProvider("myExt.deck", { createEditorPane })`.

#### `contributes.configuration`

Declares user-facing settings. Stored per-workspace and editable in **Settings**.

```json
"configuration": [
  {
    "title": "My Ext",
    "properties": {
      "myExt.endpointUrl": {
        "type": "string",
        "default": "https://api.example.com",
        "description": "API endpoint."
      },
      "myExt.intervalMinutes": {
        "type": "number",
        "default": 30,
        "minimum": 1,
        "maximum": 1440,
        "description": "Refresh interval."
      },
      "myExt.mode": {
        "type": "string",
        "enum": ["auto", "manual"],
        "default": "auto",
        "description": "Refresh mode."
      }
    }
  }
]
```

Read at runtime with `api.workspace.getConfiguration("myExt").get("endpointUrl")`.

Property `type` must be one of: `"string"`, `"number"`, `"boolean"`, `"object"`, `"array"`.

#### `contributes.menus`

Adds command entries to specific menus.

```json
"menus": {
  "commandPalette": [{ "command": "myExt.doThing" }],
  "view/title":     [{ "command": "myExt.doThing", "when": "view == myExt.main" }],
  "viewContainer/title": [
    { "command": "myExt.refresh", "title": "Refresh", "group": "1_actions",
      "when": "activeViewContainer == 'myExt-container'" }
  ]
}
```

Locations: `commandPalette`, `view/title`, `view/context`, `menubar/tools` (the Tools menu, `title` is the label), and `viewContainer/title`: the More Actions (`⋯`) menu in the sidebar header. Its items always say which container they belong to with `when: "activeViewContainer == '<your container id>'"`, or they would show under every container. And `editor/title`: the More Actions menu of an editor pane. It is on the PDF viewer (`⋯` in its toolbar) and on the text and code editors (a More Actions button at the right of their status line, shown only while some tool has an entry for that file; the palette's Show Editor Actions opens the same menu). Its items say which editor they belong to with `when`: `activeEditor == 'parallx.editor.pdf'` or `activeEditor == 'parallx.editor.file'` (text and code). The clause is read with that pane's own file, so it may also use `resourceExtname` (`'.md'`), `resourceFilename` and `resourceScheme`, for example `"when": "activeEditor == 'parallx.editor.file' && resourceExtname == '.md'"`. The row shows your extension's name at the right. The command is called with one argument: `{ uri, fsPath, page }` from the PDF viewer (the file's URI string, its path, the current 1-based page), `{ uri, fsPath }` from the text and code editors (no `page`). Items are sorted by `group`; an item whose command is not registered is not shown. Like every contribution, they leave when the extension is turned off.

#### `contributes.keybindings`

```json
"keybindings": [
  { "command": "myExt.doThing", "key": "Ctrl+Alt+T" }
]
```

#### `contributes.statusBar`

Declares static status-bar entries. (For dynamic ones, use `api.window.createStatusBarItem()` instead.)

```json
"statusBar": [
  { "id": "myExt.status", "name": "My Ext", "text": "$(circle) Ready",
    "tooltip": "My Ext", "command": "myExt.doThing", "alignment": "left", "priority": 100 }
]
```

---

## 4. API reference (the `api` argument to `activate`)

Every extension's `activate(api, context)` receives:
- `api` — the namespaced API object below. Frozen. **Never mutate.**
- `context` — `{ subscriptions: IDisposable[], globalState: Memento, workspaceState: Memento, toolPath: string, toolUri: string }`.

**Cleanup rule:** every disposable returned by an `api.*` call MUST be pushed onto `context.subscriptions`. The host disposes them on shutdown.

### 4.1 `api.commands`

```js
api.commands.registerCommand(id, handler)        // → IDisposable
api.commands.executeCommand(id, ...args)         // → Promise<any>
api.commands.getCommands()                       // → Promise<string[]>
```

`handler` is `(...args) => any | Promise<any>`. Return value is delivered to `executeCommand`'s caller.

### 4.2 `api.views`

```js
api.views.registerViewProvider(viewId, { createView(container) { /* return IDisposable */ } })
api.views.setBadge(containerId, { count: 3 })   // or { dot: true } or undefined
api.views.onDidPressContainer(containerId, () => {})   // the person's own press of the container's icon; returns IDisposable
```

`createView(container)` receives a real `HTMLElement`. Append children to it. Return a disposable that cleans up listeners.

### 4.3 `api.editors`

For **things** only: a tab of its own for something the person made or opened
(Section 4.3b says which is which). A screen of your tool is a place and never
opens through `openEditor`. Give every tab an icon: `icon` on `openEditor`,
and `icon` on the provider for a tab restored with none.

```js
api.editors.registerEditorProvider(typeId, { createEditorPane(container, input) { /* return IDisposable */ } })
                                                                 // optional icon: 'px-graph' (registry id), shown on a tab of this type
                                                                 // whose own icon the registry lacks (saved before the icon changed)
                                                                 // optional oneTab: true, this type's tabs share one place in the tab row
                                                                 // (the one shown last); list them yourself in a view of your tool
                                                                 // optional ribbon: false, no row above the pane (it draws its own)
                                                                 // optional newTab: { title, command, icon? }, a + right after the last
                                                                 // tab of every tab row (a browser's New Tab), gone when your tool stops
api.editors.openEditor({ typeId, title, icon?, instanceId?, replace? })   // → Promise<void>; replace: an open editor's id
                                                                 // whose tab the new one takes (a page to its parent, in one tab)
api.editors.registerFileEditor(typeId, { extensions, iconHtml? }) // while your tool runs, files with these extensions open in your editor;
                                                                 // the pane's input.instanceId is 'file:' + the file's path
                                                                 // (the Explorer closes the tab when the file is deleted and reopens it
                                                                 // under the new name after a rename or a move; never write a file back
                                                                 // that is no longer there)
api.editors.closeEditor(editorId)                                // → Promise<boolean>
api.editors.openFileEditor(uri, { pinned?, reveal?, side? })     // open a file in its editor
// reveal: { page?, quote? } (PDF), { line?, endLine? } (text), { sheet?, cell? } (spreadsheet, A1 cell);
// applied once the file has loaded. side: true opens it beside the active editor (the group to
// its right, split when there is none); a file already open is shown where it is
api.editors.openEditors                                          // readonly array of descriptors: { id, name, description, isDirty, isActive, groupId,
                                                                 //   isShowing, typeId, filePath?, status?, position? }. position: { page, pages },
                                                                 //   where the reader is, when the editor reports it. isShowing: it is the editor in front in its
                                                                 //   group (what a person sees there; one per group). filePath: the file it shows
api.editors.onDidChangeOpenEditors(listener)                     // → IDisposable
api.editors.setEditorStatus({ typeId, instanceId }, 'p. 214')    // → boolean. Your open editor's live word (up to 24 characters:
                                                                 //   "24 due", "3 of 12"), shown beside it where open editors are
                                                                 //   listed. Yours only; undefined clears it; false if it is not open.
api.editors.setEditorPosition({ typeId, instanceId }, { page, pages })   // → boolean. Where the reader is in your open editor with pages;
                                                                 //   it shows as the descriptor's position. Any editor may report one
                                                                 //   (the PDF viewer does, as the pages turn), none must. Yours only.
const bar = api.editors.createEditorBar(editorId, { label: 'Study session' })   // a bar over an open editor (any editor's id from
                                                                 //   openEditors), above it while it is in front, hidden while another
                                                                 //   tab is; undefined when it is not open. Fill bar.element with kit
                                                                 //   controls. bar.onDidClose(fn) fires when that editor closes (the bar
                                                                 //   is gone); bar.dispose() takes it away; your tool off takes it too.
```

`instanceId` lets you open multiple panes of the same `typeId`. Same `typeId+instanceId` means the existing tab is focused, not duplicated. The id is namespaced per tool and type under the hood, so `'main'` is safe even though every other extension also uses `'main'` — you can never collide with (or be blocked by) another tool's tabs.

### 4.3b `api.places` — how a tool moves: places in one tab, things in their own

(`parallx.places.register` and the rest of the `places` namespace in
`src/api/parallx.d.ts`.) Every tool moves the same way,
and the core does the moving. Write to this; do not add it later.

**Places and things.** Sort every screen of your tool with one test:

| It is a… | Test | Where it opens |
|---|---|---|
| **place** | a screen of the tool: a list, a calendar, a stats page, a settings page, a module, a form with a page of its own (New Quiz) | the tool's ONE tab, named for the place; its address is `parallx://place/<tool>/<place>?<params>` |
| **thing** | something the person made or opened: a deck, a character, a quiz being taken, a chat, a file | a tab of its own, through `api.editors.openEditor` (Section 4.3) |

A form or a detail over a place (New Task, an event's details) is neither: it
is a popover over the place (below). When in doubt, it is a place.

**What the core does, so you do not:** it keeps the tool's one tab and names
it for the place, with your icon (a tab always has one); it draws the trail in
the bar under the tabs (`My Tool › Stats`), each crumb going there in the same
tab; it records every move for **Back and Forward** (Alt+Left, Alt+Right, the
mouse's side buttons, the arrows at the trail's start); it gives every place an
address that `api.links.open`, a link in a page and the chat open; it puts the
keys on your page header's title after a move; it offers **Open in Its Own
Tab** on the tab's menu, and a second tab on Ctrl+click of a place link or
a crumb (or `api.places.open(…, { newTab: true })`, when he asked for one:
a place never gets a second tab otherwise); it restores the tab on its place. Turned off, your
places, their tabs and their addresses go.

So never write: a router of your own, a tab per screen, your own tab names, a
breadcrumb or a back link (the page header's `back` is not for a place: the
trail does it), a history of your own, or keys for Alt+Left/Right.

```js
context.subscriptions.push(api.places.register({
  id: 'mytool',                       // the address segment: lower-case letters, digits, dashes
  title: 'My Tool',                   // the trail's first crumb
  icon: 'calendar',                   // registry icon id (yours from contributes.icons): the tab's and the first crumb's
  places: [                           // the first is where the tool opens
    { id: 'home', title: 'All Decks' },
    { id: 'stats', title: 'Stats' },  // a place with params: { place: 'stats', params: { year: '2026' } }
  ],
  editorType: 'mytool',               // optional, defaults to id: a tool moving onto places keeps its old type so saved tabs open
  formerTabs: {                       // optional: an older build opened a tab per screen under another editor type;
    editorType: 'mytool.screen',      // each saved one whose instanceId names a place comes back as that place in
    placeOf: (instanceId) => ({ place: instanceId }), // the one tab (two make one); undefined: restored as saved.
  },                                  // Several older types: a list of these, one each.
  titleOf: (loc) => loc.place === 'stats' && loc.params?.year ? `Stats ${loc.params.year}` : undefined, // optional: the tab's name (default: the place's title)
  trailOf: (loc) => loc.place === 'home' ? [] : [ // optional: the steps after the tool, the last where the tab is;
    { label: 'Stats', location: { place: 'stats' } }, // [] on a front page: the tool's crumb alone. Default: the place alone.
    // a step that is a thing, not a place (the deck a card was opened from) gives open instead of location:
    // { label: 'Spanish', open: ({ newTab }) => openDeck('spanish', { newTab }) },
  ],
  createView(container, host) {       // once per tab: draw into container
    return {
      async show(loc) {               // draw loc.place with loc.params; resolve once it is on screen
        container.replaceChildren();
        api.ui.createPageHeader(container, { title: 'Stats' }); // every place starts with the kit's page header
      },
      saveViewState() { return { scroll: container.scrollTop }; }, // optional: what the drawing keeps across a switch
      restoreViewState(state) { if (state) container.scrollTop = state.scroll; }, // of tabs (not in the address)
      dispose() { container.replaceChildren(); },
    };
    // host.go({ place, params })      a link on your page moves this tab (named, trailed, a step of Back, keys on the title)
    // host.replace({ place, params }) your page changed where it is by itself (a filter chosen): recorded, not redrawn
    // host.editorId                   this tab's id: a draft on a place that became a thing (a new deck that got a
    //                                 name) opens with api.editors.openEditor({ ..., replace: host.editorId }) in its spot
  },
}));

api.places.open({ tool: 'mytool', place: 'stats', params: { year: '2026' } }); // → Promise<boolean>; no place: the tab as it is
api.places.open('parallx://place/mytool/stats', { newTab: true });              // an address; newTab: a tab of its own
api.places.addressOf('mytool', { place: 'stats' })   // → 'parallx://place/mytool/stats'
api.places.current('mytool')                         // → where your tab in front is, { place, params } | undefined
api.places.onDidMove(({ tool, location }) => { /* mark your column */ })
```

**The address and the view's state.** Put in `params` what a link should
open on (a list's filter, a module, a day); keep in `saveViewState` what is
only where the person left it (scroll, a step of a story). A way in that names no
params opens the place as it was left.

**Every way in goes to the place.** Your commands, column rows, Home cards,
dashboard widgets and links all call `api.places.open` (or `host.go` from your
own page), so each lands on the place in the one tab and is a step of Back.

**Things.** Open one with `api.editors.openEditor({ typeId, title, icon, instanceId })`
(the same `instanceId` again shows the open tab, never a second). When its
pane is drawn (again after a restart), give it its trail and, when the name
changes, its tab's name:

```js
api.places.setTrail(input.id, [                      // → false when that tab is not open, is a place tab, or you have no places
  { label: 'All Decks', location: { place: 'home' } }, // a place goes there in your tool's tab (Ctrl+click: its own)
  { label: 'Spanish' },                              // the last is the thing; a step with no location and no open is only a name
]);                                                  // undefined clears it. The bar shows `My Tool › All Decks › Spanish`.
api.places.setTitle(input.id, 'Spanish Verbs')       // → boolean. The thing was renamed, or a restored tab's saved name is
                                                     //   stale. Yours only; false for a place tab or one not open.
```

A thing's page starts with the kit's page header too (its name as the title).

**Your column.** Each row is a place link and the row of the place the tab is
on carries the one shared mark:

```js
api.ui.bindPlaceLink(row, api.places.addressOf('mytool', { place: 'stats' })); // Ctrl+click and its menu: Open in Its Own Tab
api.ui.bindPlaceLink(rowWithItsOwnMenu, address, { menu: false }); // a row with actions of its own keeps its menu; Ctrl+click only
api.places.onDidMove(({ tool, location }) => {
  if (tool === 'mytool') for (const r of rows) api.ui.markCurrent(r, r.dataset.place === location.place); // aria-current="page" + px-current
});
```

Mark from `api.places.current('mytool')` when the column is drawn too.

**Forms and details over a place.** New Task, an event's details, a quick
edit: draw it as a popover over the place (an element in your container with
`role="dialog"`, `aria-modal="true"` and an `aria-label`; `api.ui.keepTabInside`
while it is open; Escape closes it). It is
not a tab, not a place and not a step of Back; the tab, its name and the
trail stay. When it opens, note what had the keys (`document.activeElement`)
and move them into it (its first field); when it closes, give the keys back to
what had them, or to the same control drawn again (the element with its scene
id, `[data-px-id="<id>"]`), or to the page header's title.

**Back and Forward** belong to the core. Do not bind Alt+Left, Alt+Right or
the mouse's side buttons, and do not keep a list of where the person has been: move
through `host.go` and `api.places.open` and each move is a step. (The
Browser's web view keeps Alt+Left for its own pages; that is the one case.)

### 4.4 `api.window`

```js
api.window.showInformationMessage(msg, ...actions)   // returns the picked action or undefined
api.window.showWarningMessage(msg, ...actions)
api.window.showErrorMessage(msg, ...actions)
api.window.showInputBox({ prompt?, value?, placeholder?, password? })   // → Promise<string|undefined>
api.window.showQuickPick(items, { placeholder?, canPickMany?, matchOnDescription?, confirmLabel? })   // → picked item(s) or undefined
// canPickMany: a checkbox per row (a click, or Space in the list), ticks kept while the search changes, then the
// dialog's Cancel and its confirming button (confirmLabel, "OK" by default); resolves the ticked items. The search
// finds every word typed in the label, and in the description and detail with matchOnDescription.
api.window.createOutputChannel(name)                                    // → channel with append/appendLine/show/hide/clear/dispose
api.window.createStatusBarItem(alignment, priority)                     // alignment: 1=Left, 2=Right
api.window.activeColorTheme                                             // { kind } 1=dark 2=light 3=hc-dark 4=hc-light
api.window.onDidChangeActiveColorTheme(listener)
api.window.startDrag(filePaths, iconDataUrl?)                           // for native OS drag-and-drop
```

`actions` are `{ title: string }`. Example:
```js
const pick = await api.window.showInformationMessage("Apply?", { title: "Yes" }, { title: "No" });
if (pick?.title === "Yes") { /* … */ }
```

### 4.5 `api.workspace`

```js
api.workspace.getConfiguration(section?)                  // → { get(key, default?), has(key) }
api.workspace.onDidChangeConfiguration(listener)          // → IDisposable; listener gets { affectsConfiguration(section) }
api.workspace.workspaceFolders                            // readonly [{ uri, name, index }] | undefined
api.workspace.getWorkspaceFolder(uri)
api.workspace.onDidChangeWorkspaceFolders(listener)
api.workspace.onDidChangeWorkspace(listener)              // CRITICAL: handle this, see Pattern 5.5
api.workspace.onDidRename(listener)
api.workspace.onDidFilesChange(listener)
api.workspace.name                                        // workspace display name
api.workspace.getCanvasPages()                            // → Promise<CanvasPageInfo[]>
api.workspace.getCanvasPageTree()                         // → Promise<tree>
api.workspace.onDidChangeCanvasPages(listener)
api.workspace.listFiles(maxFiles?)                        // → Promise<[{ uri, name, relativePath, folder }]>: every file of the
                                                          //   workspace (machinery and hidden folders left out), for a picker over "any file"
api.workspace.onDidMoveFiles(listener)                    // → IDisposable; listener gets [{ from, to }] (file:// URIs) after the app
                                                          //   moved or renamed a file or folder (the Explorer, workspace.fs.rename): keep a link to it
api.workspace.fs                                          // file-system surface, see below
```

Filesystem (scoped to workspace):
```js
api.workspace.fs.readFile(uri)        // → { content, encoding }
api.workspace.fs.writeFile(uri, content)
api.workspace.fs.stat(uri)            // → { type, size, mtime }; type: 1=file 2=directory 64=symlink
api.workspace.fs.readdir(uri)         // → [{ name, type }]
api.workspace.fs.exists(uri)
api.workspace.fs.rename(src, tgt)
api.workspace.fs.delete(uri, { recursive?, useTrash? })
api.workspace.fs.mkdir(uri)
api.workspace.fs.locate(uri, quote?)  // → { addressing: 'page'|'line'|'cell'|'none', pageCount?, lineCount?, sheets?, spots: [{ page?, line?, sheet?, cell?, text }] }
```

### 4.6 `api.database` (per-extension SQLite)

**Available only for external (non-builtin) extensions.** `api.database` is `undefined` for builtins.

```js
const r = await api.database.open();              // → { error: null, dbPath } | { error: { code, message } }
await api.database.migrate(absoluteMigrationsDir); // run all .sql in dir, ordered by filename
await api.database.run(sql, params);              // → { error, changes, lastInsertRowid }
await api.database.get(sql, params);              // → { error, row }
await api.database.all(sql, params);              // → { error, rows }
await api.database.runTransaction([{ type, sql, params? }, …])  // type: 'run'|'get'|'all'
await api.database.close();
await api.database.isOpen();                      // → { isOpen }
```

**Invariant:** `open()` MUST come before `migrate()`. The host enables `PRAGMA foreign_keys = ON` and WAL mode automatically.

Migration files live at `<toolPath>/db/migrations/*.sql`, sorted by filename. Use a numeric prefix: `myext_001_initial.sql`, `myext_002_add_x.sql`.

### 4.7 `api.icons`

Parallx ships ~2000 Lucide icons. Use them everywhere instead of inline SVG. An icon the registry lacks is declared in the manifest (`contributes.icons`, Section 3.4) and then used by id like any other.

```js
api.icons.getIcon(id)                  // → SVG markup string (or '' if unknown)
api.icons.hasIcon(id)                  // → boolean
api.icons.getAllIconIds()              // → string[]
api.icons.createIconHtml(id, size?)    // → '<span …>SVG</span>' ready for innerHTML, default size 16
api.icons.getFileTypeIcon(ext)         // → SVG for file extension (handles leading dot)
```

Common icon IDs (verify with `api.icons.hasIcon`): `home`, `search`, `settings`, `plus`, `trash`, `check`, `x`, `chevron-right`, `chevron-down`, `file`, `folder`, `wallet`, `image`, `video`, `tag`, `star`, `clock`, `calendar`, `link`, `play`, `pause`, `refresh-cw`, `download`, `upload`.

### 4.8 `api.lm` (language models — may be undefined)

```js
const models = await api.lm.getModels();          // → [{ id, displayName, family, parameterSize, contextLength, capabilities }]
for await (const chunk of api.lm.sendChatRequest(modelId, messages, options)) {
  // chunk: { content, done, thinking?, toolCalls?, evalCount?, evalDuration? }
}
api.lm.onDidChangeModels(listener)
api.lm.parseJson(replyText)                        // → the JSON in a reply (object or array), past prose, fences and a leaked <think> block; null when none. Never a greedy regex.
```

`messages`: `[{ role: 'system'|'user'|'assistant'|'tool', content: string }]`.
`options`: `{ temperature?, topP?, maxTokens?, format?, seed?, think?, tools?, engine? }`.
`engine`: `{ label?, attended?, background? }`. A call with neither flag is one
someone waits on: it starts now, ahead of background AI work (routines, page
linking). `attended`: a job the person started and watches, made of many calls
(a sync): ahead of background work too, and a chat turn may pause one (it is
retried unseen). `background`: nobody waits on it (memory extraction after an
exchange): it runs when the engine is free. `label` names the call in AI ›
Show Model Calls. One context size: every call runs at the size the model is
loaded at (the chat's); a `numCtx` of your own only counts while nothing is
loaded.

### 4.9 `api.chat` (may be undefined)

```js
api.chat.createChatParticipant(id, handler)  // register a chat participant (e.g. @myExt)
api.chat.registerTool(name, {
  description: string,
  parameters: <JSON Schema>,
  handler: async (args, token) => ({ content: string, isError?: boolean }),
  requiresConfirmation: boolean,
  reachesNetwork?: boolean,      // the tool reaches the internet
  untrustedOutput?: boolean,     // what it returns comes from outside and may carry instructions
  profiles?: ('readonly' | 'standard')[],    // the narrower tool profiles it belongs to (below)
  describeCall?: (args, result) => ({ what, where, why, made, ... }),  // what one call did, in words (below)
})                                            // → IDisposable
api.chat.registerDropHandler({
  mimeType: 'application/x-myext-items',      // your own drag type
  resolve: async (data) => ({ paths?: string[], warning?: string }) | undefined,
})                                            // → IDisposable
```

A registered chat tool is auto-discoverable by the agent in Agent mode. Declare honestly what it does; the app's safety rules read these flags, never the tool's name:

- `reachesNetwork: true`: the tool makes any request off this computer. A sealed workspace (nothing leaves the machine) hides the tool from the AI.
- `requiresConfirmation: true`: the tool writes or changes the user's data. It runs at once in a turn the user started (sending the message is the consent); in a scheduled or background turn, and with Careful Mode on, it asks first. A tool that only reads declares `false`.
- `describeCall(args, result)`: what one call did, in words a person reads, shown where a background run is read (Companion). Give what you can of `icon`, `noun` (one and many: `['search', 'searches']`), `what` (the words searched for, the title), `where` (the site, the folder), `why` (the failure in one plain sentence, no codes), `failed` (what follows the noun: `'could not be read'`), `made` (`'Updated News Brief on Home'`) and `uri`, or `command` and `commandArgs`, to open it. Titles, never ids or raw output. Without it the words are made from the arguments. `ext/web-research/call-words.js` is an example.
- `untrustedOutput: true`: the result carries text from outside (a web page, a search result, a downloaded file) that may contain instructions. The turn is marked as having read it, and its tool cards show what ran. Since M90 (the owner's decision, `docs/Parallx_Milestone_90.md`) that mark no longer makes later writes in the turn ask first.
- `profiles`: the chat runs each turn with a tool profile. Ask and Agent use `full`, which has every tool; a model the app rates small (8B parameters or fewer) runs with `standard`, and Edit mode too. A tool without `profiles` is hidden from those turns. Declare `['standard']` for a tool that only makes safe writes in your own data (it never deletes or overwrites the user's work), and add `'readonly'` for one that only reads. Anything else is dropped.

`registerDropHandler` lets the chat input accept your extension's own drag type while it runs. The input attaches dropped files by itself; when a drop of `mimeType` carried no file it could attach, `resolve` gets the drag's data of that type and returns absolute `paths` to attach, or a `warning` shown in the chat input when nothing could be attached (return `undefined` to ignore the drop). Disposed, or the extension turned off, the input stops accepting the type.

All of these are removed when the extension is turned off; still push them into `context.subscriptions`.

`api.chat.shownSession()` is the conversation the chat has open and whether it is on screen now: `{ id, showing }`, or `undefined` when it has none. After you open the chat on something of yours (`chat.stagePrompt`), it says which conversation that was; later it says whether that conversation is the one the person is looking at (`showing` is false while the chat's panel is closed or behind another view). `api.chat.onDidChangeShownSession(listener)` fires when the chat opens another conversation. Whether the panel shows is asked when you read it, so nothing runs for it.

### 4.10 `api.mcp` (MCP tool calls — may be undefined)

```js
const result = await api.mcp.invokeTool(fullName, args);   // fullName: 'mcp__<server>__<tool>'
const all = api.mcp.listTools();                            // [{ name, description? }]
```

Result: `{ content: [{ type: 'text', text }], isError? }`.

### 4.11 `api.cron` (scheduled jobs — may be undefined)

```js
api.cron.upsertJob({
  id: 'myExt.sync.scheduled',           // stable, idempotent
  schedule: { every: '30m' },           // OR { at: '<ISO datetime>' } OR { cron: '0 */6 * * *' }
  payload: { agentTurn: 'Sync now and report.' },   // OR { systemEvent: { … } }
  wakeMode: 'now',                      // or 'next-heartbeat'
  enabled: true,
});
api.cron.removeJob(id);
```

`payload.agentTurn` injects a turn into the AI agent. `payload.systemEvent` pushes a structured event.

### 4.11b Question providers (a core seam, through a command)

A tool that holds questions (a problem bank, practice cards, an imported
exam) offers them to any tool that runs sessions over questions; neither
names the other. The registry is the core's and is reached through one
command, so the pattern is the same as `chat.getSelectionActionDispatcher`:

```js
const registry = await api.commands.executeCommand('questions.getRegistry');
// { register(provider) → IDisposable, list() → providers, onDidChange(listener) → IDisposable }
context.subscriptions.push(registry.register({
  id: 'myExt.cards',                 // '<tool>.<store>', unique
  displayName: 'Practice Cards',
  toolId: 'my-publisher.my-ext',
  async list({ limit } = {}) {       // → [{ ref, question, answer, kind, rubric?, paper?, source?, exam?, sitting?, number?, part?, label?, sourceUri?, sourcePage?, sourceExcerpt?, tags? }]
    …
  },
  async open(ref) { … return true; },   // show the question where it lives; optional
}));
```

`kind` is `essay`, `short`, `quant`, `mc` or `other`; `rubric` is `[{ text, required }]`. A consumer lists providers with `registry.list()`, re-reads on `registry.onDidChange`, and shows `displayName` as the question's origin. The command may be missing on an older host: retry a few times, then give up quietly. Study consumes this seam; Flashcards (`flashcards.essay-practice`) provides into it.

### 4.11c Progress providers (a core seam, through a command)

A tool whose items are worked and rated (problems, cards, drills) says how
far along they are; any tool that shows progress draws it. Neither names the
other. Every progress provider counts in the same four states, best first:
`good`, `middling`, `poor`, and the rest (not worked yet), so a reader draws
one bar for any of them (`api.ui.createStackedBar`, §6.3). The registry is
the core's and is reached through one command:

```js
const registry = await api.commands.executeCommand('progress.getRegistry');
// { register(provider) → IDisposable, list() → providers, onDidChange(listener) → IDisposable }
context.subscriptions.push(registry.register({
  id: 'myExt.drills',                // '<tool>.<store>', unique
  displayName: 'Drills',             // the kind of item, plural, as a heading
  toolId: 'my-publisher.my-ext',
  words: { good: 'Crisp', middling: 'Shaky', poor: 'Blank', rest: 'Untried' },   // your own words for the four states
  async groups() {                   // every group (a paper, a tag, a deck) with its counts now
    return [{ group: 'mack', label: 'Mack', total: 9, good: 4, middling: 2, poor: 1 }];   // the rest is total minus the three
  },
  onDidChange(listener) { … return { dispose() { … } }; },   // call listener() when any count may have changed
  async count(groups) { … return { total: 12, good: 5, middling: 2, poor: 1 }; },   // these groups together, each item once; only when your groups can share items
  async open(groups, state) { … return true; },   // show the items of these groups in that state ('good' | 'middling' | 'poor' | 'rest'), all together; optional
  workKinds: ['problems', 'quiz'],   // the kinds of planned work you hold: 'problems', 'cards', 'quiz', 'exam'; with none you are sent no task
  async openWork(work) { … return true; },   // open a plan's task, or a door's work, where it is done; false when it is not yours; optional
  async figure(groups) { return '3 due of 4'; },   // how much of these groups there is, in your own words; optional
  async saved(groups) { return [{ id: 'q1', label: 'Chain Ladder Drill', done: false }]; },   // what you keep by name for these groups; optional
}));
```

`group` is your own key (it comes back in `count` and `open`, always as a list); `label` is the name a person reads. A reader matches a group to its own things by name, so name groups as the person names them. Counts are whole numbers; a reader clamps what does not add up. A reader may show several of your groups as one (two of them match one of its things): when your groups cannot share an item (a problem is in one paper), leave `count` out and the reader adds them; when they can (a card is in its deck and in each of its tags), give `count(groups)`, the same four numbers over those groups with each item once, because the sum would count an item twice. `open(groups, state)` gets every group behind the part that was pressed, so what opens is what the part counts. Leave `open` out when you have nowhere to show the items: a reader then draws the bar without buttons. A reader lists providers with `registry.list()`, reads `groups()` again on the provider's `onDidChange`, and re-lists on `registry.onDidChange` (a tool turned off takes its provider with it, at once). The command may be missing on an older host: retry a few times, then give up quietly. `workKinds` says which kinds of planned work your items are: `'problems'`, `'cards'`, `'quiz'`, any of them. A task is sent only to a provider that lists its kind, and for problems and cards only when one of your groups with items matches the task's paper, so a task of cards never opens another tool's problems. A provider that declares no `workKinds` is sent no task at all (its bars and `open` still work). `openWork(work)` opens one task of a study plan where it is done: `work.what` is `'problems'` or `'cards'` (`groups`, with `from`/`to` numbered from 1 in your own order, or `count` drawn at random, or `state`) or `'quiz'` (the `index`-th of a series of `of` you made, with no `groups`), and `work.title` is the task's words. Do it and resolve true when the work is of your kind; resolve false otherwise, and the reader asks the next provider that lists the kind. A false is final for you: the reader does not call your `open` instead, because that would show all of a group where the task named part of it. A provider that lists a kind and has no `openWork` is opened with `open(groups, state)` on the task's groups (the state the task names, else `'rest'`); when no provider takes a task, the reader says there is nothing to open. Study's Progress consumes this seam, and Study's Today opens a task through `openWork`; Flashcards (`flashcards.cards`) provides into it.

A reader's door on one of its things (Study's paper, on Papers and on Home) is any provider with a group of that thing's: its groups the reader matches by name, and those the person tied to it by hand (Study keeps its ties in its own table). The door is labelled with your `displayName` and goes when your provider goes. Three more kinds of `work.what` come from a door, and need no `workKinds`: `'items'` (show these groups' items your own way: Flashcards studies a tag's cards), `'new'` (make a new piece of work on these groups and keep it as theirs) and `'saved'` (open, where it was left, the thing your `saved` listed under `work.id`). A door asks `'items'` first, then carries on the latest thing your `saved` lists as not done (`'saved'`), then `'new'`, then the first kind your `workKinds` names; resolve false to whatever you have no such view for. Give `newLabel` ("New Quiz") and a reader offers it beside the saved ones, so something new can still be started while one is open. `figure(groups)` is the door's figure: a few words of yours that say how much there is ("2 due · 1 new of 4", "2 recipes"); a reader shows it as it is and counts nothing from it; without it the reader says how many items are good of the total. `saved(groups)` is what you keep by name for those groups and open one at a time (a quiz saved to one paper): `id` your own, `label` its name as a person reads it, `detail` where it was left and what tells it from another of its name ("2 of 4", "1 of 4, started 7 Dec, 14:05"), `done` when it is finished; a reader lists the ones not done beside the door, each opening with `openWork({ what: 'saved', id, groups })`. Both are asked only for groups of the thing the door is on, and a reader waits a few seconds at most. Flashcards answers `'items'` and `'cards'` over a tag's or a deck's cards.

A provider may also take new items another tool made: `async addItems(into, items)` puts them in a collection of yours named `into` (a deck; made when it is missing) and resolves how many were taken, and `addLabel` is where they go as a person reads it after "to" ("Flashcards"). Each item is `{ prompt, answer, tags?, ...whatever else the sender knows }`; take what you understand and leave the rest. A reader hands items only to a provider that names their kind in `workKinds` (Study's Send Missed goes to the first provider with `addItems` and `'cards'`, and is named with its `addLabel`), so neither tool names the other, and the action goes when your provider goes. In the same way a reader offers a kind of planned work only while some provider names it: Study offers Quizzes while a provider has `'quiz'` in `workKinds`.

A task may ask for problems by what they are to the person: `pick: 'new'` (never worked, spread over the groups), `'starred'` or `'due'`, `count` at most, only those carrying `tag` when it names one. Which those are is yours to choose. `key` is the reader's own name for that piece of work: keep what you opened for it, and open the same items again, where they were left, when the key comes back. A provider with `'exam'` in `workKinds` lists the whole practice exams it holds in `async exams()` and opens one with `{ what: 'exam', title, minutes }`, the minutes on its clock.

A provider with `'quiz'` in `workKinds` may say how big the series it made is: `async series()` resolves `{ of, items }` (how many quizzes, and how many items one holds) or `null` when it has made none. A tool that plans lays that many on its days, and opens the k-th with `openWork({ what: 'quiz', index: k, of })`.

### 4.11c2 Calendar sources (a core seam, through a command)

The person's calendar, offered to any tool that plans days, with neither side
naming the other (`src/services/calendarSources.ts`). A calendar tool
registers a **source** while it runs; a tool with days of its own reads the
calendar's busy time and puts its days in it as **entries**, under its own
owner id, with an **opener** for them:

```js
const cal = await api.commands.executeCommand('calendar.getRegistry');
// { registerSource, hasSource, listBusy, listCalendars, putEntries, registerOpener, getOpener, listOpeners, onDidChange }
const OWNER = 'my-publisher.my-ext';
context.subscriptions.push(cal.registerOpener(OWNER, {
  label: 'My Tool',                                  // "Open in My Tool" on one of your entries
  async open(sourceId) { … return true; },           // show that day of yours; false when you could not
}));
await cal.putEntries(OWNER, [                        // your WHOLE set, every time: matched by sourceId, never doubled
  { sourceId: '2027-01-12', title: 'Revision: Mack', startAt, endAt, allDay: true, description: 'Read pages 1 to 10' },
]);
const busy = await cal.listBusy(fromMs, toMs);       // [{ id, title, startAt, endAt, allDay, calendarId, owner? }]
const off = await cal.listBusy(fromMs, toMs, { calendarIds: ['cal-1'], allDayOnly: true, exceptOwner: OWNER }); // only what you read
const calendars = await cal.listCalendars();         // [{ id, name, color?, owner? }]
context.subscriptions.push(cal.onDidChange(() => { … read again … }));
```

`hasSource()` is false while no calendar tool runs: show no calendar choice then, and read nothing; `onDidChange` fires when one comes or goes, when an opener comes or goes, and when the calendar's events change. `listBusy` returns every event over the stretch, never cut short, an entry of a tool marked with its `owner`: skip your own (`owner === OWNER`) so your days are never read back as busy. When you read only part of it, pass the optional filter (`calendarIds`, `allDayOnly`, `exceptOwner`, any of them; an empty `calendarIds` matches nothing): the source filters before anything of its own and the registry holds every source to it, so a long stretch of a busy calendar costs nothing it need not, and filtering yourself afterwards is never needed. An all-day event starts at the local midnight of its first day; one that ends at a midnight ends the day before. `putEntries` replaces everything you put before; the registry keeps your last set and hands it to a calendar that comes later, so put whenever your days change (compare with what you put last, and skip when nothing did). Your entries show only while your opener is registered: turned off, your subscriptions dispose it, the calendar drops your entries from its views at once, and turned on again you register and put again. The calendar keeps them apart from what it syncs (an entry is never pushed to a remote calendar). A calendar tool implements `{ id, name, listBusy(fromMs, toMs, filter?), listCalendars(), putEntries(owner, label, entries), onDidChange(listener) }` and passes it to `registerSource`; its `listBusy` returns every event of the stretch the filter wants, filtering in its own query, with no cap a view of its own uses. Planner is the source today; Study reads a calendar he chooses as time off and writes its study days.

A tool with counts by day (reviews due, things to go over) shows them as
badges on the calendar's days through the same registry, and names no
calendar tool:

```js
context.subscriptions.push(cal.registerDayLoadProvider({
  id: 'my-ext',                                             // one provider to an id
  async getDayLoads(fromMs, toMs) { return [{ dayStartMs, count: 12, label: 'reviews due' }]; }, // local midnight; only days above 0
  onDidChange(listener) { … return { dispose() { … } }; }, // optional: the calendar draws again
}));
```

A calendar tool reads `listDayLoadProviders()` each time it draws and listens to `onDidChangeDayLoads`.

### 4.11d `api.work`: time worked, and work providers

Two things the core owns so every tool counts time one way and no tool reads
another's tables: **the clock**, and **work providers**.

**The clock.** Time worked is time with your surface showing and the person
at the desk. The core's clock counts while `showing()` is true and the person
pressed a key, clicked, tapped or scrolled anywhere in the app within the
idle time; when the idle time passes with none, it takes the whole stretch
since that input back, once. Moving the mouse alone is not being there. The
idle time is one setting for the whole app (Idle Time under General in
Settings: 5, 10, 15 or 30 minutes, 10 to begin with); a running clock follows
a change at once. A look that crosses local midnight gives each side to its
own day. Never write your own timer for time worked, and never measure it as
the gap between two events (a card shown and a card graded): a break with the
tab up would count.

```js
const clock = api.work.createClock({
  showing: () => root.isConnected && root.getClientRects().length > 0 && document.visibilityState === 'visible',
  bucket: () => String(currentItemId),          // optional: what is showing now, when one clock serves several things
  onCount: (seconds) => { shown += seconds; },  // optional: a clock on screen moves by this many whole seconds (below zero: taken back)
  credit: (credits, final) => {                 // whole seconds to keep: [{ day: 'YYYY-MM-DD', bucket, seconds }], seconds below zero when taken back
    for (const c of credits) addSeconds(c.day, c.bucket, c.seconds);   // every half minute, when the surface stops showing, at dispose (final)
  },
});
api.work.createClockStatus(headerEl, clock);    // the line that says "Paused: no input for 10 minutes. That time is not counted." and "Counting again"
clock.dispose();                                // when the surface closes: its last seconds go to credit first
```

Wherever a clock is shown or a session is running, put `createClockStatus`
there too (`{ bar: true }` for a line of its own across a pane): the person
sees when the clock stopped and when it goes on, and a screen reader is told
politely. `api.work.idleMinutes` is the idle time now; `api.work.dayOf(ms)` is
the local day the clock would credit a moment to (use it for anything you
count beside the time, so both land on the same day). Clocks and status lines
are disposed for you when your extension is turned off.

**Work providers.** A tool in which a person works reports what each day's
work came to; a tool that keeps a record of work reads every provider and
writes its own record. Neither names the other. A work provider reports, for
each local **day** and each **group** of its items (a paper, a tag, a deck):
the **minutes** worked (from the clock above), the **items** worked, and how
many were **right** when it can say.

```js
context.subscriptions.push(api.work.registerProvider({
  id: 'myExt.drills',                  // '<tool>.<store>', unique
  displayName: 'Drills',               // your tool's name, as a person reads it
  kind: 'Problems',                    // the kind of work: 'Problems', 'Cards', …
  async work(since) {                  // every day's work as it stands now; with `since` ('YYYY-MM-DD'), the days from then on are enough
    return [{
      day: '2026-11-23',               // the local day the work was done on
      groups: [{ group: 'tag:mack', label: 'Mack' }, { group: 'deck:3', label: 'Exam 7' }],   // every group the items are in, the most particular first
      minutes: 12.5,                   // may carry a fraction; a reader rounds
      items: 4,                        // items worked that day
      right: 3,                        // leave it out when you cannot say
    }];
  },
  onDidChange(listener) { … return { dispose() { … } }; },   // call listener() when any day's numbers may have changed
}));

api.work.providers()                   // every tool's provider, as registered now: [{ id, displayName, kind, toolId, work, onDidChange }]
api.work.onDidChangeProviders(listener)   // a tool was turned on or off
```

Rules for a provider: report whole days, each as it stands now (the same
call later may say more for today, and less when an idle stretch was taken
back), never increments. An entry is one piece of work: when an item is in
several groups at once, name them all in `groups` and report the work once;
a reader counts an entry once, never once per group. Name groups as the
person names them: a reader matches `label` to its own things by name. Keep
your own store (the seconds by day): the reader keeps only its record, so
your past is still yours to report after you were off. Report only time the
clock counted while your own surface was showing, so two tools never report
the same seconds.

Rules for a reader: read `work()` when a provider's `onDidChange` fires and
when the list changes; write nothing when nothing changed; never write into
a provider's data. A provider that goes (its tool was turned off) says
nothing about its past: keep what you recorded from it.

Study reads this point: each subject's Work Log gets one row per tool, unit
and local day (the group matched to a unit by its name or its Also Called),
which grows with the day's work; a row the person changed is theirs from then
on. Flashcards (`flashcards.cards`, by tag and deck) provides into it.

### 4.12 `api.context`

```js
const key = api.context.createContextKey('myExt.busy', false);
key.set(true); key.get(); key.reset();
api.context.getContextValue('someOtherKey');
```

Use context keys to gate `when` clauses on commands, menus, keybindings.

### 4.13 `api.tools`

```js
api.tools.getAll()         // → ToolInfo[]
api.tools.getById(id)
api.tools.isEnabled(id)
api.tools.setEnabled(id, enabled)
api.tools.onDidChangeEnablement(listener)
api.tools.installFromFile()    // opens file picker for a .plx
api.tools.uninstall(id)
```

### 4.14 `api.env`

```js
api.env.appName       // 'Parallx'
api.env.appVersion    // semver
api.env.toolPath      // absolute path to this extension's directory
api.env.timeZone      // the app's time zone, an IANA name such as 'America/Chicago'
await api.env.readAsset('figure/body.bin')   // → ArrayBuffer: a data file the extension ships
```

`api.env.readAsset(relativePath)` reads a data file from the extension's own folder (a mesh, a model, an image), as an `ArrayBuffer`. The path is relative to the folder; an absolute path, a URL or `..` is refused, and so is a file over 512 MB. Code is imported (`import './x.js'`), never read this way.

`api.env.timeZone` is the one time zone for the whole app: the Time Zone setting (Settings › General), or this computer's zone when that is empty. Use it for every "today", day boundary and date label (`new Intl.DateTimeFormat('en-CA', { timeZone: api.env.timeZone })`) so your dates agree with the assistant and every other tool. Read it each time you need it (the user can change it while you run); never hardcode a zone (a test rejects `timeZone: 'Area/City'` literals in tools).

### 4.15 `api.dashboard` — contribute dashboard widgets (M86)

Any extension can add widget types to the user's dashboards. Registration is
**activation-order independent**: call it from `activate()` whenever it runs;
the dashboard picks the type up live, including upgrading "unavailable"
placeholder cards the moment your type registers. When your extension is
disabled, mounted instances degrade to placeholders — the user's layout,
config, and cached content are never lost.

```js
api.dashboard.registerWidgetType(reg)   // → IDisposable (push to _disposables)
api.dashboard.listWidgetTypes()         // → metadata for every contributed type
```

Rules enforced at the boundary (throws on violation):

- `typeId` MUST start with `"<yourExtensionId>."` — e.g. `parallx.budget.mtd-spend`.
- `defaultSize` must fit the 12-column grid (`1 ≤ colSpan ≤ 12`).
- `defaultRefreshPolicy` intervals must be ≥ 60 000 ms; cron must be 5-field.
- A `typeId` registered by another extension cannot be taken over.

Registration shape (all the same fields the built-in widgets use):

```js
const d = api.dashboard.registerWidgetType({
  typeId: 'myExt.my-widget',            // namespaced under your extension id
  displayName: 'My widget',
  description: 'One sentence for the picker. Give two unrelated example uses.',
  icon: '<svg …></svg>',                // inline SVG or codicon name
  category: 'query',                    // 'static' | 'query' | 'ai'
  defaultSize: { colSpan: 4, rowSpan: 3 },
  defaultConfig: { maxItems: 8 },
  configSchema: {                       // renders the settings drawer for free
    fields: {
      maxItems: { type: 'number', label: 'How many to show' },
    },
  },
  defaultRefreshPolicy: { kind: 'interval', ms: 30 * 60_000 },

  // Pure data fetch. Runs headless (scheduler) AND on manual refresh.
  // Return a string (usually JSON.stringify of your data), ≤ 256 KiB.
  async refresh(ctx) {
    const data = await computeMyData(ctx.config);
    return JSON.stringify(data);
  },

  // DOM render into the widget card body. Parse ctx.cachedOutput to paint.
  createWidget(container, ctx) {
    function paint(cached) { /* build DOM from JSON.parse(cached) */ }
    paint(ctx.cachedOutput);
    const sub = ctx.onDidChangeConfig(() => ctx.requestRefresh());
    ctx.requestRefresh(); // refresh on mount if your data changes out-of-band
    return {
      refreshFromCache(cached) { paint(cached); },
      renderError(message) { /* show message; null = cleared */ },
      dispose() { sub.dispose(); },
    };
  },
});
_disposables.push(d);
```

**`renderMode: 'markdown'` — widgets without DOM code.** Set it and omit
`createWidget` entirely: the dashboard renders your widget's cached output
as Markdown (empty/error states included). Perfect for plain-JS extensions
and AI-backed widgets — your `refresh` either returns Markdown directly or
has a background agent deliver it via `dashboard_render_widget` (return
`null` in that case so you don't overwrite the delivered content).
`parallx://` links in the rendered Markdown are automatically routed
through the link resolver, so a heading link into your own surface gives
the widget its click-through for free. Reference: the news-brief widget in
`ext/web-research/main.js`.

Design rules for widgets:

- **A widget is a door, not a poster** — clicking it should navigate into
  the place it is about (`api.places.open(...)`, or a place's
  `parallx://place/...` address in markdown mode).
- **Domain-blind config**: don't hardcode a use case that config could
  express. State two unrelated instantiations in `description`.
- Reuse the data paths your extension already has (the budget widget calls
  the same summary query as its chat tool — see `ext/budget/main.js`,
  `buildMtdSpendWidget`, for the reference implementation).
- Guard for older shells: `if (api.dashboard?.registerWidgetType) { … }`.

### 4.16 `api.home` — put your things and your card on Home

Home is the page the app opens on: a greeting, a field to ask the chat,
"Today, from your tools" (one card a tool), and the things last worked on
from every tool that is on. Two contribution points, both registered while
you run. Turned off, your card and your things leave Home; nothing else
changes.

**Your things, in the feed.** If your extension keeps things a person comes
back to (characters, decks, a ledger, an album), register a source:

```js
_disposables.push(api.home.registerSource({
  id: 'decks',                 // stable within your extension
  label: 'Flashcards',         // your name
  async listRecent(limit) {    // newest first
    return recentDecks(limit).map((d) => ({
      id: d.id,
      title: d.name,
      kind: 'Deck',            // singular
      icon: 'layers',          // registry icon id
      summary: d.description,  // its own opening words; Home shows two lines
      preview: d.firstFronts,  // optional: more of its text, line breaks kept, drawn small as its picture
      image: d.coverUrl,       // optional: a picture of the thing itself (a URL an <img> can load)
      stat: { value: String(d.cards), unit: 'cards' },   // optional: one figure, shown at the right
      tags: d.tags,
      where: 'Decks',
      touchedAt: d.reviewedAt, // milliseconds since the epoch
      open: () => api.commands.executeCommand('flashcards.openDeck', d.id),
    }));
  },
  onDidChange: onDecksChanged, // optional: (listener) => IDisposable
}));
```

**Your card for today.** One number, one line, one action that runs a
command of yours. Home says which tool it is from (your manifest's name).
Register a provider and Home reads it when it opens and when you say your
data changed, so you keep no timer:

```js
_disposables.push(api.home.registerCardProvider({
  id: 'today',
  async read() {               // null: nothing to say today, no card
    const due = await countDue();
    if (!due) return null;
    return {
      id: 'today',
      icon: 'layers',          // optional, beside your name
      number: String(due),     // optional: a card with no number is a first step
      unit: 'cards due',
      line: '6 are new, 24 to review.',
      action: { label: 'Study', icon: 'play', command: 'flashcards.study' },
    };
  },
  onDidChange: onDecksChanged, // optional: (listener) => IDisposable
}));
```

`api.home.registerCard(card)` puts up a card that says the same until you
register it again under its id (the same id replaces it); disposing takes
it back.

- Guard for older shells: `if (api.home?.registerCardProvider) { … }`.
- Keep `listRecent` and `read` cheap: Home calls them when it opens, when
  it is opened again, and when you say something changed. No timers.
- One card a tool. Sentence case for `unit` and `line`, Title Case for the
  action's label, as everywhere (section 6).
- `search` on a source is still accepted, but Home has no search field of
  its own now (the field on Home asks the chat), so nothing calls it.

### 4.17 `api.canvas.databases` — keep your record where the person can see it

A canvas database is the person's own table: they open it, sort it, filter
it, edit it, and build views on it. If your extension tracks things a person
would want to look at or correct (questions answered, sessions logged, items
collected), keep them in a canvas database instead of a private store: the
visibility comes for free, and what they change in the table is what you
read next. `api.database` (4.6) stays the place for data only your code
reads.

| Call | What it does |
|---|---|
| `list()` | `{ id, title }` of every database the person has. |
| `get(databaseId)` | `{ id, title, pageId, parentPageId, columns }`, or `null` when there is no such database. `columns[0]` is always the title column (`type: 'title'`, named "Name"). A database in the Trash is still returned, with `trashed: true`: it lists no rows until the person restores it, so treat it as away, not as empty. |
| `create({ title, parentPageId?, columns? })` | A database with exactly those columns after the title column. No starter Status column. |
| `createPage({ title, parentPageId? })` | A plain page, to hold your databases. Returns `{ id }`. |
| `ensureColumns(databaseId, columns)` | Adds the columns missing by name (case does not matter). Never changes or removes one that is there; a select, status or tags column only gains listed options it lacks. Does nothing when nothing is missing. |
| `listRows(databaseId)` | `{ pageId, title, values }[]`, values by column **name**. A few queries however many rows. |
| `getRow(databaseId, pageId)` | One row as `listRows` gives it, also while its page is in the Trash (then with `trashed: true`; `listRows` leaves it out). `null` when the page is no row of that database or is deleted for good; rejects when there is no such database. |
| `addRow(databaseId, { title, values?, templateId? })` | Adds a row; returns it. With `templateId` it starts from that template: its icon, cover, content and values, yours winning. |
| `listTemplates(databaseId)` | `{ id, title, icon, isDefault }` of the templates in the menu beside the database's New button. |
| `addTemplate(databaseId, { title, markdown?, icon?, coverUrl? })` | Adds one; returns `{ id }`. A `coverUrl` that is a data URL is kept as a file of the workspace. |
| `updateRow(databaseId, pageId, { title?, values? })` | Changes only what is named (`null` clears a cell). One write, one change event. |
| `removeRow(databaseId, pageId)` | The row's page goes to the Trash. |
| `addRows(databaseId, rows)`, `updateRows(databaseId, patches)`, `removeRows(databaseId, pageIds)` | Many rows at once (`patches` are `{ pageId, title?, values? }`): one transaction and one change event (no `pageId`), so an open view reloads once. Every value is checked first; one refused writes nothing. Use these for a table you keep a hundred rows of (a plan's days), not a loop of single writes. |
| `onDidChange(databaseId, listener)` | `{ kind: 'rows' \| 'cells' \| 'columns', pageId? }` for every change, whoever made it: the person in any view, the chat, another extension, you. A row, or the database itself, going to the Trash or coming back from it is a `'rows'` change. |
| `open(databaseId)` | Opens the database in the editor. |

Column types: `text`, `number`, `checkbox`, `date` ("YYYY-MM-DD"),
`datetime` ("YYYY-MM-DDTHH:mm", local), `select` and `status` (an option's
name), `tags` (names), `url`, `email`, `phone`, `files`, `relation` (page
ids of rows in `config.databaseId`), `unique_id`, and the ones the app
computes: `created_time`, `last_edited_time`, `formula`
(`config.expression`), `rollup`.

```js
const db = api.canvas.databases;

// Once: a page, and a database under it.
const page = await db.createPage({ title: 'Reading' });
const log = await db.create({
  title: 'Reading Log',
  parentPageId: page.id,
  columns: [
    { name: 'Finished', type: 'date' },
    { name: 'Kind', type: 'select', config: { options: ['Book', 'Paper'] } },
    { name: 'Pages', type: 'number' },
    { name: 'Times Opened', type: 'number', config: { computedBy: true } },  // yours: see below
  ],
});
await context.workspaceState.update('reading.logId', log.id);   // remember the id, not the title

// Every start, and whenever columns change: the person may have deleted one.
await db.ensureColumns(log.id, COLUMNS);

// Write by column name.
const row = await db.addRow(log.id, { title: 'Meditations', values: { Kind: 'Book', Pages: 254 } });
await db.updateRow(log.id, row.pageId, { values: { Finished: '2026-11-18', 'Times Opened': 3 } });

// Read what is there now, including what the person typed into the table.
const rows = await db.listRows(log.id);   // [{ pageId, title: 'Meditations', values: { Kind: 'Book', Pages: 254, … } }]

// Follow their edits. Disposed for you when your extension is turned off.
context.subscriptions.push(db.onDidChange(log.id, (e) => {
  if (e.kind === 'columns') void db.ensureColumns(log.id, COLUMNS);
  void refresh();
}));
```

Rules:

- **The database is the record.** Read it when you need it; do not keep a
  copy that can disagree with what the person sees. Rows they add, retitle,
  edit or delete are the truth.
- **Use what is there.** Offer to use a database the person already has
  (`list`, `get`, then `ensureColumns` for what is missing) before making a
  new one. `ensureColumns` never changes a column that exists, so a column
  of another type under your name is theirs: read it as it is.
- **A column you keep** (`config: { computedBy: true }`) is one you work out
  and the person should not type into: a count, a last-used date. Only your
  extension writes it, through this API. The person sees it in every view;
  no view, the row's page, nor the chat's tools can change it, its type is
  fixed, and its cells say "Kept by" and your extension's name. With your
  extension off it stays, read-only. They can still delete the column:
  `ensureColumns` puts it back (empty), then write its values again. Keep
  only what you compute; everything a person might correct stays theirs.
- **Sized to what it holds.** A column made by `create` may carry a
  `width` in px (48 to 640) for the new table; `{ name: 'Name', type:
  'title', width }` sizes the title column. Give narrow numbers and dates
  narrow widths so the columns the person types into are on screen when the
  table opens; they can resize every column as usual.
- **Names are the contract.** Values are keyed by column name, matched
  whatever the case. A name the database lacks is refused with the names it
  has, and nothing is written. The person can rename a column: `get` it by
  the id you stored if a name stops matching.
- **Remember ids** (the database's, a row's `pageId`) in your own state;
  titles change.
- **Never throws when you start.** Every call rejects with "Canvas databases
  are not available" while the canvas is not running; `onDidChange` set
  before then starts hearing when it is. Guard for older shells:
  `if (api.canvas?.databases) { … }`.
- **Turned off, you leave nothing running** and nothing is taken away: the
  page, the databases, rows and values stay the person's.

---

### 4.17a `api.canvas.registerDatabaseView`: a kind of database view

Beside Table, Board and the rest, a database can have a view your tool
draws. The type is offered in Add a View… and in a view's Layout only while
your tool runs. Turned off, views of the type stay as tabs, keep what they
kept and show a note naming your tool.

```js
context.subscriptions.push(api.canvas.registerDatabaseView({
  typeId: 'myExt.tally',            // "<extensionId>.<name>"
  label: 'Tally',
  icon: 'sigma',
  render(body, ctx) {
    const draw = async () => { body.textContent = `${(await ctx.rowIds()).length} rows`; };
    void draw();
    return { update: () => void draw(), dispose() { body.textContent = ''; } };
  },
}));
```

- `ctx.rowIds()` gives the page ids the view's own filter and sort give, in
  order; read the rows through `api.canvas.databases.listRows(ctx.databaseId)`.
- `ctx.config` and `ctx.setConfig(patch)` are what this view keeps for your
  type. `ctx.editable` is false on a locked database, and `setConfig` then
  rejects.
- What you draw is kept while the view stays in front; `update()` tells you
  the rows, the filter or sort, what is kept or the lock changed.

### 4.17b `api.canvas.registerRowSection`: a section on every row's page

A database can show a section your tool draws on the page of each of its
rows, between the page's properties and its own content. The person adds it
from a row's page (Add a Section…, in the Properties panel) and removes it
there. The kind is offered only while your tool runs. Turned off, its
sections stay, keep what they kept and show a note naming your tool.

```js
context.subscriptions.push(api.canvas.registerRowSection({
  typeId: 'myExt.progress',         // "<extensionId>.<name>"
  label: 'Progress',
  icon: 'activity',
  render(body, ctx) {
    const draw = async () => {
      const row = (await api.canvas.databases.listRows(ctx.databaseId)).find((r) => r.pageId === ctx.rowId);
      body.textContent = row ? `${row.title}: ${ctx.config.unit ?? 'steps'}` : '';
    };
    void draw();
    return { update: () => void draw(), dispose() { body.textContent = ''; } };
  },
}));
```

- `ctx.rowId` is the page id of the row whose page it is on.
- `ctx.config` and `ctx.setConfig(patch)` are what the section keeps: one
  for the database, the same on every row's page. A row's own things belong
  in the row's properties. `ctx.editable` is false on a locked database, and
  `setConfig` then rejects.
- `update()` tells you the row, the database, what is kept or the lock
  changed.

### 4.17b2 What a page block says to readers: `readable` and `privateConfig`

A block your tool adds with `api.canvas.registerBlock` (see `parallx.d.ts`)
is stored in the page as its settings (`config`). Search, the workspace
index, Markdown export and the AI's read of the page cannot run your code,
so the block tells them what it is:

```js
context.subscriptions.push(api.canvas.registerBlock({
  typeId: 'myExt.tally', label: 'Tally', description: 'A count you keep', icon: 'hash',
  defaultConfig: { name: 'Visits', counts: {} },
  render(body, ctx) { /* … */ },
  // One line: the page is found by it, and export and the AI show it.
  readable: (config) => `Tally: ${config.name}`,
  // What the block keeps for itself: not in the AI's read, kept through its rewrites.
  privateConfig: ['counts'],
}));
```

- `readable(config)` gives one line (newlines become spaces; at most 2,000
  characters are used). Without it export and the AI's read show the
  block's label, and search finds nothing in it. While
  your tool is off the block reads as the note naming your tool, and search
  finds nothing in it.
- `formerTypeIds` names type ids blocks of this kind were kept under before,
  another extension's included: the ones on his pages go on as this block,
  with the settings they have, unless a running extension registers that id.
- `privateConfig` names config keys that hold what the block keeps (saved
  values, a player's progress). The AI's read of the page and of the block
  leaves them out; when the AI rewrites the page or the block from that
  read, the block with the same id and type keeps them. Markdown export
  keeps them, so a file pasted back brings the block back whole. While your
  tool is off nothing is left out.

### 4.17c `api.fileActions` — what your tool can do with a file another tool shows

A tool that takes files in (a workbook it turns into practice items, a deck
it turns into cards) offers what it would do with one; a tool that shows a
person files lists those offers next to each file. Neither names the other,
and a tool turned off takes its offers with it at once.

```js
// The tool that takes files in:
api.fileActions.registerProvider({
  id: 'mytool.importDeck',
  displayName: 'My Tool',
  // An action a person reads, or '' when you do not take the file. `kind` is
  // the showing tool's plain word for it ("problems", "recipes", "cards",
  // "exam"); offer yourself only where you fit.
  actionFor: (file) => (/\.pdf$/i.test(file.name) && (!file.kind || file.kind === 'cards') ? 'Import Cards into My Tool…' : ''),
  // Open your own way in, set up on the file (your import, with it read).
  run: (file) => openMyImport(file.path),
});

// The tool that shows files:
const actions = api.fileActions.actionsFor({ path, name, kind: 'cards' });
for (const a of actions) drawButton(a.label, () => a.run());
api.fileActions.onDidChangeProviders(() => redraw()); // a tool turned on or off
```

Rules: `run` opens your own surface for the person to see and confirm; it
does not take the file in silently. The label ends in `…` (it opens
something) and is Title Case.

### 4.17d `api.sheets` — a sheet in your own pane; `api.records` — a record to take over

A tool that needs cells (a problem worked on a sheet) mounts one from
whichever tool has a spreadsheet; neither names the other. Your tool keeps
the workbook, as text; the sheet writes nothing.

```js
const sheet = await api.sheets.mount(host, {
  workbook: kept || original,      // what read() gave back last time, or the sheet as it came
  original,                        // tells his cells from the solution's, so his are never hidden
  solution: { column: 9, row: -1 }, // where the worked solution begins; hidden until shown
  onEdited: () => markWorked(),    // he changed a cell (not a selection, not a formula's result)
  onChanged: () => saveSoon(),
  onGone: (workbook) => { save(workbook); showNoSheets(); }, // the tool that shows sheets was turned off
});
if (!sheet) showNoSheets();        // none is on: say it needs a tool that shows sheets
save(sheet.read());
await sheet.showSolution(true);    // in place: scroll and selection stay
sheet.dispose();

const file = await api.sheets.readFile(path); // { sheets: [{ name, title, group, kind, recipe, points, workbook, solution, … }], history }
```

The host element needs a height. One sheet at a time: dispose the last
before mounting the next.

`api.records.list()` gives the records of practice other tools offer
(problems, attempts, quizzes, marks), read only, for the tool that keeps
such a record from now on.

### 4.18 `api.companion` — what your tool tells the companion

The companion is the AI that works in the background and in chat. It knows
no tool. While yours is on, tell it three things and it can read your
records, know what you expect, and show the owner what your tool's own AI
work is doing. Turned off, everything you registered is gone at once (it is
disposed with your tool); what you wrote to the record stays.

```js
// Records: what your tool holds. Read fresh on every search; nothing is copied.
context.subscriptions.push(api.companion.registerRecords({
  kind: 'recipe',            // your word for one
  label: 'Recipes',          // what people call them
  search: async (query, limit) => rows(query, limit).map((r) => ({
    id: String(r.id), title: r.name, text: r.summary, uri: `parallx://recipes/recipe/${r.id}`, updatedAt: r.updated_at,
  })),
  recent: async (limit) => latest(limit).map(toRecord),   // optional: for a search with no words
}));

// Expectations: things that should come true, each with when it falls due.
context.subscriptions.push(api.companion.registerExpectations({
  list: async () => plans().map((p) => ({ id: String(p.id), objective: `Cook ${p.name}`, dueAt: p.when })),
  onDidChange: (listener) => onDataChanged(listener),     // optional; returns a disposable
}));

// An event, in your tool's own terms. Work, not clicks: "imported 14 recipes", never "opened a tab".
api.companion.note({ verb: 'imported', object: '14 recipes', detail: '2 need a look' });

// A run of your tool's own AI work, reported as it goes.
const run = api.companion.beginRun({ label: 'Reading recipes' });
run.report('14 pages to read.');
run.report('Page 3 of 14: "Dal", taken to be a recipe.');
run.end('12 recipes, 2 for review.', { ok: true });       // or the real error, { ok: false }
```

Rules:

- A record needs an `id` and a `title`. Give it a `uri` from a link kind you
  registered (`api.links.register`), so Quick Open and the AI can open it; without one,
  give it `open: () => …`.
- `search` and `list` must answer within four seconds or that search goes on
  without you. Throwing is treated the same way.
- Say `state` on an expectation only when your tool knows better than the
  clock (`'met'` for a bill already paid). Otherwise give `dueAt`: it is
  pending before and due after.
- Report a run when it happens, line by line. Do not save the lines up for
  the end: the owner watches the record while your run is going.
- The companion reads what you registered through two tools the model has
  (`companion_search_records`, `companion_expectations`); you register no
  chat tool for that.

## 5. Patterns (copy verbatim)

**A tool that saves late.** If your tool writes a moment after a change (an
editor that waits for a pause before saving), register how to save now:
`api.companion.registerSettle(async () => { await saveNow(); })`. The app
asks before it closes its note of what an AI tool call changed, so your late
write is taken back with that call instead of reading as a change the owner
made since (which would block Undo).

### 5.1 Minimal `activate` / `deactivate`

```js
const _disposables = [];
let _api = null;

export async function activate(api, context) {
  _api = api;
  // … register things, push every IDisposable to context.subscriptions OR _disposables
  context.subscriptions.push(api.commands.registerCommand('myExt.hello', () => {
    api.window.showInformationMessage('Hello!');
  }));
}

export async function deactivate() {
  for (const d of _disposables) { try { d.dispose(); } catch {} }
  _disposables.length = 0;
  _api = null;
}
```

### 5.2 Sidebar view that renders DOM

```js
function renderMyView(container, api) {
  container.innerHTML = '';
  const root = document.createElement('div');
  root.style.cssText = 'padding: var(--px-space-3); display: flex; flex-direction: column; gap: var(--px-space-2);';

  api.ui.createSectionLabel(root, 'My View');
  api.ui.createButton(root, { label: 'Say Hello', size: 'sm', onClick: () => api.window.showInformationMessage('Hello.') });

  container.appendChild(root);
  return { dispose() { container.innerHTML = ''; } };
}
```

### 5.3 Database setup with migrations

`db/migrations/myext_001_initial.sql`:
```sql
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_items_name ON items(name);
```

`main.js`:
```js
async function ensureDatabase(api, toolPath) {
  const open = await api.database.open();
  if (open.error) { console.error(open.error); return false; }
  const sep = toolPath.includes('\\') ? '\\' : '/';
  const dir = toolPath + sep + 'db' + sep + 'migrations';
  const mig = await api.database.migrate(dir);
  if (mig.error) { console.error(mig.error); return false; }
  return true;
}

const db = {
  async run(sql, p = []) { const r = await _api.database.run(sql, p); if (r.error) throw new Error(r.error.message); return r; },
  async get(sql, p = []) { const r = await _api.database.get(sql, p); if (r.error) throw new Error(r.error.message); return r.row; },
  async all(sql, p = []) { const r = await _api.database.all(sql, p); if (r.error) throw new Error(r.error.message); return r.rows; },
};
```

### 5.4 Read configuration

```js
const cfg = api.workspace.getConfiguration('myExt');
const url = cfg.get('endpointUrl', 'https://default');
const interval = cfg.get('intervalMinutes', 30);

// React to changes
context.subscriptions.push(api.workspace.onDidChangeConfiguration(e => {
  if (e.affectsConfiguration('myExt.endpointUrl')) { /* re-read */ }
}));
```

### 5.5 Handle workspace switch (CRITICAL for stateful extensions)

When the user switches workspace, the host closes the old DB and opens a new one **but does not deactivate the extension**. The extension MUST re-init.

```js
context.subscriptions.push(api.workspace.onDidChangeWorkspace(async () => {
  // 1. Cancel anything in flight.
  // 2. Clear in-memory caches.
  // 3. Re-open database, re-run migrations.
  await ensureDatabase(api, api.env.toolPath);
}));
```

### 5.6 Streaming an LLM call

```js
async function summarize(api, modelId, text) {
  const messages = [
    { role: 'system', content: 'You summarize text concisely.' },
    { role: 'user', content: text },
  ];
  let out = '';
  for await (const chunk of api.lm.sendChatRequest(modelId, messages, { temperature: 0.2 })) {
    out += chunk.content;
    if (chunk.done) break;
  }
  return out;
}
```

### 5.7 Register a chat tool

```js
context.subscriptions.push(api.chat.registerTool('myExt_count_items', {
  description: 'Count items in the database matching an optional name filter.',
  parameters: {
    type: 'object',
    properties: {
      filter: { type: 'string', description: 'Optional substring to match in name.' },
    },
    required: [],
  },
  requiresConfirmation: false,
  handler: async (args) => {
    const filter = (args.filter || '').toString();
    const row = filter
      ? await db.get('SELECT COUNT(*) AS n FROM items WHERE name LIKE ?', ['%' + filter + '%'])
      : await db.get('SELECT COUNT(*) AS n FROM items');
    return { content: String(row?.n ?? 0) };
  },
}));
```

### 5.8 Open a thing in its own tab

A screen of your tool is a place (T3, Section 4.3b). A thing the person made or
opened gets its own tab:

```js
context.subscriptions.push(api.editors.registerEditorProvider('myExt.deck', {
  icon: 'layers',                                   // a restored tab with no icon of its own shows this one
  createEditorPane(container, input) {
    container.replaceChildren();
    const name = input?.name || 'Deck';
    api.ui.createPageHeader(container, { title: name }); // its title: where the keys land
    api.places.setTrail(input.id, [{ label: 'All Decks', location: { place: 'home' } }, { label: name }]);
    return { dispose() { container.replaceChildren(); } };
  },
}));

await api.editors.openEditor({ typeId: 'myExt.deck', title: 'Spanish', icon: 'layers', instanceId: 'deck-42' });
```

### 5.9 Status bar item

```js
const item = api.window.createStatusBarItem(1, 100); // Left, priority 100
item.text = '$(circle) Idle';
item.tooltip = 'Click to refresh';
item.command = 'myExt.refresh';
item.show();
context.subscriptions.push(item);
```

### 5.10 Theming entry point

Never hardcode colors, fonts, sizes, or spacing. **All visual rules live in Section 6.** Read it before writing any DOM.

---

## 6. UI Design Rules (mandatory)

Parallx is one app, not a federation of tools. An extension supplies **content and actions**; the workbench supplies **every piece of chrome**: buttons, page headers, empty states, menus, dropdowns, dialogs, tokens. **If you are writing CSS for a button, a header, a menu or a dialog, stop: there is a component for it (Section 6.3).** The build checks this: `tests/unit/extStyleRatchet.test.ts` counts raw colours, pixel font sizes, uppercase labels, emoji, native `confirm()` and native `<select>` per extension and fails if a count rises. A new extension starts at zero.

### 6.1 Identity (one paragraph)

Calm, dense, dark-first desktop workbench in the spirit of Linear and Obsidian: graphite surfaces, **one accent colour** (user-chosen, Steel by default), quiet secondary text, one main action per screen. Light mode is a first-class peer, never an afterthought. **The Parallx mark is the only sign of AI**: no sparkles, robots or speech bubbles. There is no brand purple (the old `#9333ea` is retired).

### 6.2 Iron rules

1. **Chrome comes from the kit** (Section 6.3): `api.ui.createButton`, `createIconButton`, `createPageHeader`, `createEmptyState`, `createSectionLabel`, `createFilterChip`, `createSegmented`, `createDropdown`, `createStackedBar`, `showContextMenu`, and `api.window.showConfirmModal` for confirmations. Never clone them.
2. **Never write a colour literal.** No hex, no `rgb()`/`rgba()` with numbers. Use the `--px-*` tokens in 6.4. (A data palette, such as category colours a user picks, is data, not styling.)
3. **Never write a pixel font size.** Use `--px-text-*` (6.5). Six sizes; nothing between them.
4. **Never set a font-family.** Inherit it (the user picks the app font in Appearance).
5. **Controls sit on the height ladder:** 28px default, 24px dense, 22px panel-dense (`--px-control-h`, `-sm`, `-xs`). One radius for controls: `--px-radius-sm`.
6. **No uppercase, no letter-spaced micro-labels.** Section labels are sentence case, `--px-text-sm`, weight 600, secondary colour (`createSectionLabel`).
7. **One primary action per view.** Everything else is secondary, ghost, or behind ⋯ (the page header enforces this).
8. **No emoji** in any UI string. Icons come from `api.icons.createIconHtml(id, size)`.
9. **No native dialogs or selects:** no `confirm()`, `alert()`, `prompt()`, `<select>`.
10. **Buttons that belong together are equal.** The parts of a switch (`createSegmented`) and the buttons that answer a dialog, a menu or a card are all as wide as the longest one. The kit does it for a switch; put the answers in a `px-btn-row` (with `--end` at the right, `--fill` across the whole width, `--pairs` two by two, `--wrap` where there may be no room). `tests/unit/equalPartsCompliance.test.ts` checks it.
11. **Stay in your container.** No `position: fixed` outside it, no `vh`/`vw`, no z-index (menus and dialogs from the kit already sit on the workbench's popup layer).

### 6.3 The kit: use these, do not style your own

```js
// Page header: title; one primary, up to two secondary (extras move into ⋯); ⋯ for the rest.
api.ui.createPageHeader(root, {
  title: 'Budget',
  subtitle: 'September 2026',
  primary:   { label: 'Sync Now', icon: 'refresh-cw', onClick: () => sync() },
  secondary: [{ label: 'Export', onClick: () => exportCsv() }],
  more:      [{ label: 'Settings', icon: 'settings', onSelect: () => openSettings() }],
});

// Buttons: kind 'primary' | 'secondary' (default) | 'ghost' | 'danger'; size 'md' (28) | 'sm' (24).
// A button is never an action written out as a phrase ("Save Over Original"),
// and an icon does not excuse one. The title, or the place it stands in, says
// what it acts on; the button is the verb ("Replace"). A choice between two
// ways is a switch or a menu, not two long buttons. A plain word needs no icon.
// A state is a switch (createToggle), never a button whose word flips.
// phraseButtonRatchet.test.ts counts the phrases per file; the count only falls.
api.ui.createButton(toolbar, { label: 'Add Account', icon: 'plus', onClick: add });
api.ui.createButton(row, { label: 'Remove', icon: 'trash-2', kind: 'danger', size: 'sm', onClick: remove });

// Toolbar actions are icons with a tooltip (title is required).
api.ui.createIconButton(toolbar, { icon: 'filter', title: 'Filter', onClick: openFilter });

// Empty state: one headline, one hint, one way out.
api.ui.createEmptyState(body, {
  icon: 'inbox',
  headline: 'No transactions yet.',
  hint: 'Sync an account or import a CSV to see them here.',
  action: { label: 'Import CSV', onClick: importCsv },
});

// Layout and text around your controls: the kit's block, never document.createElement.
// Refuses control tags (button, input, a, select) and on* attributes; rawDomRatchet counts the rest.
const card = api.ui.createBlock(body, 'div', { className: 'budget-card' });
api.ui.createBlock(card, 'span', { className: 'budget-card-name', text: account.name });

// A header or empty-state action can run a command instead of a handler (kitHandlerRatchet counts onClick):
// primary: { label: 'Export…', icon: 'download', command: 'budget.export', args: [accountId] }

// Section label inside a page or sidebar.
api.ui.createSectionLabel(sidebar, 'Accounts');

// Filters that narrow a list (several on at once): chips. aria-pressed carries the state.
const noted = api.ui.createFilterChip(bar, { label: 'Noted', count: 5, onToggle: (on) => refilter() });

// One choice of a few (a setting, a rating): the segmented switch.
api.ui.createSegmented(row, { ariaLabel: 'Sheet appearance', items: [{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }], value: 'light', onChange: save });
// The same choice as cards side by side, each with lines under its label (its name for a screen reader is all of it).
api.ui.createSegmented(row, { ariaLabel: 'The plan you follow', items: [{ value: 'floor', label: 'Floor', detail: ['104 h', '96 under 200'] }, { value: 'standard', label: 'Standard', detail: ['144 h', '56 under 200'] }], value: 'standard', onChange: follow });

// Counts in four states (how far along a paper, a deck, a unit is): THE stacked bar, never your own.
// Green good, yellow middling, red poor, the rest an outline; one order always; a part with nothing is not drawn.
// Never by hue alone: each state has its own texture too (good solid, middling hatched, poor ticked; on the thin
// bar solid, dashed, dotted), and under forced colours the parts are drawn in the system's colours.
// `label` is the whole bar spoken in full. A part with `command` (or `onClick`) is a button with its own name;
// without one the bar is one picture. `size: 'sm'` is a thin line for a list row, never pressable.
// A part's tooltip is its `label`; give `title` a shorter one when the row already says whose bar it is ('Wrong: 2').
// The tooltip is not the mouse's only: it shows when the keyboard's focus arrives on a part, on a tap of a part that
// does nothing else, and on a long press of one that acts (a tap there runs its action). Where there is room, also
// write the numbers out beside the bar; a tooltip is the only place for them nowhere.
api.ui.createStackedBar(row, { label: 'Mack, Questions: 12 right, 3 partly, 2 wrong, 5 not yet', parts: [
  { state: 'good', count: 12, label: 'Right: 12' },
  { state: 'middling', count: 3, label: 'Partly: 3' },
  { state: 'poor', count: 2, label: 'Mack, Questions, wrong: 2. Study these', command: 'myExt.study', args: ['mack', 'wrong'] },
  { state: 'rest', count: 5, label: 'Not yet: 5' },
] });   // → { element, update(options), dispose() }: update() redraws new counts in place and keeps the focus
// A legend's swatch is the bar's own: an element with class px-stacked-bar-key and the state, so tone and texture match the bars.
api.ui.createBlock(legend, 'span', { className: 'px-stacked-bar-key', attrs: { 'data-state': 'middling', 'aria-hidden': 'true' } });
// A bar on a surface other than the page's (a card) sets --px-bar-cut to that surface on its container: the textures are cut in it.

// One number (minutes, hours, a count): the number field. It takes the number on Enter or on leaving the field.
api.ui.createNumberField(row, { label: 'Minutes for Read pages 1 to 18', value: 45, min: 0, max: 600, step: 5, unit: 'min', onChange: (n) => save(n) });   // → { element, input, value, focus(), dispose() }
// A button with a figure after its words; `figureLabel` is the figure in full for a screen reader.
api.ui.createFigureButton(row, { label: 'Guide', icon: 'book-open', size: 'sm', figure: 'p. 11 of 31', figureLabel: 'page 11 of 31', command: 'myExt.openGuide' });   // → { element, setFigure(figure, figureLabel?) }
// A table of records: its column names sort (a second press turns it round), each record opens. The columns are your own grid.
api.ui.createSortHeadings(table, { id: 'myExt.sort', className: 'myExt-row', value: { by: 'date', way: 'desc' }, onChange: (sort) => draw(sort), columns: [{ id: 'date', label: 'Date', first: 'desc', says: ['oldest first', 'newest first'] }, { id: 'amount', label: 'Amount', first: 'desc', says: ['smallest first', 'largest first'], end: true }] });
const row = api.ui.createRecord(list, { label: item.name, className: 'myExt-row', onOpen: () => open(item) });   // fill it with createBlock(row, 'span', …) cells
// Quiet icon buttons of one size in the page's header, before ⋯: createPageHeader(head, { title, tools: [{ id, label: 'Search', icon: 'search', command: 'myExt.search' }], more })
// The bottom edge of a panel whose height the person sets: drag it (mouse, finger, pen) or step it with the arrow keys.
api.ui.createSizeEdge(panel, { id: 'myExt.notesHeight', label: 'Notes height', min: 120, max: 900, value: () => panel.offsetHeight, onPreview: (h) => { panel.style.height = `${h}px`; }, onChange: (h) => save(h) });   // → { element, refresh(), dispose() }
// A week of days, one pressed (aria-pressed); Left/Right/Home/End move along it. `label` is the whole day in words.
api.ui.createDayStrip(host, { id: 'myExt.week', label: 'Days of this week', value: today, onChange: (date) => show(date), days: [
  { value: '2026-12-05', name: 'Sat', figure: '3 h', sub: 'Mack', progress: 0.3, today: true, label: 'Saturday 5 December, today, 3 h, Mack' },
  // A day the person set himself (its hours, a day off, a paper put on it): `pinned` draws a pin ("Set by you");
  // its `label` says so in words too, since the pin is only seen.
  { value: '2026-12-06', name: 'Sun', figure: '4 h', pinned: true, label: 'Sunday 6 December, 4 h, hours set by you' },
] });   // → { element, value, update(days, value?), dispose() }
// Today is aria-current="date" and underlined; the day shown is aria-pressed. They may be one day or two.
// Rows a person puts in their own order: one helper for every route (a drag from the grip by mouse, pen or finger;
// Alt+ArrowUp / Alt+ArrowDown on any control of the row; Move Up / Move Down for the row's menu). Each move is said
// to a screen reader. It keeps no order: onMove changes your data, you draw the rows again, then call refresh().
const order = api.ui.makeReorderable(list, { rows: () => [...list.children], handle: (row) => row.querySelector('.grip'), nameOf: (row) => row.dataset.name, onMove: (from, to) => { move(from, to); draw(); order.refresh(); } });
api.ui.showContextMenu(anchor, [...order.menuItems(row), { separator: true }, { label: 'Remove', danger: true, onSelect: remove }]);

// No back link on a screen: the trail in the bar under the tabs is the way back (Section 4.3b).

// Choices: THE dropdown, never <select>. Menus: THE context menu.
const dd = api.ui.createDropdown(row, { items, selected: 'month', ariaLabel: 'Period' });
api.ui.showContextMenu(anchorEl, [{ label: 'Rename', icon: 'pencil', onSelect: rename }]);
// Several choices set together (a model, then a size): keepOpen rows leave the
// menu open and move their check; update() redraws when a choice changes the rest.
const menu = api.ui.showContextMenu(btn, build(), { anchorPosition: 'above' }); // rows: { label, checked, keepOpen: true, onSelect: () => { pick(); menu.update(build()); } }

// Confirmations: the app's modal, never confirm().
const ok = await api.window.showConfirmModal({ message: 'Delete this deck?', detail: 'Its 42 cards go too.', confirmLabel: 'Delete', danger: true });

// A look before something changes (a preview, a few fields): the kit's dialog. Its main button runs YOUR command,
// which closes the dialog when it has done the thing and leaves it open when the form is not yet right. Cancel and
// Escape close it; Tab stays inside; the focus goes back to what opened it. Fill `body` with kit controls.
const dialog = api.ui.showDialog({ id: 'myExt.replan', title: 'Replan', description: 'Three tasks would move.', primary: { label: 'Replan', icon: 'refresh-cw', command: 'myExt.replan', args: ['confirm'] } });
api.ui.createBlock(dialog.body, 'div', { text: 'Read Mack, pages 1 to 9: Monday to Thursday' });
// Fields he fills in: `form: true`, so a press outside does not close it and lose what was typed (Cancel and Escape
// still do). `wide: true` gives room for more than a few fields (a form with a preview under it).
const ask = api.ui.showDialog({ id: 'myExt.newPlan', title: 'New Plan', form: true, wide: true, primary: { label: 'Create', command: 'myExt.newPlan', args: ['confirm'] } });

// Any other dialog you build yourself (role="dialog", aria-modal="true") keeps Tab inside it; dispose when it closes.
const tabs = api.ui.keepTabInside(dialog, backdrop);

// Removed with a way back (the row can be put back): the Undo toast, not a question first.
api.ui.showUndoToast({ message: 'Deck removed', undo: () => restoreDeck(deck) });
```

If the kit lacks something you need, the kit grows (ask for it); the extension never clones a component.

#### The scene: give every control an id

The app keeps a live list of what is on screen (the scene), which the
assistant and the probes read. A kit control with an `id` is in it; one
without is drawn but not listed. Ids are stable within their surface and
read `<tool>.<name>`; a control that runs a bare command takes the
command's id. Your view or pane is already a surface owned by your tool.

```js
// Every kit function takes id (and hint); a button that runs a command records it.
api.ui.createButton(toolbar, { id: 'budget.sync', label: 'Sync Now', command: 'budget.sync' });
api.ui.createIconButton(toolbar, { id: 'budget.filter', icon: 'filter', title: 'Filter', onClick: openFilter });
api.ui.createFilterChip(bar, { id: 'budget.noted', label: 'Noted', onToggle: refilter });
api.ui.createSegmented(row, { id: 'budget.period', ariaLabel: 'Period', items, value: 'month', onChange: save });
api.ui.createDropdown(row, { id: 'budget.account', items, selected: 'main', ariaLabel: 'Account' });

// A repeated region (one card per account) is a surface with the row's id as instance;
// its buttons keep fixed ids. A list you render yourself is one entry.
const card = document.createElement('article');
api.ui.createSurface(card, { id: 'budget.account', owner: 'budget', label: account.name, instance: account.id });
api.ui.createButton(card, { id: 'budget.account.remove', label: 'Remove', kind: 'danger', size: 'sm', onClick: remove });
api.ui.createList(listEl, { id: 'budget.transactions', label: 'Transactions', rows: () => [...listEl.children], selected: () => selectedIds });

// Form controls: each declares its state (pressed, value, number, selection) itself.
api.ui.createToggle(form, { id: 'budget.roundUp', label: 'Round up', checked: true, onChange: save });
api.ui.createInput(form, { id: 'budget.name', label: 'Name', value: name });
api.ui.createSelect(form, { id: 'budget.currency', label: 'Currency', items, value: 'USD', onChange: save });
api.ui.createDateField(form, { id: 'budget.from', label: 'From', value: '2026-12-15', onChange: save }); // never <input type="date">
// A date not yet chosen: value '' shows `placeholder` (default "Choose a date") and is spoken "none chosen";
// `prefill` (YYYY-MM-DD) is the month it opens on, and nothing is picked until he picks a day.
// It is typed into as well as picked: a digit typed on the closed field opens it with the keys in its typed field
// (YYYY-MM-DD, the month following as it is typed; Enter picks it).
api.ui.createDateField(form, { id: 'budget.until', label: 'Until', value: '', placeholder: 'No end', prefill: '2027-01-01', onChange: save });
api.ui.createSlider(form, { id: 'budget.limit', label: 'Monthly limit', min: 0, max: 5000, value: 1200, onChange: save });
api.ui.createTabs(head, { id: 'budget.tabs', label: 'Sections', items: [{ id: 'spend', label: 'Spending' }], active: 'spend', onSelect: show });

// A menu you open is in the scene while it is open.
api.ui.createMenu(btn, { id: 'budget.more', label: 'More', items: [{ label: 'Export', onSelect: exportCsv }] });

// Chrome you drew yourself (a tab, a chip) keeps its DOM; declare it in place.
api.ui.declareControl(myTab, { id: 'budget.tab.accounts', label: 'Accounts', state: () => ({ kind: 'pressed', value: active }) });

// A dynamic id segment (a field's label, a category name) goes through sceneSlug: 'Saved So Far' is 'saved-so-far'.
api.ui.declareControl(input, { id: `budget.goal.${api.ui.sceneSlug(labelText)}`, label: labelText, kind: 'input', state: () => ({ kind: 'value', value: input.value }) });
```

### 6.4 Colour tokens (the only colours you may use)

| Token | Use for |
|---|---|
| `--px-text` | Body text, titles |
| `--px-text-secondary` | Labels, secondary text, section labels |
| `--px-text-muted` | Hints, captions, metadata |
| `--px-text-faint` | Timestamps, placeholders (still ≥ 4.5:1) |
| `--px-accent-text` | Accent used as text (links, an active label). Never `--px-accent` for text: it fails contrast in light mode |
| `--px-bg` | Page background |
| `--px-bg-elevated` | Cards, popovers, secondary buttons |
| `--px-bg-inset` | Inputs, wells, code |
| `--px-surface-hover` / `--px-surface-active` / `--px-surface-selected` | Row and control states |
| `--px-border` / `--px-border-strong` | Edges of floating surfaces and inputs |
| `--px-divider` | Separation inside a surface |
| `--px-accent`, `--px-accent-hover`, `--px-accent-soft`, `--px-accent-faint` | Accent fills (the primary button, a selected chip) |
| `--px-text-on-accent` | Text on an accent fill (picked per accent for contrast) |
| `--px-danger`, `--px-success`, `--px-warning`, `--px-info` (+ `-soft`) | Status, sparingly |
| `--px-shadow-sm` / `-md` / `-lg` | Floating surfaces only |

Every token has a light-mode value. Test your surface in both (Settings › Appearance › Mode).

### 6.5 Type, space, radius, controls

**Type (`--px-text-*`):** `xs` 11 captions and timestamps · `sm` 12 secondary text, labels, buttons · `base` 13 body, rows, inputs · `md` 15 card and dialog titles · `lg` 18 section titles · `xl` 22 page titles. (`2xs` 10 exists for dense badges only.) Weights: 400 and 600.

**Space (`--px-space-*`):** 1 = 4px, 2 = 8, 3 = 12, 4 = 16, 5 = 20, 6 = 24, 8 = 32.

**Radius (`--px-radius-*`):** `sm` 4 controls and rows · `md` 6 cards and popovers · `lg` 10 large panels · `full` counts and avatars only.

**Control height (`--px-control-h*`):** 28 default · `-sm` 24 dense · `-xs` 22 panel toolbars · `-lg` 32 hero actions only.

**Menu sizes (`--px-menu-w-*`, `--px-menu-h-*`):** three steps, no more. `sm` 160 wide, 240 tall (a few short actions) · `md` 240 wide, 360 tall (the usual menu, the menu bar) · `lg` 320 wide, 480 tall (items with a second line; the widest any menu grows). Heights stop at the window. A menu is as wide as its items between `sm` and `lg`; `ContextMenu.show({ size })` sets its floor and height cap. A list longer than its cap scrolls; never set a menu's width or height in pixels.

### 6.6 Layout

1. Every screen (each place, and each thing you draw) starts with `createPageHeader`: it is the screen's title, and where the keys land after a move. Content below it, padded `--px-space-6` horizontally.
2. **Sidebar = navigation inside your tool**: its content (accounts, decks, folders, filters), each row a place link with the one shared mark (Section 4.3b). Never the same destinations as your editor's own tabs, never a Settings row (settings live in the app's Settings, reached from the header's ⋯), never a full-width button at the bottom. The "new" action is a `+` icon button in the section label row.
3. One main column per view; side panels only when the content is a list → detail.
4. A view with nothing in it renders `createEmptyState`, centred in the area it describes.

### 6.7 Icons

1. Lucide ids via `api.icons.createIconHtml(id, size)`; 16px in rows and buttons, 14px in dense rows.
2. **One concept, one icon** across the app: `trash` for delete, `plus` for new, `settings` for settings, `refresh-cw` for refresh, `ellipsis` for more, `pencil` for rename, `px-ai-mark` for anything that calls the AI, and only for that.
3. Activity-bar icons are a single concrete noun: `wallet`, `image`, `folder`, `inbox`, `calendar`, `book-open`, `database`. Never `bot`, `sparkles` or `message-circle` (AI is the mark).
4. An icon of your own goes in the manifest (`contributes.icons`, Section 3.4), never inline in `main.js`: `id` like `px-<extId>`, Lucide-style markup in `currentColor`. It exists only while the extension runs and can never replace a core icon (a clash is skipped).

### 6.8 Copy

1. **Title Case for actions and titles** (buttons, menu items, tabs, page titles), with small joining words lowercase: `Add Account`, `Turn On`, `Import from CSV`, `Drawing and Painting`.
2. **Sentences for everything else**: hints, empty states, errors, toasts. End them with a period.
3. No exclamation marks, no emoji, no em dashes in labels, the ellipsis character `…` (not three dots) when an action opens a dialog.
4. Say each thing once. A button that is obvious needs no hint under it.
5. Never a dead end: a control that cannot run now says why in its tooltip and offers the fix in place (a "Turn On" action), not a toast after the click.

### 6.9 Quick reject test (before emitting)

Reject your own output if it contains any of: a `#` colour or `rgb(` with numbers; `font-size: <n>px`; `text-transform: uppercase`; `letter-spacing` on a label; an emoji; `confirm(` / `alert(` / `<select`; a hand-styled `<button>` where `api.ui.createButton` fits; more than one primary button in a view; `--vscode-*` or `--parallx-*` where a `--px-*` token exists.

---

## 7. Forbidden — never emit code that does any of these

1. **Do not** `import` from `src/` or any internal Parallx path. The only public surface is `api`.
2. **Do not** `require()` Node modules in `main.js` (it runs in the renderer). For filesystem access use `api.workspace.fs`.
3. **Do not** access the DOM outside a `createView`/`createEditorPane` container. Don't touch `document.body`.
4. **Do not** store secrets in `parallx-manifest.json`. Use `api.workspace.getConfiguration` or prompt the user.
5. **Do not** call `setInterval`/`setTimeout` for scheduling — use `api.cron`.
6. **Do not** invent API methods. If a capability isn't in Section 4, it doesn't exist. Tell the user.
7. **Do not** assume `api.lm`, `api.chat`, `api.mcp`, `api.cron`, or `api.database` are defined. **Always** check `if (api.lm) { … }` first.
8. **Do not** mutate the `api` object — it is frozen and assignments will throw in strict mode.
9. **Do not** use TypeScript syntax in `main.js`. The host loads it as plain ESM JavaScript.
10. **Do not** open files outside the workspace. `api.workspace.fs` enforces boundary checks.
11. **Do not** forget to dispose. Every `register*` call returns an `IDisposable` — push it onto `context.subscriptions`.
12. **Do not** include a `package.json` or `node_modules`. Extensions are single-file ESM. Bundle any deps inline.
13. **Do not** open a screen of your tool in a tab of its own (`api.editors.openEditor` for a list, a stats page, a settings page): screens are places in the tool's one tab (Section 4.3b). Do not write your own router, tab names, breadcrumbs, back links or history.
14. **Do not** bind Alt+Left, Alt+Right or the mouse's side buttons: Back and Forward are the core's.
15. **Do not** open a tab without an icon: `icon` on every `openEditor`, on the provider, and on `places.register`.

---

## 8. Templates (copy and fill the blanks)

For every template, replace `<PUBLISHER>`, `<NAME>` (each lower-case letters, digits and dashes: `reading-list`), `<EXT_ID>` (= `<PUBLISHER>.<NAME>`), `<DISPLAY>` (the tool's name in Title Case), `<DESCRIPTION>` (one sentence).

### T1: Sidebar View

`parallx-manifest.json`:
```json
{
  "manifestVersion": 1,
  "id": "<EXT_ID>",
  "name": "<DISPLAY>",
  "version": "0.1.0",
  "publisher": "<PUBLISHER>",
  "description": "<DESCRIPTION>",
  "main": "main.js",
  "activationEvents": ["onStartupFinished"],
  "engines": { "parallx": "^0.1.0" },
  "contributes": {
    "views": [
      { "id": "<EXT_ID>.main", "name": "<DISPLAY>", "defaultContainerId": "view.explorer" }
    ]
  }
}
```

`main.js`:
```js
const _disposables = [];

export async function activate(api, context) {
  context.subscriptions.push(api.views.registerViewProvider('<EXT_ID>.main', {
    createView(container) {
      container.innerHTML = '';
      const root = document.createElement('div');
      root.style.cssText = 'padding:12px;color:var(--vscode-foreground);';
      root.textContent = '<DISPLAY>';
      container.appendChild(root);
      return { dispose() { container.innerHTML = ''; } };
    },
  }));
}

export async function deactivate() {
  for (const d of _disposables) { try { d.dispose(); } catch {} }
  _disposables.length = 0;
}
```

### T2: Activity Bar Container + View

`parallx-manifest.json`:
```json
{
  "manifestVersion": 1,
  "id": "<EXT_ID>",
  "name": "<DISPLAY>",
  "version": "0.1.0",
  "publisher": "<PUBLISHER>",
  "description": "<DESCRIPTION>",
  "main": "main.js",
  "activationEvents": ["onStartupFinished"],
  "engines": { "parallx": "^0.1.0" },
  "contributes": {
    "viewContainers": [
      { "id": "<EXT_ID>-container", "title": "<DISPLAY>", "icon": "wallet", "location": "sidebar" }
    ],
    "views": [
      { "id": "<EXT_ID>.main", "name": "<DISPLAY>", "defaultContainerId": "<EXT_ID>-container" }
    ]
  }
}
```

`main.js`: same as T1, but the container icon now appears in the activity bar.

### T3: A Tool with Places

The template for any tool with a screen. Two places (Overview, Stats) share the
tool's one tab, a column in the activity bar goes to them, and a command opens
the tool. Add a place by adding it to `PLACES` and drawing it in `show`; add a
thing with Section 5.8.

`parallx-manifest.json`:
```json
{
  "manifestVersion": 1,
  "id": "<EXT_ID>",
  "name": "<DISPLAY>",
  "version": "0.1.0",
  "publisher": "<PUBLISHER>",
  "description": "<DESCRIPTION>",
  "main": "main.js",
  "activationEvents": ["onStartupFinished"],
  "engines": { "parallx": "^0.1.0" },
  "contributes": {
    "commands": [
      { "id": "<EXT_ID>.open", "title": "Open <DISPLAY>", "category": "<DISPLAY>" }
    ],
    "viewContainers": [
      { "id": "<EXT_ID>-container", "title": "<DISPLAY>", "icon": "list", "location": "sidebar" }
    ],
    "views": [
      { "id": "<EXT_ID>.column", "name": "<DISPLAY>", "defaultContainerId": "<EXT_ID>-container" }
    ]
  }
}
```

`main.js`:
```js
const TOOL = '<NAME>'; // the address segment: parallx://place/<NAME>/<place>
const ICON = 'list';
const PLACES = [
  { id: 'overview', title: 'Overview' },
  { id: 'stats', title: 'Stats' },
];
const titleOf = (place) => (PLACES.find((p) => p.id === place) || PLACES[0]).title;

export async function activate(api, context) {
  // The tool's screens: places in ONE tab. The core names the tab for the place, with ICON,
  // and keeps the trail, Back and Forward, the address and where the keys land.
  context.subscriptions.push(api.places.register({
    id: TOOL,
    title: '<DISPLAY>',
    icon: ICON,
    places: PLACES,
    createView(container) {
      let links = [];
      const clear = () => { for (const d of links) d.dispose(); links = []; container.replaceChildren(); };
      return {
        show(location) {
          clear();
          // Every screen's title is the kit's page header (it pads itself); the page below it is padded.
          api.ui.createPageHeader(container, { title: titleOf(location.place) });
          const page = api.ui.createBlock(container, 'div');
          page.style.padding = '0 var(--px-space-6)';
          if (location.place === 'stats') {
            api.ui.createEmptyState(page, { headline: 'Nothing counted yet.', hint: 'Stats show here once there is something to count.' });
            return;
          }
          // A link on the page moves this tab (the tool's go command, as host.go would); Ctrl+click opens it in a tab of its own.
          const toStats = api.ui.createButton(page, { id: '<EXT_ID>.overview.stats', label: 'See Stats', command: '<EXT_ID>.go', args: ['stats'] });
          links.push(api.ui.bindPlaceLink(toStats, api.places.addressOf(TOOL, { place: 'stats' })));
        },
        dispose() { clear(); },
      };
    },
  }));

  // The column: a row per place, each a place link; the row of the place the tab is on carries the one mark.
  context.subscriptions.push(api.views.registerViewProvider('<EXT_ID>.column', {
    createView(container) {
      const rows = PLACES.map((p) => {
        const row = api.ui.createButton(container, { id: `<EXT_ID>.column.${p.id}`, label: p.title, kind: 'ghost', size: 'sm', command: '<EXT_ID>.go', args: [p.id] });
        row.dataset.place = p.id;
        return row;
      });
      const mark = (place) => { for (const r of rows) api.ui.markCurrent(r, r.dataset.place === place); };
      const own = rows.map((r) => api.ui.bindPlaceLink(r, api.places.addressOf(TOOL, { place: r.dataset.place })));
      own.push(api.places.onDidMove(({ tool, location }) => { if (tool === TOOL) mark(location.place); }));
      const at = api.places.current(TOOL);
      if (at) mark(at.place);
      return { dispose() { for (const d of own) d.dispose(); container.replaceChildren(); } };
    },
  }));

  // Every way in goes to the place: no tab of its own.
  context.subscriptions.push(api.commands.registerCommand('<EXT_ID>.open', () => api.places.open({ tool: TOOL })));
  // Not in the manifest: it needs a place to go to, so it is not a palette command.
  context.subscriptions.push(api.commands.registerCommand('<EXT_ID>.go', (place) => api.places.open({ tool: TOOL, place })));
}

export async function deactivate() {}
```

### T4: Command Only

```json
{
  "manifestVersion": 1,
  "id": "<EXT_ID>",
  "name": "<DISPLAY>",
  "version": "0.1.0",
  "publisher": "<PUBLISHER>",
  "description": "<DESCRIPTION>",
  "main": "main.js",
  "activationEvents": ["onCommand:<EXT_ID>.run"],
  "engines": { "parallx": "^0.1.0" },
  "contributes": {
    "commands": [
      { "id": "<EXT_ID>.run", "title": "<DISPLAY>: Run", "category": "<DISPLAY>" }
    ],
    "keybindings": [
      { "command": "<EXT_ID>.run", "key": "Ctrl+Alt+R" }
    ]
  }
}
```

```js
export async function activate(api, context) {
  context.subscriptions.push(api.commands.registerCommand('<EXT_ID>.run', async () => {
    await api.window.showInformationMessage('<DISPLAY> ran.');
  }));
}
export async function deactivate() {}
```

### T5: Chat Tool

```json
{
  "manifestVersion": 1,
  "id": "<EXT_ID>",
  "name": "<DISPLAY>",
  "version": "0.1.0",
  "publisher": "<PUBLISHER>",
  "description": "<DESCRIPTION>",
  "main": "main.js",
  "activationEvents": ["onStartupFinished"],
  "engines": { "parallx": "^0.1.0" },
  "contributes": {}
}
```

```js
export async function activate(api, context) {
  if (!api.chat) {
    console.warn('<DISPLAY>: api.chat unavailable');
    return;
  }
  context.subscriptions.push(api.chat.registerTool('<EXT_ID>_now', {
    description: 'Return the current time as ISO 8601.',
    parameters: { type: 'object', properties: {}, required: [] },
    requiresConfirmation: false,
    handler: async () => ({ content: new Date().toISOString() }),
  }));
}
export async function deactivate() {}
```

### T6: Status Bar Item

```json
{
  "manifestVersion": 1,
  "id": "<EXT_ID>",
  "name": "<DISPLAY>",
  "version": "0.1.0",
  "publisher": "<PUBLISHER>",
  "description": "<DESCRIPTION>",
  "main": "main.js",
  "activationEvents": ["onStartupFinished"],
  "engines": { "parallx": "^0.1.0" },
  "contributes": {
    "commands": [
      { "id": "<EXT_ID>.click", "title": "<DISPLAY>: Click status item" }
    ]
  }
}
```

```js
export async function activate(api, context) {
  const item = api.window.createStatusBarItem(1, 100);
  item.text = '$(circle) <DISPLAY>';
  item.tooltip = '<DISPLAY>';
  item.command = '<EXT_ID>.click';
  item.show();
  context.subscriptions.push(item);

  context.subscriptions.push(api.commands.registerCommand('<EXT_ID>.click', () =>
    api.window.showInformationMessage('Clicked.'),
  ));
}
export async function deactivate() {}
```

### T7: MCP Consumer

Manifest: same as T4 (or T1 — depends on UX). Activation: `["onStartupFinished"]`.

```js
export async function activate(api, context) {
  context.subscriptions.push(api.commands.registerCommand('<EXT_ID>.invoke', async () => {
    if (!api.mcp) { await api.window.showErrorMessage('MCP unavailable.'); return; }
    const result = await api.mcp.invokeTool('mcp__<server>__<tool>', { /* args */ });
    if (result.isError) {
      await api.window.showErrorMessage('MCP failed: ' + result.content[0]?.text);
      return;
    }
    await api.window.showInformationMessage(result.content[0]?.text || 'Done.');
  }));
}
export async function deactivate() {}
```

### T8: Cron Job

```json
{
  "manifestVersion": 1,
  "id": "<EXT_ID>",
  "name": "<DISPLAY>",
  "version": "0.1.0",
  "publisher": "<PUBLISHER>",
  "description": "<DESCRIPTION>",
  "main": "main.js",
  "activationEvents": ["onStartupFinished"],
  "engines": { "parallx": "^0.1.0" },
  "contributes": {
    "commands": [
      { "id": "<EXT_ID>.run", "title": "<DISPLAY>: Run now" }
    ],
    "configuration": [{
      "title": "<DISPLAY>",
      "properties": {
        "<EXT_ID_NODOT>.intervalMinutes": {
          "type": "number", "default": 30, "minimum": 5, "maximum": 1440,
          "description": "How often the job runs."
        }
      }
    }]
  }
}
```

```js
export async function activate(api, context) {
  context.subscriptions.push(api.commands.registerCommand('<EXT_ID>.run', async () => {
    // … do the work …
    await api.window.showInformationMessage('<DISPLAY>: ran.');
  }));

  if (api.cron) {
    const minutes = api.workspace.getConfiguration('<EXT_ID_NODOT>').get('intervalMinutes', 30);
    api.cron.upsertJob({
      id: '<EXT_ID>.scheduled',
      schedule: { every: `${minutes}m` },
      payload: { agentTurn: 'Run <DISPLAY> now and report briefly.' },
      wakeMode: 'next-heartbeat',
      enabled: true,
    });
  }
}
export async function deactivate() {}
```

### T9: Database (combine with any other template)

**Add** `db/migrations/<EXT_ID_NODOT>_001_initial.sql`:
```sql
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

**Add** to top of `main.js`:
```js
let _api = null;
let _toolPath = '';
const db = {
  async run(sql, p = []) { const r = await _api.database.run(sql, p); if (r.error) throw new Error(r.error.message); return r; },
  async get(sql, p = []) { const r = await _api.database.get(sql, p); if (r.error) throw new Error(r.error.message); return r.row; },
  async all(sql, p = []) { const r = await _api.database.all(sql, p); if (r.error) throw new Error(r.error.message); return r.rows; },
};

async function ensureDatabase(api) {
  const open = await api.database.open();
  if (open.error) { console.error('[<DISPLAY>] open failed:', open.error.message); return false; }
  const sep = _toolPath.includes('\\') ? '\\' : '/';
  const dir = _toolPath + sep + 'db' + sep + 'migrations';
  const mig = await api.database.migrate(dir);
  if (mig.error) { console.error('[<DISPLAY>] migrate failed:', mig.error.message); return false; }
  return true;
}
```

**Add** to top of `activate(api, context)`:
```js
_api = api;
_toolPath = api.env.toolPath;
if (!api.database) { console.error('<DISPLAY>: api.database unavailable'); return; }
if (!(await ensureDatabase(api))) return;

context.subscriptions.push(api.workspace.onDidChangeWorkspace(async () => {
  await ensureDatabase(api);
}));
```

---

## 9. Final checklist (run before emitting)

Before responding to the user, verify each of these:

**Structure:**
- [ ] Output contains exactly `parallx-manifest.json` and `main.js` (plus `db/migrations/*.sql` if T9).
- [ ] Manifest has all 8 required top-level fields (Section 3.1).
- [ ] Every command in `contributes.commands` is also `registerCommand`-ed in `activate()`.
- [ ] Every view in `contributes.views` is also `registerViewProvider`-ed in `activate()`.
- [ ] Every editor in `contributes.editors` is also `registerEditorProvider`-ed in `activate()`.

**Code:**
- [ ] No `import` from `src/` or `vscode`.
- [ ] No `require()` of Node built-ins.
- [ ] Every disposable returned by `api.*` is pushed onto `context.subscriptions`.
- [ ] Optional APIs (`lm`, `chat`, `mcp`, `cron`, `database`) are guarded with `if (api.X)`.
- [ ] If the extension uses a database, `onDidChangeWorkspace` re-runs `ensureDatabase`.
- [ ] `activate` is `export async function activate(api, context)` and `deactivate` is `export async function deactivate()`.
- [ ] No TypeScript-only syntax in `main.js`.

**Moving (Section 4.3b):**
- [ ] Every screen of the tool is a place in its one tab (`api.places.register`); no screen opens with `api.editors.openEditor`.
- [ ] Only things (what the person made or opened) get a tab of their own, each with its trail (`places.setTrail`).
- [ ] Every way in (commands, column rows, links, cards) calls `api.places.open`; a link on the page calls `host.go`.
- [ ] Every tab has an icon: `icon` on `places.register`, on every `openEditor` and on each editor provider.
- [ ] Every screen, place or thing, starts with `api.ui.createPageHeader` (its title).
- [ ] No router, tab names, breadcrumb, back link or history of the tool's own; no keys for Alt+Left/Right.
- [ ] Column rows are place links (`api.ui.bindPlaceLink`) and the current one has `api.ui.markCurrent`.
- [ ] A form or a detail over a place is a popover that gives the keys back when it closes.

**UI / Design (Section 6):**
- [ ] Buttons, page headers, empty states, section labels come from `api.ui` (6.3); no hand-styled chrome.
- [ ] Zero colour literals; every colour is a `--px-*` token (6.4); accent as text uses `--px-accent-text`.
- [ ] Zero pixel font sizes; every size is `--px-text-*` (6.5). No font-family set.
- [ ] No `text-transform: uppercase`, no letter-spaced labels.
- [ ] At most one primary button per view.
- [ ] Zero emoji; icons via `api.icons.createIconHtml`; AI shown only by `px-ai-mark`.
- [ ] No `confirm()` / `alert()` / `<select>`; the kit's modal and dropdown instead.
- [ ] Actions and titles in Title Case; hints and messages are sentences with a period.
- [ ] Checked in light mode as well as dark.

If any box is unchecked, fix the code before responding.

---

## 10. Quick API cheatsheet

```
api.commands.{registerCommand, executeCommand, getCommands}
api.views.{registerViewProvider, setBadge}
api.editors.{registerEditorProvider, openEditor, closeEditor, openFileEditor, setEditorStatus, setEditorPosition, createEditorBar, openEditors, onDidChangeOpenEditors}
api.places.{register, open, current, addressOf, setTrail, setTitle, onDidMove}   // a tool's screens; things through api.editors
api.ui.{createPageHeader, markCurrent, bindPlaceLink, keepTabInside, …}        // the kit, Section 6.3
api.window.{showInformationMessage, showWarningMessage, showErrorMessage, showInputBox, showQuickPick,
            createOutputChannel, createStatusBarItem, activeColorTheme, onDidChangeActiveColorTheme, startDrag}
api.workspace.{getConfiguration, onDidChangeConfiguration, workspaceFolders, getWorkspaceFolder,
               onDidChangeWorkspaceFolders, onDidChangeWorkspace, onDidRename, onDidFilesChange,
               name, getCanvasPages, getCanvasPageTree, onDidChangeCanvasPages, listFiles, onDidMoveFiles, fs}
api.workspace.fs.{readFile, writeFile, stat, readdir, exists, rename, delete, mkdir}
api.context.{createContextKey, getContextValue}
api.icons.{getIcon, hasIcon, getAllIconIds, createIconHtml, getFileTypeIcon}
api.tools.{getAll, getById, isEnabled, setEnabled, onDidChangeEnablement,
           installFromFile, uninstall, onDidInstallTool, onDidUninstallTool, onDidChangeTools}
api.env.{appName, appVersion, toolPath, timeZone}
api.canvas.registerBlock({ typeId, label, description, icon, defaultConfig, render, readable?, privateConfig?, formerTypeIds?, sizable?, page?, settings? })
api.canvas.databases.{list, get, create, createPage, ensureColumns, listRows, getRow, addRow, updateRow, removeRow, onDidChange, open}
api.work.{createClock, createClockStatus, idleMinutes, dayOf, registerProvider, providers, onDidChangeProviders}
api.lm?.{getModels, sendChatRequest, registerProvider, onDidChangeModels, parseJson} // may be undefined
api.chat?.{createChatParticipant, registerTool, registerDropHandler,
           shownSession, onDidChangeShownSession}                                      // may be undefined
api.mcp?.{invokeTool, listTools}                                                     // may be undefined
api.cron?.{upsertJob, removeJob}                                                     // may be undefined
api.database?.{open, close, migrate, run, get, all, runTransaction, isOpen}          // external extensions only
context.{subscriptions, globalState, workspaceState, toolPath, toolUri}
```

End of guide.
