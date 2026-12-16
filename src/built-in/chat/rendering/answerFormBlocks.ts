// answerFormBlocks.ts — what chat contributes for its answer forms.
//
// The forms themselves are ui/answerForms(Core).ts. Chat registers the
// core ones, the command a worked solution's Next Step and Start Over
// run, and a page block for each form Save To Page can keep (Chart,
// Timeline, Live Numbers, Worked Solution, Mini-App), and where a mini-app
// can go besides (miniApps.ts). The blocks go through the
// same contribution point any tool's blocks do (api.canvas.registerBlock):
// the canvas knows nothing about chat. In a page the form keeps working
// (type a number, step through), and Edit Source opens its text.

import katex from 'katex';
import type { IDisposable } from '../../../platform/lifecycle.js';
import type { CanvasBlockAction, CanvasBlockRegistration } from '../../../api/bridges/canvasBlocksBridge.js';
import { escapeHtml } from '../../../ui/format.js';
import { htmlFragment, hydrateAnswerForms, renderAnswerForm, renderInlineBasic, type AnswerFormContext } from '../../../ui/answerForms.js';
import { CORE_FORM_BLOCKS, WORKED_STEP_COMMAND, registerCoreAnswerForms, stepWorkedForm } from '../../../ui/answerFormsCore.js';

import { registerMiniApps, type MiniAppApi } from './miniApps.js';
import { CHOOSE_DATABASE, USE_DATABASE_COMMAND, createMiniAppData, openChooseDatabase, readBinding, useChosenDatabase, type MiniAppDatabases } from './miniAppData.js';
import { OPEN_MINI_APP_COMMAND, PIN_MINI_APP_COMMAND, miniAppReadable, parseMiniApp } from '../../../ui/answerFormApp.js';
import { CHOOSE_FOLDER, createMiniAppMedia, openChooseFolder, readFolder } from './miniAppMedia.js';
import { ALLOW_PYTHON, ALLOW_PYTHON_COMMAND_ID, allowShownPython, createMiniAppPython, needsAllow, openAllowPython, type MiniAppPythonRunner } from './miniAppPython.js';
import { IPythonEnvService } from '../../../services/pythonEnvService.js';
import { registerMiniAppEditTools, type MiniAppBlocks } from './miniAppEditTools.js';
import { ILanguageModelToolsService, type ILanguageModelToolsService as ToolsService } from '../../../services/chatTypes.js';
import { SHARED_HINT, createLibraryLink, readLibraryRef } from './miniAppLibrary.js';
import { VIEW_SOURCE_COMMAND, miniAppRowSection, miniAppView, toggleViewSource } from './miniAppView.js';
import type { CanvasDatabaseViewRegistration } from '../../../api/bridges/canvasDatabaseViewsBridge.js';
import type { CanvasRowSectionRegistration } from '../../../api/bridges/canvasRowSectionsBridge.js';
import { registerExtensionReview, type ExtensionReviewApi } from './extensionReview.js';
import { registerAppConnections } from './appConnections.js';
import { registerContributedSkill } from '../../../services/chatContributions.js';
import BUILD_MINI_APP_SKILL from '../skills/build-mini-app.md?raw';
import BUILD_EXTENSION_SKILL from '../skills/build-extension.md?raw';

export interface AnswerFormApi extends MiniAppApi {
  readonly tools?: ExtensionReviewApi['tools'];
  readonly services: ExtensionReviewApi['services'];
  /** His files, for the folder a mini-app may use (miniAppMedia.ts). */
  readonly workspace?: {
    readonly workspaceFolders?: readonly { uri: string }[];
    listFiles(max?: number): Promise<{ uri: string; relativePath: string }[]>;
    readonly fs?: { readdir(uri: string): Promise<{ name: string; type: number }[]>; readFile(uri: string): Promise<{ content: string; encoding: string }>; writeFile(uri: string, content: string): Promise<void> };
  };
  readonly window?: { showQuickPick(items: readonly { label: string; description?: string; picked?: boolean }[], options?: { placeholder?: string }): Promise<unknown> };
  readonly canvas?: { registerBlock(registration: CanvasBlockRegistration): IDisposable; registerDatabaseView?(registration: CanvasDatabaseViewRegistration): IDisposable; registerRowSection?(registration: CanvasRowSectionRegistration): IDisposable; readonly databases?: MiniAppDatabases; readonly blocks?: MiniAppBlocks };
}

const renderMath = (tex: string): string => katex.renderToString(tex, { throwOnError: false });
const PAGE_CONTEXT: AnswerFormContext = { renderInline: (md) => renderInlineBasic(md, renderMath), renderMath };

type CoreBlock = keyof typeof CORE_FORM_BLOCKS;

/** On a page an app is as tall as its content up to this (px); past it the content scrolls inside. */
const MINI_APP_PAGE_MAX_HEIGHT = 10000;

const BLOCKS: Readonly<Record<CoreBlock, { label: string; description: string; icon: string; sample: string }>> = {
  chart: {
    label: 'Chart',
    description: 'A headline chart: bars from label and value lines',
    icon: 'chart-bar',
    sample: 'title: A sentence that states the point\ncaption: What is measured\nFirst: 40 *\nSecond: 25\nThird: 15',
  },
  timeline: {
    label: 'Timeline',
    description: 'Dates in order, with today and the key date marked',
    icon: 'milestone',
    sample: 'Mar 3: Started (done)\nApr 2: Today (today)\nApr 15: Deadline (key)',
  },
  live: {
    label: 'Live Numbers',
    description: 'A calculation whose numbers you can change',
    icon: 'calculator',
    sample: 'price = $40 "Price"\nqty = 3 "Quantity"\ntotal = price * qty "Total"\n---\n{qty} at {price} each comes to {total}.',
  },
  worked: {
    label: 'Worked Solution',
    description: 'A solution shown one step at a time',
    icon: 'list-ordered',
    sample: 'Find the change: 72 − 60 = 12.\nDivide by where it started: 12 ÷ 60 = 0.2.\nWrite it as a percent: a 20% increase.',
  },
  app: {
    label: 'Mini-App',
    description: 'A small app that runs locked down: no files, no internet',
    icon: 'app-window',
    sample: 'title: Counter\n<button id="b" type="button">Add One</button> <output id="o">0</output>\n<script>let n = 0; b.onclick = () => { o.textContent = ++n; };</script>',
  },
};

function formBlock(name: CoreBlock, dbs?: MiniAppDatabases, host?: Pick<AnswerFormApi, 'workspace' | 'window' | 'services' | 'commands'>): CanvasBlockRegistration {
  const meta = BLOCKS[name];
  return {
    typeId: CORE_FORM_BLOCKS[name],
    label: meta.label,
    description: meta.description,
    icon: meta.icon,
    defaultConfig: { src: meta.sample, info: '' },
    // An app is sized on each page: as tall as its content, or a height he set; the page's width or the text column's.
    // It can also be a page of its own (the New menu's Mini-App Page).
    // What it keeps (config.state) is its own: the AI's read leaves it out and its rewrites keep it.
    ...(name === 'app' ? { sizable: true, page: true, privateConfig: ['state'] } : {}),
    // A reader (search, the AI, export) is given an app's title and shown words, and the other forms' text.
    readable: (config) => (name === 'app' ? miniAppReadable(String(config.src ?? '')) : `\`\`\`${name}\n${String(config.src ?? '')}\n\`\`\``),
    render(body, ctx) {
      let editing = false;
      // A live number typed in the page is stored as the new source; that
      // store must not redraw the form under the caret.
      let keptByTyping: string | null = null;
      // What a mini-app keeps is stored beside its source (config.state): that
      // store must not start the app again, so a redraw is for a changed source only.
      let drawn: string | null = null;
      // The value the running app last read or saved, as JSON: one that differs
      // came from elsewhere (a version restored, the page's other pane), and the
      // app is started again so it shows what is stored.
      let served: string | null = null;
      const stateText = (config: Record<string, unknown>): string => JSON.stringify(config.state ?? null);
      const appState = name === 'app' ? {
        get: () => { served = stateText(ctx.config); return ctx.config.state ?? null; },
        set: (value: unknown) => {
          if (!ctx.editable) throw new Error('This page cannot be changed, so nothing can be kept.');
          const text = JSON.stringify(value ?? null);
          const same = text === stateText(ctx.config);
          served = text;
          // Not a step of his undo, and nothing written when nothing changed.
          if (!same) ctx.setConfig({ state: value }, { undoable: false });
        },
      } : undefined;
      // A mini-app is given one database, the one chosen for this block
      // (miniAppData.ts); another choice starts the app again on it.
      const data = name === 'app' ? dbs : undefined;
      // A mini-app saved to the library runs the library's text, on every page that uses it (miniAppLibrary.ts).
      let started = false;
      const library = data ? createLibraryLink(data, ctx, (what) => { if (!started) return; if (what === 'source') draw(); else bar(); }) : undefined;
      const srcOf = (config: Readonly<Record<string, unknown>>): string => library?.source ?? String(config.src ?? '');
      const sourceKey = (config: Record<string, unknown>): string => `${String(config.info ?? '')}\n${srcOf(config)}${data ? `\n${JSON.stringify(readBinding(config))}` : ''}\n${readFolder(config) ?? ''}\n${String(config.python ?? '')}`;
      let titled = 0;
      const nameDatabase = (): void => {
        if (!data) return;
        const mine = ++titled;
        const binding = readBinding(ctx.config);
        if (!binding) { ctx.setTitle(meta.label); return; }
        void data.get(binding.database).catch(() => null).then((db) => {
          if (mine === titled) ctx.setTitle(`${meta.label} · ${db && !db.trashed ? (db.title || 'Untitled') : 'database gone'}`);
        });
      };
      const chooseDatabase = (): void => {
        if (!data) return;
        const app = parseMiniApp(String(ctx.config.src ?? ''));
        void openChooseDatabase(data, { title: app?.title ?? meta.label, data: app?.data ?? null }, readBinding(ctx.config), (binding) => ctx.setConfig({ database: binding.database, columns: binding.columns }))
          .catch((err) => console.warn('[miniApp] Choose Database failed:', err));
      };
      // A mini-app may also be given one folder of his files (miniAppMedia.ts).
      const files = name === 'app' ? host?.workspace?.fs : undefined;
      const chooseFolder = (): void => {
        const ws = host?.workspace, win = host?.window;
        if (!ws || !win) return;
        void openChooseFolder({ listFiles: (max) => ws.listFiles(max), showQuickPick: (items, o) => win.showQuickPick(items, o) }, readFolder(ctx.config), (folder) => ctx.setConfig({ folder }))
          .catch((err) => console.warn('[miniApp] Choose Folder failed:', err));
      };
      // And its own Python, run on his machine once he allowed exactly that code (miniAppPython.ts).
      const runner = name === 'app' && host?.services.has(IPythonEnvService) ? host.services.get<MiniAppPythonRunner>(IPythonEnvService) : undefined;
      const allowPython = (): void => {
        const src = srcOf(ctx.config);
        openAllowPython(parseMiniApp(src)?.title ?? meta.label, src, (key) => ctx.setConfig({ python: key }));
      };
      /** On a page the app has no footer of its own: where else it can go is in the block's list. */
      const elsewhere = (): CanvasBlockAction[] => {
        if (name !== 'app' || editing || !host) return [];
        const go = (id: string) => (): void => { const src = srcOf(ctx.config); void host.commands.executeCommand(id, parseMiniApp(src)?.title ?? meta.label, src); };
        return [{ label: 'Open In Tab', run: go(OPEN_MINI_APP_COMMAND) }, { label: 'Pin To Dashboard', run: go(PIN_MINI_APP_COMMAND) }];
      };
      /** The bar's buttons, and whether the app is marked shared, as the block is now. */
      let barEditable = ctx.editable;
      const bar = (): void => {
        barEditable = ctx.editable;
        const host = body.querySelector<HTMLElement>(':scope > .px-af-host[data-af-form="app"]');
        if (host) { if (library?.shared) host.dataset.shared = 'true'; else delete host.dataset.shared; }
        ctx.setActions(ctx.editable ? [
          { label: editing ? 'Done' : 'Edit Source', run: toggleSource, prominent: editing },
          ...(data && !editing ? [{ label: CHOOSE_DATABASE, run: chooseDatabase }] : []),
          ...(files && !editing ? [{ label: CHOOSE_FOLDER, run: chooseFolder }] : []),
          ...(runner && !editing && needsAllow(srcOf(ctx.config), ctx.config) ? [{ label: ALLOW_PYTHON, run: allowPython }] : []),
          ...(library && !editing ? library.actions() : []),
          ...elsewhere(),
        ] : elsewhere());
      };
      const draw = (): void => {
        const src = srcOf(ctx.config);
        drawn = editing ? null : sourceKey(ctx.config);
        served = null;
        if (editing) {
          body.replaceChildren(htmlFragment(
            `<textarea class="px-af-block__source" spellcheck="false" aria-label="${escapeHtml(meta.label)} source">${escapeHtml(src)}</textarea>`
            + `<p class="px-af-block__hint">${library?.shared ? SHARED_HINT : 'The same text the chat writes. Done draws it again.'}</p>`,
          ));
          body.querySelector<HTMLTextAreaElement>('textarea')?.focus();
        } else {
          const html = renderAnswerForm(`${name} ${String(ctx.config.info ?? '')}`, src, PAGE_CONTEXT);
          if (html === null) ctx.showNote(`This ${meta.label.toLowerCase()} could not be read. Edit Source shows its text.`);
          else {
            body.replaceChildren(htmlFragment(html));
            hydrateAnswerForms(body, {
              onSourceChange: ctx.editable ? (next) => { keptByTyping = next; ctx.setConfig({ src: next }); } : undefined,
              appState,
              appMaxHeight: name === 'app' ? MINI_APP_PAGE_MAX_HEIGHT : undefined,
              appPython: runner && files ? createMiniAppPython(runner, { root: () => host?.workspace?.workspaceFolders?.[0]?.uri ?? null, writeFile: (u, c) => files.writeFile(u, c) }, () => srcOf(ctx.config), () => ctx.config.python) : undefined,
              appMedia: files ? createMiniAppMedia(files, () => readFolder(ctx.config)) : undefined,
              appData: data ? createMiniAppData(data, () => readBinding(ctx.config), parseMiniApp(src)?.data ?? null) : undefined,
            });
          }
        }
        bar();
        nameDatabase();
      };
      const toggleSource = (): void => {
        if (editing) {
          editing = false;
          const text = body.querySelector<HTMLTextAreaElement>('textarea')?.value;
          // A changed source is stored; the canvas then calls update(), which draws.
          if (text !== undefined && text !== srcOf(ctx.config)) {
            // Shared: the library's row takes it, and every page that uses the app follows.
            if (library?.shared) void library.write(text).catch((err) => console.warn('[miniApp] the library could not be changed:', err));
            ctx.setConfig({ src: text });
            return;
          }
        } else editing = true;
        draw();
      };
      // A saved app is drawn once its text has been read; any other at once.
      if (library && readLibraryRef(ctx.config)) {
        library.follow(ctx.config);
        void library.ready.then(() => { if (!started) { started = true; draw(); } });
      } else { started = true; draw(); }
      return {
        dispose: () => library?.dispose(),
        update(config) {
          library?.follow(config);
          if (!started) return;
          // The page was locked or unlocked: its buttons as it is now (a source open for editing is put away).
          if (ctx.editable !== barEditable) {
            if (editing && !ctx.editable) { editing = false; draw(); } else bar();
            if (drawn !== null && drawn === sourceKey(config)) return;
          }
          if (keptByTyping !== null && config.src === keptByTyping) { keptByTyping = null; return; }
          if (appState && drawn !== null && drawn === sourceKey(config) && (served === null || served === stateText(config))) return;
          draw();
        },
      };
    },
  };
}

/** Register the core forms, the worked-solution command, the page blocks and the mini-app's tab and widget. */
export function registerAnswerFormContributions(api: AnswerFormApi, state: Parameters<typeof registerMiniApps>[1]): IDisposable[] {
  registerCoreAnswerForms();
  const out: IDisposable[] = [
    ...registerMiniApps(api, state),
    ...registerExtensionReview(api),
    ...registerAppConnections(api, state),
    // How to build them so they look and read like Parallx: read on demand, never in every prompt.
    registerContributedSkill('build-mini-app', { content: BUILD_MINI_APP_SKILL, ownerToolId: 'parallx.chat' }),
    registerContributedSkill('build-extension', { content: BUILD_EXTENSION_SKILL, ownerToolId: 'parallx.chat' }),
    api.commands.registerCommand(WORKED_STEP_COMMAND, (key: unknown, action: unknown) =>
      stepWorkedForm(String(key ?? ''), action === 'reset' || action === 'dismiss' ? action : 'next')),
  ];
  if (api.canvas) {
    out.push(api.commands.registerCommand(USE_DATABASE_COMMAND, () => useChosenDatabase()));
    out.push(api.commands.registerCommand(ALLOW_PYTHON_COMMAND_ID, () => allowShownPython()));
    for (const name of Object.keys(BLOCKS) as CoreBlock[]) out.push(api.canvas.registerBlock(formBlock(name, api.canvas.databases, api)));
    // The AI changes an app where it is, never by writing another (miniAppEditTools.ts).
    out.push(...registerMiniAppEditTools(api.services.has(ILanguageModelToolsService) ? api.services.get<ToolsService>(ILanguageModelToolsService) : undefined, api.canvas.blocks));
    // A mini-app as a view of a database: given that database, no choosing.
    if (api.canvas.registerDatabaseView && api.canvas.databases) {
      out.push(api.commands.registerCommand(VIEW_SOURCE_COMMAND, (key: unknown) => toggleViewSource(key)));
      out.push(api.canvas.registerDatabaseView(miniAppView(api.canvas.databases)));
      // And as a section of every row's page of a database: it knows the row it is on.
      if (api.canvas.registerRowSection) out.push(api.canvas.registerRowSection(miniAppRowSection(api.canvas.databases)));
    }
  }
  return out;
}
