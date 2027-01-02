/**
 * gateCompliance.test.ts — Structural gate compliance test
 *
 * Reads every canvas child file's source and asserts that its relative
 * imports only come from the designated parent gate.  This test is the
 * automated guardrail for the five-registry gate architecture.
 *
 * If this test fails, someone added a direct cross-registry import.
 * Fix it by adding a re-export to the appropriate gate file.
 */

import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync, readdirSync, statSync } from 'fs';
import { resolve, relative } from 'path';

// ── Canvas root ─────────────────────────────────────────────────────────────

const CANVAS_DIR = resolve(__dirname, '../../src/built-in/canvas');

// ── Gate files (not children — they ARE gates) ──────────────────────────────

const GATE_FILES = new Set([
  'config/iconRegistry.ts',
  'config/blockRegistry.ts',
  'menus/canvasMenuRegistry.ts',
  'config/blockStateRegistry/blockStateRegistry.ts',
  'handles/handleRegistry.ts',
  'database/databaseRegistry.ts',
]);

// ── Gate-to-gate allowed edges ──────────────────────────────────────────────
// Encodes the "go to source" principle: each gate may only import from the
// gates that OWN the symbols it needs.  No pass-through intermediaries.
//
// Adding an edge here requires justification — the target gate must actually
// own the symbol being imported (not just re-export it from somewhere else).

const GATE_IMPORT_RULES: Record<string, string[]> = {
  'config/iconRegistry.ts':                         [],  // leaf — no gate deps
  'config/blockRegistry.ts':                         ['config/iconRegistry', 'config/blockStateRegistry/blockStateRegistry', 'database/databaseTypes', 'database/databaseRegistry'],
  'menus/canvasMenuRegistry.ts':                     ['config/blockRegistry', 'writing/sentence', 'config/iconRegistry', 'config/blockStateRegistry/blockStateRegistry'],
  'config/blockStateRegistry/blockStateRegistry.ts': ['config/blockRegistry'],
  'handles/handleRegistry.ts':                       ['config/blockRegistry', 'config/iconRegistry', 'config/blockStateRegistry/blockStateRegistry', 'menus/canvasMenuRegistry'],
  'database/databaseRegistry.ts':                    ['config/iconRegistry', 'canvasTypes', 'header/pageChrome'],
};

// ── Orchestrators (exempt — they wire gates together) ───────────────────────

const EXEMPT_FILES = new Set([
  'canvasEditorProvider.ts',       // Top-level orchestrator
  'canvasEditorView.ts',           // Embeddable editor host — orchestrator that wires the same gates as the provider
  'canvasTypes.ts',                // Shared type definitions
  'canvasDataService.ts',          // Data layer (no gate interaction)
  'canvasIcons.ts',                // Raw icon data (consumed only by IconRegistry)
  'contentSchema.ts',              // Schema constants
  'unknownContent.ts',             // Unknown-node placeholders (pure JSON, like contentSchema)
  'paneMirror.ts',                 // Editors of one page share edits (no gate interaction)
  'ribbonPlace.ts',                // Which group's ribbon goes with which pane (pure DOM, no gate interaction)
  'reloadMerge.ts',                // Reload keeps unsaved edits (pure JSON, no gate interaction)
  'externalDocApply.ts',           // Another writer's doc into an open editor (diff + one transaction)
  'pageCommands.ts',               // Favorite, Move To… and the word count as commands (data service, the ribbon's count)
  'pageLinks.ts',                  // In-app link hrefs (parallx-page:<page>#<block>)
  'pageMoveTargets.ts',            // Move To…: which pages a page can go under (pure)
  'markdownExport.ts',             // Export utility
  'markdownImport.ts',             // Import utility (M64 Iter 1)
  'dashboardWidgets.ts',           // Dashboard widget contribution (data service + markdownExport only; no gate interaction)
  'pageSources.ts',                // What tools and Quick Open see of the pages (data service only; no gate interaction)
  'manifest.ts',                   // The tool's manifest: declarative data, no gate interaction
  'main.ts',                       // Activation entry point
  'canvas.css',                    // Stylesheet
  'scanPage.css',                  // Stylesheet: the mark on a block of a page made from a document
  'database/databaseTypes.ts',     // Database type definitions (M8)
  'database/databaseDataService.ts', // Database data layer (M8)
  'database/database.css',         // Database stylesheet (M8 Phase 2)
  'database/databaseViewModel.ts', // Pure filter/sort/group evaluation
  'database/cellValues.ts',        // One stored shape per property type
  'database/databaseEditorPane.ts', // Full-page database editor (table/board)
  'database/boardCardKeys.ts',     // A board card from the keyboard (no imports)
  'database/rowPropertiesSection.ts', // Row-page database properties section
  'database/legacyPropertyMigration.ts', // One-time legacy property migration
  'canvasDocDiff.ts',              // Pure block-diff core for surgical live updates
  'ai/relatePagesTool.ts',         // canvas_relate_pages tool (dep-injected)
  'ai/databaseTools.ts',           // database AI tools (dep-injected)
  'properties/propertyTypes.ts',   // Property type definitions (M55)
  'properties/propertyEditors.ts', // Type-specific editors (M55 D3)
  'properties/propertyPicker.ts',  // Add-property picker (M55 D3)
  'surfaces/canvasSurface.ts',     // M58 W6 — CanvasSurfacePlugin (read-only stub; no canvas-internal imports)
  'ai/canvasAITools.ts',           // M84 — AI tool registration (takes DB as a dependency)
  'ai/pageTools.ts',               // M84 — canvas page AI tools (moved from chat)
  'ai/blockTools.ts',              // M84 — canvas block AI tools (moved from chat)
  'ai/blockApi.ts',                // M84 — block manipulation helpers for the AI tools
  'ai/pageWriter.ts',              // The one way the AI tools write pages (data service or bare DB)
  'pageEditChange.ts',             // is a save an edit, and how much: pure, over contentSchema and the version diff
  'blankGuard.ts',                 // a save never blanks a page nobody emptied: pure, over contentSchema
  'openPageState.ts',              // small helpers over an open editor, over unknownContent
  'externalReveal.ts',             // what the AI wrote, shown block by block over an open editor (PM only)
  'attachments.ts',                // files on a page: kept and opened, over imageStore
  'pageCounts.ts',                 // how long a page is: pure, for the ribbon and the read tool
  'pageReading.ts',                // a page looked at is read: watches its scroller, no canvas imports
  'ai/editPageTool.ts',            // canvas_edit_page, beside the other page tools
  'ai/callWords.ts',               // What a canvas tool's call did, in words: pure functions
  'ai/toolArgs.ts',                // How the AI tools read a call's arguments: pure functions
  'ai/pageFindTool.ts',            // canvas_find_pages (takes DB as a dependency)
  'ai/pageMoveTool.ts',            // canvas_move_page (dep-injected)
  'ai/pagePropertyTool.ts',        // canvas_set_page_property (dep-injected)
  'ai/pageStyleTool.ts',           // canvas_set_page_style (dep-injected)
  'ai/pageEdit.ts',                // What an AI edit may do to a page's blocks: pure functions, imports only a type from blockApi
  'ai/blockStore.ts',              // api.canvas.blocks: a tool's blocks on pages, found and changed in place
  'canvasSidebarDragState.ts',     // M77 Phase 7 — pure DnD state machine (no canvas-internal imports)
  'canvasTemplates.ts',            // M77 Phase 11.4 — pure data, no canvas imports
  'canvasTemplatePicker.ts',       // M77 Phase 11.4 — standalone modal, only imports its own template data
  'canvasShortcutsOverlay.ts',     // M77 Phase 11.6 — standalone modal, no canvas-internal imports
  'canvasVersionHistoryPanel.ts',  // standalone version-history modal (list/preview/restore)
]);

// ── Child → allowed gate path fragments ─────────────────────────────────────
//
// For each child file, list the path fragments that are allowed in its
// relative imports.  A child may import from:
//   1. Its parent gate (required)
//   2. External packages (@tiptap, katex, etc.) — always allowed
//   3. Platform/UI utilities (../../platform, ../../ui, ../../editor) — always allowed
//   4. canvasTypes.ts, canvasEditorProvider.ts — type-only shared files
//
// The test only checks relative imports that resolve within the canvas
// directory.  External and platform imports are always permitted.

const GATE_RULES: Record<string, string[]> = {

  // ── BlockRegistry children ──────────────────────────────────────────────
  'extensions/calloutNode.ts':             ['config/blockRegistry'],
  'extensions/columnNodes.ts':             ['config/blockRegistry'],
  'extensions/mediaNodes.ts':              ['config/blockRegistry'],
  'extensions/unsupportedContentNodes.ts': [],
  'extensions/bookmarkNode.ts':            ['extensions/liveBlock'],
  'extensions/pictureNode.ts':             [],
  'extensions/codeBlockNode.ts':           ['extensions/shownBlocks'],
  'extensions/shownBlocks.ts':             [],  // which block a command was pressed in
  'extensions/pageBlockNode.ts':           ['config/blockRegistry'],
  'extensions/conceptMapNode.ts':          ['config/blockRegistry'],
  // M93 — the ⋯ menu / Ctrl+P lazy-load the PDF export dialog.
  'header/pageChrome.ts':                  ['config/blockRegistry', 'canvasVersionHistoryPanel', 'export/pdfExportDialog', 'config/fontRegistry', 'header/pageFontMenu', 'header/titleEnter', 'header/favoriteCorner', 'header/wordCount'],
  'canvasSidebarKeyboardMove.ts':          ['canvasTypes'],  // Ctrl+Shift+arrows in the page tree, split out of canvasSidebar
  // The page menu's Font section, split out of pageChrome.
  'header/pageFontMenu.ts':                ['config/blockRegistry', 'config/fontRegistry', 'canvasTypes'],
  // contentSchema: the versioned-envelope decoder for the md-export action
  // (raw JSON.parse of page.content hands the wrapper to the converter and
  // silently exports title-only markdown — the M93 flashcards bug).
  'canvasSidebar.ts':                      ['config/blockRegistry', 'database/databaseRegistry', 'canvasSidebarDragState', 'contentSchema', 'pageLinks', 'canvasSidebarKeyboardMove', 'canvasTrashPanel'],
  'canvasTrashPanel.ts':                   ['config/blockRegistry', 'contentSchema', 'canvasTypes'],  // the sidebar's Trash, split out of canvasSidebar
  'canvasVersionDiff.ts':                  [],  // what a saved version changed: pure, no canvas imports
  // Open As Page: a reading as page JSON (pure), and the making and linking of such a page.
  'scanPageDoc.ts':                        ['markdownImport'],
  'scanPage.ts':                           ['scanPageDoc', 'imageStore', 'markdownImport', 'contentSchema'],

  // tiptapExtensions.ts — assembler role: imports from blockRegistry +
  // infrastructure extensions that have zero canvas-internal imports.
  'config/tiptapExtensions.ts':            ['config/blockRegistry', 'extensions/', 'plugins/', 'pageLinks', 'imageStore', 'writing/writingHelp'],

  // ── CanvasMenuRegistry children ─────────────────────────────────────────
  'menus/slashMenu.ts':                    ['menus/canvasMenuRegistry', 'menus/slashMenuInsert'],
  'menus/mentionMenu.ts':                  ['menus/canvasMenuRegistry', 'pageLinks'],   // "@" page picker
  'menus/bubbleMenu.ts':                   ['menus/canvasMenuRegistry'],
  'menus/blockActionMenu.ts':              ['menus/canvasMenuRegistry', 'pageLinks'],
  'menus/tableActionMenu.ts':              ['menus/canvasMenuRegistry'],
  'menus/iconMenu.ts':                     ['menus/canvasMenuRegistry'],
  'menus/coverMenu.ts':                    ['menus/canvasMenuRegistry'],
  'menus/inlineAIChat.ts':                 ['menus/canvasMenuRegistry', 'menus/inlineAIReplace'],   // M48 Phase 5
  'menus/inlineAIReplace.ts':              [],  // Replace action: markdown in and out, tracked range
  'math/inlineMathEditor.ts':              ['menus/canvasMenuRegistry', 'math/formulaEditor', 'math/mathWords'],
  'math/formulaEditor.ts':                 ['extensions/liveBlock', 'math/mathWords', 'math/mathCompletions', 'math/mathRender', 'math/mathValues'],  // the one editor of block and inline formulas
  'math/inlineMathNode.ts':                ['math/formulaEditor', 'math/mathWords', 'math/mathRender'],
  'math/mathRender.ts':                    [],  // drawing a formula and saying why one cannot be drawn
  'math/mathWords.ts':                     ['math/mathVocabulary'],  // plain math to LaTeX and back (pure)
  'math/mathCompletions.ts':               ['math/mathVocabulary'],  // what the formula field offers (pure)
  'math/mathCompute.ts':                   ['math/mathWords', 'math/mathVocabulary'],  // the arithmetic of a formula (pure)
  'math/mathValues.ts':                    ['math/mathWords', 'math/mathCompute'],  // "where n = 5" after a formula (pure)
  'math/valueTables.ts':                   ['math/mathCompute', 'math/mathValues'],  // a table of the page as numbers
  'math/valueLine.ts':                     ['math/mathCompute', 'math/mathValues', 'math/mathRender'],  // the values and the answer under a formula
  'math/mathVocabulary.ts':                [],  // the words of the formula editor (pure data)
  'menus/slashMenuItems.ts':               [],  // pure data — zero imports
  'menus/slashMenuQuery.ts':               [],  // the "/" trigger rule and search ranking: pure
  'menus/slashMenuInsert.ts':              ['menus/slashMenuQuery'],  // where the "/" is, where a pick goes
  'menus/inputPasteContextMenu.ts':        [],  // pure UI — no canvas imports
  'menus/inputIsolation.ts':               [],  // pure UI helper — no canvas imports
  'menus/insertTarget.ts':                 [],  // tracks an insert popup's target through edits (C11)
  'menus/imageInsertPopup.ts':             ['menus/inputIsolation', 'menus/imagePathResolver', 'menus/insertTarget', 'imageStore'],  // pure UI
  'menus/imagePathResolver.ts':            [],  // pure utility — zero canvas imports
  'menus/mediaInsertPopup.ts':             ['attachments', 'menus/inputPasteContextMenu', 'menus/inputIsolation', 'menus/insertTarget'],  // pure UI
  'menus/bookmarkInsertPopup.ts':          ['menus/inputPasteContextMenu', 'menus/inputIsolation', 'menus/insertTarget'],  // pure UI

  // ── BlockStateRegistry children ─────────────────────────────────────────
  'config/blockStateRegistry/blockUnit.ts':           ['config/blockStateRegistry/blockStateRegistry'],
  'config/blockStateRegistry/blockLifecycle.ts':      ['config/blockStateRegistry/blockStateRegistry'],
  'config/blockStateRegistry/blockTransforms.ts':     ['config/blockStateRegistry/blockStateRegistry'],
  'config/blockStateRegistry/blockMovement.ts':       ['config/blockStateRegistry/blockStateRegistry'],
  'config/blockStateRegistry/columnCreation.ts':      ['config/blockStateRegistry/blockStateRegistry'],
  'config/blockStateRegistry/columnInvariants.ts':    ['config/blockStateRegistry/blockStateRegistry'],  // PAGE_CONTAINERS via resolveBlockAncestry
  'config/blockStateRegistry/crossPageMovement.ts':   ['config/blockStateRegistry/blockStateRegistry'],
  'config/blockStateRegistry/blockNesting.ts':         ['config/blockStateRegistry/blockStateRegistry'],
  // Table row/column structure ops — pure ProseMirror, zero canvas imports.
  'config/blockStateRegistry/tableOps.ts':            ['config/blockStateRegistry/blockStateRegistry'],
  'config/blockStateRegistry/pageBlockDropRouting.ts': ['config/blockStateRegistry/blockStateRegistry'],
  'config/blockStateRegistry/dragSession.ts':         [],  // zero canvas imports

  // Plugins are BlockStateRegistry children (imported through its barrel)
  'plugins/columnAutoDissolve.ts':         ['config/blockStateRegistry/blockStateRegistry'],
  'plugins/imageDrop.ts':                 ['attachments', 'config/blockStateRegistry/blockStateRegistry', 'imageStore', 'menus/imagePathResolver', 'menus/insertTarget'],  // pictures dropped on a page
  'plugins/textPlacePlugin.ts':           [],  // the page as a place to write for the person (src/ui/textPlace)
  'plugins/columnDropPlugin.ts':           ['config/blockStateRegistry/blockStateRegistry'],
  'plugins/columnResizePlugin.ts':         [],  // zero canvas imports
  'plugins/structuralRepair.ts':           [],  // M85 — zero canvas imports (PM only)
  'plugins/aiEditMarks.ts':                [],  // PM only
  'writing/writingHelp.ts':                ['canvasTypes', 'writing/'],  // the endings of words and sentences, one extension
  'writing/completionPlugin.ts':           ['writing/'],
  'writing/sentence.ts':                  ['menus/inlineAIChat'],  // the model's way in, a type
  'writing/blockText.ts':                  [],  // PM only
  'writing/wordIndex.ts':                  [],  // plain data
  'writing/wordSource.ts':                 ['canvasTypes', 'contentSchema', 'writing/'],  // the pages' words, read as they are saved
  'plugins/uniqueIdRepair.ts':             [],  // PM only
  'plugins/linkedPageCardGuard.ts':        ['config/blockStateRegistry/blockStateRegistry'],

  // ── HandleRegistry children ─────────────────────────────────────────────
  'handles/blockHandles.ts':               ['handles/handleRegistry', 'handles/handleGeometry'],
  'handles/blockSelection.ts':             ['handles/handleRegistry'],
  'handles/blockMarquee.ts':               ['handles/handleRegistry'],
  'handles/handleGeometry.ts':             ['handles/handleRegistry'],
  'handles/blockClipboard.ts':             ['handles/handleRegistry'],
  'handles/tableControls.ts':              ['handles/handleRegistry'],

  // ── Infrastructure extensions (gate-exempt leaves) ──────────────────────
  // These have zero canvas-internal relative imports (only @tiptap).
  // If they ever add canvas imports they MUST go through a gate.
  'extensions/blockBackground.ts':         [],
  // M77 Phase 11.6 — Mod-/ shortcut lazy-loads the canvasShortcutsOverlay
  // module to keep the extension light at import time.
  // The table stand-down predicate (selectionIsInTable) comes from tableOps
  // through the block-state gate — see tableKeyboardPolicy.ts for the rule.
  'extensions/blockKeyboardShortcuts.ts':  ['canvasShortcutsOverlay', 'config/blockStateRegistry/blockStateRegistry'],
  // Notion-parity Backspace policy (list-row outdent + atom select) resolves
  // its unit through the registry facade, same pattern as databaseInlineNode.
  'extensions/listKeyboardPolicy.ts':      ['config/blockRegistry'],
  // Table-scoped meaning for the keys the block layer would otherwise aim at
  // the whole table; structural edits come from tableOps via the gate.
  'extensions/tableKeyboardPolicy.ts':     ['config/blockStateRegistry/blockStateRegistry'],
  'extensions/detailsEnterHandler.ts':     [],
  'extensions/mathBlockNode.ts':           ['math/formulaEditor', 'math/inlineMathNode', 'math/mathRender', 'math/valueLine', 'math/valueTables', 'extensions/liveBlock'],
  'extensions/tableOfContentsNode.ts':     [],
  'extensions/toggleHeadingNode.ts':       [],
  'extensions/databaseInlineNode.ts':      ['config/blockRegistry'],
  'extensions/databaseFullPageNode.ts':    ['config/blockRegistry'],
  // dataview delegates its filter SQL to the shared blockApi builder
  // (properties live in databases; one query engine, not two).
  'extensions/dataviewNode.ts':            ['ai/blockApi', 'config/blockRegistry', 'extensions/liveBlock'],
  'extensions/liveBlock.ts':               [],
  'extensions/pageTreeBlocks.ts':          ['config/blockRegistry', 'extensions/liveBlock'],
  'extensions/embedNode.ts':               ['extensions/liveBlock'],
  'extensions/mermaidNode.ts':             ['extensions/liveBlock'],
  'extensions/mermaidHost.ts':             [],   // the separate Mermaid bundle's entry
  'extensions/buttonNode.ts':              ['extensions/liveBlock', 'markdownImport'],
  'extensions/markdownPaste.ts':           ['markdownImport'],   // plain-text Markdown pastes as blocks
  'extensions/linkedDatabaseNode.ts':      ['extensions/liveBlock'],
  'extensions/syncedBlockNode.ts':         ['extensions/liveBlock'],   // what live blocks get from the app (no canvas imports)
  'extensions/toolBlockNode.ts':           ['extensions/liveBlock'],   // blocks other tools bring (api.canvas.registerBlock)
  'extensions/toolInlineNode.ts':          [],                         // pieces other tools put inside a line (api.canvas.registerInline)

  // structuralInvariantPlugin imports from invariants/ — same pattern.
  'plugins/structuralInvariantPlugin.ts':  ['invariants/'],

  // ── Standalone utilities ────────────────────────────────────────────────
  'invariants/canvasStructuralInvariants.ts': [],  // zero relative imports

  // ── PDF export (M93) ────────────────────────────────────────────────────
  'pageEditSignals.ts':                    ['canvasTypes', 'pageEditChange'],      // page edits wake the heartbeat and reach the journal
  'pageRecents.ts':                        ['canvasTypes'],      // renames and Trash keep the recent list true
  'imageStore.ts':                         [],                    // pictures as workspace files, not base64 in the page
  'imageMigration.ts':                     ['imageStore', 'canvasTypes'],  // old pages' pictures moved out to files
  'export/printHtml.ts':                   [],                    // pure builders — zero canvas imports
  'export/pdfExportDialog.ts':             ['export/printHtml', 'config/fontRegistry'],  // dialog over the pure builders (ui/dropdown + pdfjs are external); resolves page fonts for embedding
  'export/pageBundle.ts':                  ['contentSchema', 'markdownExport', 'canvasTypes'],  // a page tree as a .zip of Markdown files
  'database/databaseCsv.ts':               ['database/databaseTypes', 'database/databaseViewModel', 'database/cellValues', 'properties/propertyTypes'],  // a view as CSV and CSV back into rows (pure)
  'database/viewConfig.ts':                ['database/databaseTypes', 'database/calculations'],  // a view's config, typed (pure)
  'database/calculations.ts':              ['properties/propertyTypes', 'database/cellValues'],  // the calculations row (pure)
  'database/cellRender.ts':                ['database/databaseTypes', 'database/cellValues'],  // a cell's value, read-only, for every type
  'database/databaseHeader.ts':            ['config/iconRegistry', 'menus/coverMenu', 'menus/canvasMenuRegistry'],  // cover, icon, title, description, the database menu
  'database/databaseMeta.ts':              ['database/databaseDataService'],  // description, lock and settings of a database
  'header/wordCount.ts':                   ['pageCounts'],  // the page's length in its ribbon
  'header/favoriteCorner.ts':              [],  // the favorite button and the fold over the page's corner (no canvas imports)
  'header/titleEnter.ts':                  [],  // Enter in the title: the caret goes to the page's first line (no canvas imports)
  'database/rowSections.ts':               ['database/databaseDataService', 'database/databaseMeta', 'database/databaseCommands'],  // the sections a database shows on every row's page
  'database/rowCompute.ts':                ['database/databaseTypes', 'properties/propertyTypes'],  // computed values of a row (pure)
  'database/uniqueIds.ts':                 ['database/databaseDataService', 'database/databaseTypes'],  // the ID property's numbers
  'database/bulkRows.ts':                  ['database/databaseDataService', 'database/databaseTypes', 'database/cellValues', 'database/keptColumns', 'canvasTypes'],  // many rows of one database written at once
  'properties/propertyTypeMeta.ts':        ['properties/propertyTypes'],  // the one list of property types
  'properties/propertyEditorsMore.ts':     ['properties/propertyTypes', 'properties/propertyEditors', 'database/cellRender', 'imageStore'],  // editors for the round-2 types (kit-built)
  'database/viewShared.ts':                ['database/databaseTypes', 'database/viewConfig', 'database/cellRender', 'database/boardCardKeys'],  // what every view shares: deps, the card
  'database/boardView.ts':                 ['database/databaseTypes', 'database/databaseViewModel', 'database/viewConfig', 'database/cellRender', 'database/viewShared', 'database/keptColumns'],  // the board
  'database/listView.ts':                  ['database/viewConfig', 'database/cellRender', 'database/viewShared'],  // the list
  'database/galleryView.ts':               ['database/viewConfig', 'database/viewShared'],  // the gallery
  'database/calendarView.ts':              ['database/databaseTypes', 'database/viewConfig', 'database/calendarDates', 'database/viewShared', 'database/cellRender', 'properties/propertyTypes', 'database/keptColumns'],  // the calendar
  'database/timelineView.ts':              ['database/databaseTypes', 'database/viewConfig', 'database/calendarDates', 'database/calendarView', 'database/viewShared', 'properties/propertyTypes', 'database/keptColumns'],  // the timeline
  'database/chartView.ts':                 ['database/viewConfig', 'database/chartData', 'database/viewShared'],  // the chart
  'database/chartData.ts':                 ['database/databaseTypes', 'database/viewConfig', 'database/databaseViewModel', 'database/cellValues', 'database/calendarDates'],  // what a chart draws (pure)
  'database/calendarDates.ts':             [],  // days for the calendar and timeline (pure)
  'database/pagePreview.ts':               ['contentSchema'],  // a page's first picture (pure)
  'database/relations.ts':                 ['database/databaseDataService', 'database/databaseTypes'],  // relation properties and their mirrors
  'database/rollups.ts':                   ['database/databaseTypes', 'properties/propertyTypes', 'database/calculations', 'database/cellValues', 'database/relations'],  // a rollup's value (pure)
  'database/relationDialogs.ts':           ['database/databaseDataService', 'database/databaseTypes', 'database/relations', 'database/rollups'],  // the relation and rollup dialogs (kit-built)
  'database/viewSettings.ts':              ['database/databaseDataService', 'database/databaseTypes', 'database/viewConfig', 'database/calculations', 'database/databaseCsvActions', 'database/calendarView', 'database/chartData', 'properties/propertyTypes', 'database/viewTypes'],  // the view settings and calculations menus
  'database/viewTypes.ts':                 ['database/databaseTypes', 'database/viewShared', 'database/tableView', 'database/boardView', 'database/listView', 'database/galleryView', 'database/calendarView', 'database/timelineView', 'database/chartView'],  // every kind of view: the built-in ones and what tools contribute
  'database/formula.ts':                   [],  // the formula language (pure)
  'database/formulaDialog.ts':             ['database/databaseDataService', 'database/databaseTypes', 'database/formula', 'database/cellRender'],  // the formula dialog (kit-built)
  'database/propertyRetype.ts':            ['database/databaseDataService', 'database/databaseTypes', 'database/cellValues', 'database/cellRender', 'properties/propertyTypes', 'properties/propertyTypeMeta', 'database/keptColumns'],  // Change Type: a column's values carried to another type
  'database/templates.ts':                 ['database/databaseDataService', 'database/databaseMeta'],  // new-row templates
  'database/keptColumns.ts':               ['properties/propertyTypes'],  // a column a tool keeps: who may edit it, what its cell says (pure)
  'database/databaseDoor.ts':              ['database/databaseDataService', 'database/databaseTypes', 'database/cellRender', 'database/keptColumns', 'database/rowCompute', 'database/formula', 'database/relations', 'database/rollups', 'database/templates', 'properties/propertyTypes', 'properties/propertyTypeMeta', 'contentSchema', 'imageStore', 'markdownImport'],  // the canvas's side of api.canvas.databases (a template's content and cover included)
  'database/workspaceDatabases.ts':        ['database/databaseDataService', 'properties/propertyTypes'],  // the databases the app keeps by role, and the one-home repair (split from the data service)
  'database/databaseCommands.ts':          [],  // the database editor's commands (no DOM, no imports)
  'database/tableView.ts':                 ['properties/propertyEditors', 'properties/propertyTypes', 'database/databaseTypes', 'database/viewConfig', 'database/calculations', 'database/cellRender', 'database/cellValues', 'database/keptColumns'],  // the table view
  'database/databaseCsvActions.ts':        ['database/databaseDataService', 'database/databaseTypes', 'database/databaseCsv', 'export/pageBundle', 'properties/propertyTypes'],  // Export as CSV… / Import CSV… (dialogs, commands)

  // ── Fonts ───────────────────────────────────────────────────────────────
  // Open-ended font registry — pure data/util, only imports the settings
  // service (outside canvas). Consumed by chrome, export, AI tools, data layer.
  'config/fontRegistry.ts':                [],

  // ── DatabaseRegistry children ────────────────────────────────────────────
  'database/databaseEditorProvider.ts':          ['database/databaseRegistry'],
  'database/databaseViewHost.ts':                  ['database/databaseRegistry'],
  'database/views/tableView.ts':                 ['database/databaseRegistry'],
  'database/views/viewTabBar.ts':                ['database/databaseRegistry'],
  'database/properties/propertyRenderers.ts':    ['database/databaseRegistry'],
  'database/properties/propertyEditors.ts':      ['database/databaseRegistry'],
  'database/properties/propertyConfig.ts':       ['database/databaseRegistry'],
  'database/textEntryDialog.ts':                 ['database/databaseRegistry'],
  'database/filters/filterEngine.ts':              ['database/databaseRegistry'],
  'database/filters/filterUI.ts':                  ['database/databaseRegistry'],
  'database/views/boardView.ts':                   ['database/databaseRegistry'],
  'database/views/listView.ts':                    ['database/databaseRegistry'],
  'database/views/galleryView.ts':                 ['database/databaseRegistry'],
  'database/views/calendarView.ts':                ['database/databaseRegistry'],
  'database/views/timelineView.ts':                ['database/databaseRegistry'],
  'database/views/databaseToolbar.ts':             ['database/databaseRegistry'],
  'database/relations/relationResolver.ts':          ['database/databaseRegistry'],
  'database/relations/rollupEngine.ts':              ['database/databaseRegistry'],
  'database/properties/formulaEngine.ts':             ['database/databaseRegistry'],
  'database/polish/databaseTemplateService.ts':       ['database/databaseRegistry'],
};

// ── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Extract all relative import paths from a TypeScript source string.
 * Matches both static and dynamic imports:
 *   - Static:  `from './foo.js'`, `from '../bar/baz.js'`
 *   - Dynamic: `import('./foo.js')`, `import('../bar/baz.js')`
 * Excludes JSDoc `@see {@link import(...)}` references (not executable).
 * Returns the raw path strings (e.g. `'./canvasMenuRegistry.js'`).
 */
function extractRelativeImports(source: string): string[] {
  const matches: string[] = [];

  // Static: from '...' and from "..." where path starts with .
  const staticRegex = /from\s+['"](\.\.?\/.+?)['"]/g;
  let m: RegExpExecArray | null;
  while ((m = staticRegex.exec(source)) !== null) {
    matches.push(m[1]);
  }

  // Dynamic: import('...') and import("...") where path starts with .
  // Negative lookbehind excludes @link references inside JSDoc comments.
  const dynamicRegex = /(?<!@link\s)(?<!\{@link\s)import\(\s*['"](\.\.?\/.+?)['"]\s*\)/g;
  while ((m = dynamicRegex.exec(source)) !== null) {
    matches.push(m[1]);
  }

  return matches;
}

/**
 * Check whether a relative import path resolves to something inside
 * the canvas directory.  Returns the canvas-relative posix path if so,
 * or null if it resolves outside canvas (platform, ui, etc.).
 */
function resolveToCanvasRelative(
  childFile: string,
  importPath: string,
): string | null {
  const childDir = resolve(CANVAS_DIR, childFile, '..');
  // Strip .js extension and resolve
  const stripped = importPath.replace(/\.js$/, '');
  const absTarget = resolve(childDir, stripped);
  const rel = relative(CANVAS_DIR, absTarget);

  // If the resolved path goes outside CANVAS_DIR, it's not a canvas import
  if (rel.startsWith('..')) return null;

  // Normalise to posix separators
  return rel.split('\\').join('/');
}

/**
 * Recursively collect all .ts files under a directory.
 * Returns canvas-relative posix paths.
 */
function collectTsFiles(dir: string, base: string = ''): string[] {
  const entries = readdirSync(dir);
  const files: string[] = [];
  for (const entry of entries) {
    const full = resolve(dir, entry);
    const rel = base ? `${base}/${entry}` : entry;
    if (statSync(full).isDirectory()) {
      // Skip migrations (SQL files only)
      if (entry === 'migrations') continue;
      files.push(...collectTsFiles(full, rel));
    } else if (entry.endsWith('.ts') && !entry.endsWith('.d.ts')) {
      files.push(rel);
    }
  }
  return files;
}

// ── Tests ───────────────────────────────────────────────────────────────────

describe('Canvas Gate Architecture Compliance', () => {

  // ── Per-child import validation ─────────────────────────────────────────

  for (const [childPath, allowedGates] of Object.entries(GATE_RULES)) {
    it(`${childPath} imports only from its gate`, () => {
      const fullPath = resolve(CANVAS_DIR, childPath);
      if (!existsSync(fullPath)) {
        // File was removed — skip (the coverage test below catches orphan rules)
        return;
      }

      const source = readFileSync(fullPath, 'utf-8');
      const imports = extractRelativeImports(source);

      for (const imp of imports) {
        const canvasRel = resolveToCanvasRelative(childPath, imp);

        // Import resolves outside canvas — always allowed
        if (canvasRel === null) continue;

        // Import to shared canvas utilities — allowed (no gate interaction)
        if (
          canvasRel === 'canvasTypes' ||
          canvasRel === 'canvasEditorProvider' ||
          canvasRel === 'markdownExport' ||
          canvasRel === 'markdownImport' ||
          canvasRel === 'contentSchema'
        ) {
          continue;
        }

        // Check if any allowed gate fragment matches the resolved path
        const isAllowed = allowedGates.some(gate => canvasRel.startsWith(gate));

        expect(isAllowed).toBe(true);
        if (!isAllowed) {
          // Extra message for debugging (vitest shows the expect failure,
          // but this provides the specific violating import)
          console.error(
            `[GATE VIOLATION] ${childPath} imports '${imp}' → resolves to '${canvasRel}'\n` +
            `  Allowed gates: ${allowedGates.length ? allowedGates.join(', ') : '(none — should have zero canvas imports)'}`,
          );
        }
      }
    });
  }

  // ── Coverage: every .ts file is accounted for ───────────────────────────

  it('every canvas .ts file is in GATE_RULES, GATE_FILES, or EXEMPT_FILES', () => {
    const allFiles = collectTsFiles(CANVAS_DIR);
    const missingFiles: string[] = [];

    for (const file of allFiles) {
      if (GATE_FILES.has(file)) continue;
      if (EXEMPT_FILES.has(file)) continue;
      if (GATE_RULES[file] !== undefined) continue;
      missingFiles.push(file);
    }

    expect(missingFiles).toEqual([]);
    if (missingFiles.length > 0) {
      console.error(
        `[GATE COVERAGE] The following files are not tracked in the gate compliance test.\n` +
        `Add them to GATE_RULES, GATE_FILES, or EXEMPT_FILES:\n` +
        missingFiles.map(f => `  - ${f}`).join('\n'),
      );
    }
  });

  // ── Gate files themselves should not be children ────────────────────────

  it('no gate file appears in GATE_RULES as a child', () => {
    for (const gate of GATE_FILES) {
      expect(GATE_RULES[gate]).toBeUndefined();
    }
  });

  // ── Gate-to-gate import validation ──────────────────────────────────────
  // Enforces the "go to source" principle: each gate can only import from
  // gates listed in GATE_IMPORT_RULES.  This prevents phantom dependencies
  // through intermediate pass-throughs.

  for (const [gatePath, allowedSources] of Object.entries(GATE_IMPORT_RULES)) {
    it(`${gatePath} only imports from allowed source gates`, () => {
      const fullPath = resolve(CANVAS_DIR, gatePath);
      if (!existsSync(fullPath)) return;

      const source = readFileSync(fullPath, 'utf-8');
      const imports = extractRelativeImports(source);

      for (const imp of imports) {
        const canvasRel = resolveToCanvasRelative(gatePath, imp);

        // Import resolves outside canvas — always allowed
        if (canvasRel === null) continue;

        // Shared utilities — allowed
        if (
          canvasRel === 'canvasTypes' ||
          canvasRel === 'canvasEditorProvider' ||
          canvasRel === 'markdownExport' ||
          canvasRel === 'markdownImport' ||
          canvasRel === 'contentSchema'
        ) {
          continue;
        }

        // Import to own child files — always allowed (parent-gate pattern)
        // A gate importing from its own children is how the gate aggregates.
        // We check this by verifying the import is NOT to another gate's domain.
        const isToAnotherGate = [...GATE_FILES].some(g => {
          if (g === gatePath) return false;  // skip self
          const gatePrefix = g.replace(/\.ts$/, '');
          // Check if the import resolves to a gate file itself or its children area
          return canvasRel.startsWith(gatePrefix);
        });

        if (!isToAnotherGate) continue;  // import to own child — allowed

        // It resolves to another gate's domain — check allowedSources
        const isAllowed = allowedSources.some(src => canvasRel.startsWith(src));

        expect(isAllowed).toBe(true);
        if (!isAllowed) {
          console.error(
            `[GATE-TO-GATE VIOLATION] ${gatePath} imports '${imp}' → resolves to '${canvasRel}'\n` +
            `  Allowed sources: ${allowedSources.length ? allowedSources.join(', ') : '(none — should be a leaf gate)'}`,
          );
        }
      }
    });
  }

  // ── Cycle safety: BlockRegistry ↔ BlockStateRegistry ────────────────────
  // The only permitted cycle.  It's safe because both directions use
  // `export { X } from '...'` syntax — live ES module bindings with no
  // top-level evaluation.  This test ensures no one adds a non-re-export
  // import that would make the cycle dangerous at evaluation time.
  //
  // If this test fails, someone added a regular `import` or top-level
  // value read across the cycle.  Fix it by keeping all cross-gate
  // references as `export { } from` re-exports.

  it('BlockStateRegistry ↔ BlockRegistry cycle uses only safe re-export syntax', () => {
    // Check BSR → BR direction: only `export { } from '../blockRegistry.js'`
    const bsrPath = resolve(CANVAS_DIR, 'config/blockStateRegistry/blockStateRegistry.ts');
    const bsrSource = readFileSync(bsrPath, 'utf-8');

    // Find all lines that reference blockRegistry
    const bsrLines = bsrSource.split('\n');
    for (let i = 0; i < bsrLines.length; i++) {
      const line = bsrLines[i];
      if (!line.includes('blockRegistry')) continue;
      // Allow: export { X } from '../blockRegistry.js'
      // Allow: comments (lines starting with // or * or containing @see/@link)
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/**')) continue;
      if (trimmed.startsWith('export')) {
        // Must be a re-export: `export { ... } from '...'` or `export type { ... } from '...'`
        expect(trimmed).toMatch(/^export\s+(type\s+)?\{.*\}\s+from\s+['"]/);
      } else {
        // Any other reference to blockRegistry (e.g. `import { X } from '../blockRegistry.js'`)
        // is NOT safe — it would force evaluation-time reading across the cycle.
        expect(trimmed).not.toMatch(/import.*from.*blockRegistry/);
      }
    }

    // Check BR → BSR direction: only `export { } from './blockStateRegistry/...'`
    const brPath = resolve(CANVAS_DIR, 'config/blockRegistry.ts');
    const brSource = readFileSync(brPath, 'utf-8');
    const brLines = brSource.split('\n');
    for (let i = 0; i < brLines.length; i++) {
      const line = brLines[i];
      if (!line.includes('blockStateRegistry')) continue;
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/**')) continue;
      if (trimmed.startsWith('export')) {
        expect(trimmed).toMatch(/^export\s+(type\s+)?\{.*\}\s+from\s+['"]/);
      } else {
        expect(trimmed).not.toMatch(/import.*from.*blockStateRegistry/);
      }
    }
  });
});
