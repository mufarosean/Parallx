// sandboxedHtml.ts — renders AI-authored HTML/CSS/JS inside a doubly-jailed
// iframe: the dashboard's Live widget, and chat's mini-apps (an app answer
// form, its page block, tab and dashboard widget).
//
// Why this exists: every other widget paints into the main renderer DOM, which
// shares a window with `window.parallxElectron` (filesystem, tool install, …).
// Letting a model's code run there would hand it the keys to the app. So when a
// widget's content is HTML rather than Markdown, we run it in an iframe that is
// jailed two independent ways:
//
//   1. The frame element carries `sandbox="allow-scripts"` *without*
//      `allow-same-origin`. The document loads at a unique opaque origin: its
//      scripts run (charts, canvas, animation all work) but it cannot reach the
//      parent DOM, `window.parallxElectron`, cookies, or app storage.
//
//   2. We wrap the model's HTML in our own document shell whose <meta> CSP is
//      `default-src 'none'` plus a tight allowlist. That kills network egress
//      entirely (no `connect-src`, images only `data:`/`blob:`), so jailed code
//      still can't phone home or exfiltrate via a beacon image.
//
// The frame's document is served from parallx-frame:// (electron/
// sandboxFrameBridge.cjs), never srcdoc, blob: or data:: Chromium gives those
// the policy of the page that made them, and the window's policy has no
// `'unsafe-inline'` in script-src, so the model's inline <script> would
// silently never run. A parallx-frame:// document carries only the policy
// above, inline scripts included (the window's `frame-src` allows the scheme;
// electron/index.html).

import { frameLibraryTags } from './frameLibraries.js';
/**
 * The `--px-*` design tokens we forward into the frame so model-authored
 * visuals match the active theme. Resolved from the
 * host document at paint time and re-declared on the frame's :root.
 */
export const FORWARDED_THEME_TOKENS: readonly string[] = [
  '--px-bg', '--px-bg-elevated', '--px-bg-inset', '--px-surface-hover', '--px-surface-active', '--px-surface-selected',
  '--px-text', '--px-text-secondary', '--px-text-muted', '--px-text-faint',
  '--px-accent', '--px-accent-hover', '--px-accent-soft', '--px-accent-strong', '--px-accent-faint',
  '--px-accent-text', '--px-text-on-accent',
  '--px-border', '--px-border-strong', '--px-divider',
  '--px-danger', '--px-success', '--px-warning', '--px-info',
  '--px-radius-sm', '--px-radius-md', '--px-radius-lg', '--px-radius-xl',
  '--px-space-1', '--px-space-2', '--px-space-3', '--px-space-4', '--px-space-5', '--px-space-6', '--px-space-8',
  '--px-text-xs', '--px-text-sm', '--px-text-base', '--px-text-md', '--px-text-lg', '--px-text-xl',
  '--px-control-h', '--px-control-h-sm', '--px-focus-width',
  // Six hues for anything that needs many colours (series, pieces, planets): `r, g, b`, used as rgb(var(--px-viz-1)).
  '--px-viz-1', '--px-viz-2', '--px-viz-3', '--px-viz-4', '--px-viz-5', '--px-viz-6',
];

/**
 * A mini-app's base look (appStyle): plain controls, tables and headings drawn
 * as the app draws them, so an app the model writes only has to lay them out.
 * The build-mini-app skill tells the model to rely on it.
 */
const APP_BASE_STYLE = `<style>
  body { padding: var(--px-space-3); }
  h1, h2, h3 { margin: 0 0 var(--px-space-2); font-weight: 600; color: var(--px-text); }
  h1 { font-size: var(--px-text-lg); } h2 { font-size: var(--px-text-md); } h3 { font-size: var(--px-text-base); }
  label { color: var(--px-text-secondary); font-size: var(--px-text-sm); }
  button { font: inherit; font-size: var(--px-text-sm); min-height: var(--px-control-h); padding: 0 var(--px-space-3);
    border: 1px solid var(--px-border); border-radius: var(--px-radius-sm); background: var(--px-bg-elevated); color: var(--px-text); cursor: pointer; }
  button:hover { background: var(--px-surface-hover); }
  button.primary { background: var(--px-accent); border-color: var(--px-accent); color: var(--px-text-on-accent); }
  button.primary:hover { background: var(--px-accent-hover); }
  button:disabled { opacity: 0.5; cursor: default; }
  input:not([type=range]):not([type=checkbox]):not([type=radio]), textarea, select { font: inherit; font-size: var(--px-text-base);
    min-height: var(--px-control-h); padding: 0 var(--px-space-2); box-sizing: border-box;
    color: var(--px-text); background: var(--px-bg-inset); border: 1px solid var(--px-border); border-radius: var(--px-radius-sm); }
  textarea { padding: var(--px-space-2); }
  input[type=range], input[type=checkbox], input[type=radio] { accent-color: var(--px-accent); }
  :focus-visible { outline: var(--px-focus-width) solid var(--px-accent); outline-offset: 1px; }
  table { border-collapse: collapse; font-variant-numeric: tabular-nums; }
  th, td { padding: var(--px-space-1) var(--px-space-3) var(--px-space-1) 0; text-align: left; border-bottom: 1px solid var(--px-divider); }
  th { font-weight: 600; border-bottom-color: var(--px-border-strong); }
</style>`;

/**
 * Read the forwarded tokens off the host document's :root and return them as a
 * CSS declaration block (`--px-bg: …; --px-text: …;`). Also derives a UI and a
 * monospace font-family var so the frame can match the app's typography.
 */
export function collectThemeVars(doc: Document = document): string {
  const decls: string[] = [];
  const rootStyle = doc.defaultView?.getComputedStyle(doc.documentElement);
  if (rootStyle) {
    for (const token of FORWARDED_THEME_TOKENS) {
      const value = rootStyle.getPropertyValue(token).trim();
      if (value) decls.push(`${token}: ${value};`);
    }
    // Typography isn't a --px token yet; forward the app's resolved fonts so
    // the frame doesn't fall back to Times New Roman.
    const mono = rootStyle.getPropertyValue('--vscode-editor-font-family').trim();
    if (mono) decls.push(`--px-font-mono: ${mono};`);
  }
  const bodyFont = doc.defaultView?.getComputedStyle(doc.body)?.fontFamily?.trim();
  if (bodyFont) decls.push(`--px-font-ui: ${bodyFont};`);
  return decls.join(' ');
}

/** The strict policy that runs inside the frame. Tight by construction. */
export const SANDBOX_CSP = [
  "default-src 'none'",
  "img-src data: blob:",
  "media-src data: blob:",
  "style-src 'unsafe-inline' parallx-frame://lib",
  "font-src data: blob: parallx-frame://lib",
  "script-src 'unsafe-inline' 'unsafe-eval' parallx-frame://lib",
  "worker-src blob:",
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');

/**
 * Wrap model-authored HTML in the document shell that enforces the CSP and
 * applies theme tokens + sane defaults. The model's content is dropped into
 * <body> verbatim — it may include its own <style> and <script>.
 */
export function buildSandboxDocument(bodyHtml: string, themeVars: string, opts: SandboxOptions = {}): string {
  const scheme = opts.scheme === 'light' ? 'light' : 'dark';
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="color-scheme" content="${scheme}">
<meta http-equiv="Content-Security-Policy" content="${SANDBOX_CSP}">
<style>
  :root { color-scheme: ${scheme}; ${themeVars} }
  html, body { margin: 0; padding: 0; height: 100%; width: 100%; }
  /* Guarantee a dark base no matter what the model does — never the UA's
     default white canvas. The model paints on top of this. */
  html { background: var(--px-bg, #16171a); }
  body {
    background: transparent;
    color: var(--px-text, #e8eaee);
    font-family: var(--px-font-ui, system-ui, -apple-system, "Segoe UI", sans-serif);
    font-size: var(--px-text-base, 13px);
    line-height: 1.5;
    box-sizing: border-box;
    overflow: auto;
  }
  *, *::before, *::after { box-sizing: inherit; }
  a { color: var(--px-accent, #569cd6); }
  code, pre { font-family: var(--px-font-mono, ui-monospace, "SF Mono", Menlo, monospace); }
  ::-webkit-scrollbar { width: 10px; height: 10px; }
  ::-webkit-scrollbar-thumb { background: var(--px-border-strong, #41454d); border-radius: 6px; }
</style>
${opts.libs?.length ? frameLibraryTags(opts.libs) : ''}
</head>
<body>
${opts.appStyle ? APP_BASE_STYLE : ''}${opts.connect ? CONNECTOR : ''}
${bodyHtml}
${opts.reportHeight ? HEIGHT_REPORTER : ''}${opts.followTheme ? THEME_RECEIVER : ''}
</body>
</html>`;
}

export interface SandboxOptions {
  /** The frame's colour scheme; default dark (the Live widget's base). */
  readonly scheme?: 'dark' | 'light';
  /** The frame posts its content height to the host (watchFrameHeight). */
  readonly reportHeight?: boolean;
  /** Plain controls, tables and headings get the app's look (mini-apps). */
  readonly appStyle?: boolean;
  /** The frame takes new theme colours from the host (followHostTheme). */
  readonly followTheme?: boolean;
  /** The app may ask the host to use the person's tools: `parallx.call(tool, args)` (connectFrame), keep a value: `parallx.state` (connectFrameState), and use the database it is given: `parallx.data` (connectFrameData). */
  readonly connect?: boolean;
  /** Libraries from the shelf to load before the app's code (frameLibraries.ts). */
  readonly libs?: readonly string[];
}

/** Applies theme colours the host sends: the variables and the colour scheme, nothing else. */
const THEME_RECEIVER = `<script>addEventListener('message',function(e){var d=e.data&&e.data.parallxTheme;if(!d||e.source!==parent)return;`
  + `document.documentElement.style.cssText=String(d.vars)+';color-scheme:'+(d.scheme==='light'?'light':'dark');})</script>`;

/**
 * Send the host's theme into `frame` whenever the window's mode, contrast or
 * colours change, so an app keeps its state through a theme switch.
 */
export function followHostTheme(frame: HTMLIFrameElement): void {
  const doc = frame.ownerDocument;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const observer = new MutationObserver(() => {
    if (!frame.isConnected) { observer.disconnect(); return; }
    clearTimeout(timer);
    timer = setTimeout(() => frame.contentWindow?.postMessage({ parallxTheme: { vars: collectThemeVars(doc), scheme: hostColorScheme(doc) } }, '*'), 60);
  });
  observer.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-px-mode', 'data-px-contrast', 'style', 'class'] });
}

/**
 * Posts the document's height to the host whenever it changes: a number, nothing else.
 * A change to the document is measured too, not only a resize seen while drawing: a frame the
 * browser is not drawing just then (off screen) would otherwise keep a height its content has left.
 * Content that only ever chases the frame's own height is not followed.
 */
const HEIGHT_REPORTER = `<style>html, body { height: auto; }</style><script>(function(){var last=0,seen=-1,over=0,chased=-1;function send(){var b=document.body;var h=Math.ceil(Math.max(b.scrollHeight, b.getBoundingClientRect().height));`
  + `var v=window.innerHeight,o=h-v;if(h===last){seen=v;return;}`
  // Content sized to the frame itself (100vh and some padding) is taller than whatever height it is given, by the same amount each time,
  // and grows as the frame does: following it would grow the frame without end. (Content with a height of its own is unchanged when the frame is resized: seen above.)
  // A resize is told more than once (the resize event, then the observer): the height already judged a chase at this frame height stays one.
  + `if(h===chased&&v===seen)return;`
  + `if(seen>=0&&v!==seen&&o>0&&o===over){seen=v;chased=h;return;}`
  + `chased=-1;last=h;seen=v;over=o;parent.postMessage({parallxFrameHeight:h},'*');}`
  + `var t=0;function soon(){if(!t)t=setTimeout(function(){t=0;send();},0);}`
  + `if(window.ResizeObserver)new ResizeObserver(send).observe(document.body);`
  + `if(window.MutationObserver)new MutationObserver(soon).observe(document.documentElement,{subtree:true,childList:true,attributes:true,characterData:true});`
  + `addEventListener('load',send);addEventListener('resize',send);send();})();</script>`;

/** The host window's colour scheme, for a frame that should follow it. */
export function hostColorScheme(doc: Document = document): 'dark' | 'light' {
  return doc.documentElement.getAttribute('data-px-mode') === 'light' ? 'light' : 'dark';
}

/**
 * Size `frame` to the height its document reports (reportHeight), within
 * [min, max]. Only a number from that frame's own window is read; the
 * listener goes when the frame leaves the page.
 */
/**
 * Inside the frame: `parallx.call(tool, args)` asks the host to use one of the
 * person's tools and resolves with `{ content, data }` (data: the content
 * parsed as JSON, when it is JSON). The frame itself still reaches nothing:
 * the host decides, and asks the person (appConnections).
 * The host's permission dialog takes focus and gives it back to the frame,
 * which then sits on its body: when the answer comes and the frame still has
 * focus, it goes back to the control that made the call.
 */
const CONNECTOR = `<script>(function(){var n=0,w={},L=[];`
  + `addEventListener('message',function(e){if(e.source!==parent||!e.data)return;`
  // The database the app is given changed, whoever changed it: tell everyone who asked to hear (connectFrameData).
  + `if(e.data.parallxDataChanged){L.slice().forEach(function(f){try{f();}catch(x){}});return;}`
  + `var r=e.data.parallxReply;if(!r||!w[r.id])return;var p=w[r.id];delete w[r.id];var a=document.activeElement;`
  + `if(p.back&&p.back.isConnected&&document.hasFocus()&&(!a||a===document.body))p.back.focus();`
  + `if(r.ok)p.resolve(r.result);else p.reject(new Error(String(r.error)));});`
  + `function ask(kind,msg,back){return new Promise(function(resolve,reject){var id=++n;w[id]={resolve:resolve,reject:reject,back:back||null};msg.id=id;var o={};o[kind]=msg;parent.postMessage(o,'*');});}`
  + `function plain(v){return v===undefined?null:JSON.parse(JSON.stringify(v));}`
  + `function data(op,args){try{args=plain(args);}catch(x){return Promise.reject(new Error('Only plain data can be sent.'));}return ask('parallxData',{op:op,args:args});}`
  + `window.parallx=Object.freeze({call:function(tool,args){var v;try{v=(args&&typeof args==='object')?plain(args):{};}catch(x){return Promise.reject(x);}`
  + `return ask('parallxCall',{tool:String(tool),args:v},document.activeElement!==document.body?document.activeElement:null);},`
  // What the app keeps (connectFrameState): the host answers on the same channel. A value that is not plain data is refused here.
  + `state:Object.freeze({get:function(){return ask('parallxState',{op:'get'});},`
  + `set:function(value){var v;try{v=plain(value);}catch(x){return Promise.reject(new Error('Only plain data can be kept.'));}return ask('parallxState',{op:'set',value:v});}}),`
  // The one database the person chose for this app (connectFrameData): no call names a database.
  + `data:Object.freeze({columns:function(){return data('columns',[]);},rows:function(){return data('rows',[]);},row:function(){return data('row',[]);},add:function(row){return data('add',[row]);},`
  + `update:function(id,patch){return data('update',[id,patch]);},remove:function(id){return data('remove',[id]);},`
  + `onChange:function(fn){if(typeof fn!=='function')return function(){};L.push(fn);return function(){var i=L.indexOf(fn);if(i>=0)L.splice(i,1);};}}),`
  // The folder of his files the person chose for this app (connectFrameMedia): a file comes back as a blob: URL of its own.
  + `media:Object.freeze({list:function(){return ask('parallxMedia',{op:'list'});},url:function(name){return ask('parallxMedia',{op:'read',name:String(name)}).then(function(f){`
  + `var b=atob(f.base64),u=new Uint8Array(b.length);for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return URL.createObjectURL(new Blob([u],{type:f.type}));});}}),`
  // The app's own Python, run on his machine once he allowed it (connectFramePython).
  + `python:Object.freeze({run:function(name,input){return ask('parallxPython',{name:String(name),input:input===undefined?null:input});}})});})();</script>`;

/** One file of an app's folder, as `parallx.media.list()` gives it: its path in the folder and what it is. */
export interface MediaEntry { readonly name: string; readonly kind: 'image' | 'audio' | 'video' | 'font' | 'text' }
/** The folder an app was given (a page block's choice): `list` what is in it, `read` one file's bytes; each rejects with the reason. */
export interface FrameMediaSource {
  list(): Promise<readonly MediaEntry[]>;
  read(name: string): Promise<{ readonly type: string; readonly base64: string }>;
}

/**
 * Answer one kind of request from `frame` (`{ [kind]: { id, ...ask } }`) with
 * `handle`'s result or its error's message. Only that frame's own window is read.
 */
function answerFrame(frame: HTMLIFrameElement, kind: string, handle: (ask: Record<string, unknown>) => Promise<unknown>): void {
  const win = frame.ownerDocument.defaultView;
  if (!win) return;
  const onMessage = (e: MessageEvent): void => {
    if (!frame.isConnected) { win.removeEventListener('message', onMessage); return; }
    if (e.source !== frame.contentWindow) return;
    const ask = (e.data as Record<string, { id?: unknown } & Record<string, unknown>> | null)?.[kind];
    if (!ask || typeof ask.id !== 'number') return;
    const reply = (msg: Record<string, unknown>): void => { frame.contentWindow?.postMessage({ parallxReply: { id: ask.id, ...msg } }, '*'); };
    Promise.resolve().then(() => handle(ask)).then(
      (result) => reply({ ok: true, result: result === undefined ? null : result }),
      (err: unknown) => reply({ ok: false, error: err instanceof Error ? err.message : String(err) }),
    );
  };
  win.addEventListener('message', onMessage);
}

/** Answer `parallx.media.*` from `frame` out of `source`. */
export function connectFrameMedia(frame: HTMLIFrameElement, source: FrameMediaSource): void {
  answerFrame(frame, 'parallxMedia', (ask) => ask.op === 'list' ? source.list() : ask.op === 'read' ? source.read(String(ask.name ?? '')) : Promise.reject(new Error('Unknown request.')));
}

/** Runs an app's own Python (a page block, once he allowed it): the named part with `input`, resolving to what it replied. */
export interface FramePythonSource {
  run(name: string, input: unknown): Promise<unknown>;
}

/** Answer `parallx.python.run` from `frame` out of `source`. */
export function connectFramePython(frame: HTMLIFrameElement, source: FramePythonSource): void {
  answerFrame(frame, 'parallxPython', (ask) => source.run(String(ask.name ?? ''), ask.input ?? null));
}

/** Where an app's kept value lives (a page block's own config; elsewhere, the frame's lifetime). `set` throws or rejects with the reason it cannot be kept. */
export interface FrameStateStore {
  get(): unknown;
  set(value: unknown): void | Promise<void>;
}

/**
 * Answer `parallx.state.get()` and `parallx.state.set(value)` from `frame`
 * out of `store`. Only that frame's own window is read. Any size is kept:
 * the value is stored with the block, and the AI's read of the page leaves
 * it out (the block's `privateConfig`).
 */
export function connectFrameState(frame: HTMLIFrameElement, store: FrameStateStore): void {
  const win = frame.ownerDocument.defaultView;
  if (!win) return;
  const onMessage = (e: MessageEvent): void => {
    if (!frame.isConnected) { win.removeEventListener('message', onMessage); return; }
    if (e.source !== frame.contentWindow) return;
    const ask = (e.data as { parallxState?: { id?: unknown; op?: unknown; value?: unknown } } | null)?.parallxState;
    if (!ask || typeof ask.id !== 'number') return;
    const reply = (msg: Record<string, unknown>): void => { frame.contentWindow?.postMessage({ parallxReply: { id: ask.id, ...msg } }, '*'); };
    const fail = (err: unknown): void => reply({ ok: false, error: err instanceof Error ? err.message : String(err) });
    try {
      if (ask.op === 'get') { reply({ ok: true, result: store.get() ?? null }); return; }
      if (ask.op !== 'set') { fail('Unknown request.'); return; }
      const value = ask.value === undefined ? null : ask.value;
      // Kept as the plain data it is measured as, whatever the frame posted.
      const text = JSON.stringify(value) ?? 'null';
      Promise.resolve(store.set(JSON.parse(text))).then(() => reply({ ok: true, result: null }), fail);
    } catch (err) { fail(err); }
  };
  win.addEventListener('message', onMessage);
}

/**
 * Answer `parallx.call` from `frame` with `handler` (the host's permission
 * gate). Only messages from that frame's own window are read; arguments are
 * plain data; a rejection reaches the app as an Error with the reason.
 */
export function connectFrame(frame: HTMLIFrameElement, handler: (tool: string, args: Record<string, unknown>) => Promise<unknown>): void {
  const win = frame.ownerDocument.defaultView;
  if (!win) return;
  const onMessage = (e: MessageEvent): void => {
    if (!frame.isConnected) { win.removeEventListener('message', onMessage); return; }
    if (e.source !== frame.contentWindow) return;
    const call = (e.data as { parallxCall?: { id?: unknown; tool?: unknown; args?: unknown } } | null)?.parallxCall;
    if (!call || typeof call.id !== 'number' || typeof call.tool !== 'string') return;
    const args = call.args && typeof call.args === 'object' && !Array.isArray(call.args) ? call.args as Record<string, unknown> : {};
    const reply = (msg: Record<string, unknown>): void => { frame.contentWindow?.postMessage({ parallxReply: { id: call.id, ...msg } }, '*'); };
    handler(call.tool, args).then((result) => reply({ ok: true, result }), (err: unknown) => reply({ ok: false, error: err instanceof Error ? err.message : String(err) }));
  };
  win.addEventListener('message', onMessage);
}

export function watchFrameHeight(frame: HTMLIFrameElement, min = 120, max = 900): void {
  const win = frame.ownerDocument.defaultView;
  if (!win) return;
  const onMessage = (e: MessageEvent): void => {
    if (!frame.isConnected) { win.removeEventListener('message', onMessage); return; }
    if (e.source !== frame.contentWindow) return;
    const h = Number((e.data as { parallxFrameHeight?: unknown } | null)?.parallxFrameHeight);
    if (Number.isFinite(h)) frame.style.height = `${Math.min(max, Math.max(min, Math.round(h)))}px`;
  };
  win.addEventListener('message', onMessage);
}

export interface SandboxFrame {
  /** The jailed iframe, ready to append to the DOM. */
  readonly frame: HTMLIFrameElement;
  /** Release the blob URL backing the frame. Call when replacing/removing it. */
  revoke(): void;
}

/**
 * Build a jailed iframe for the given model HTML. The caller owns the returned
 * `revoke()` and must call it when the frame is replaced or the widget is
 * disposed, to avoid leaking object URLs.
 */
export function createSandboxFrame(bodyHtml: string, doc: Document = document, opts: SandboxOptions & { className?: string; title?: string } = {}): SandboxFrame {
  const html = buildSandboxDocument(bodyHtml, collectThemeVars(doc), opts);
  // Jail #1: opaque-origin sandbox. allow-scripts WITHOUT allow-same-origin —
  // the two together would let the frame remove its own sandbox, so we never
  // pair them. (Written as markup so the attributes are there from the start.)
  const frame = doc.createRange().createContextualFragment(
    '<iframe sandbox="allow-scripts" referrerpolicy="no-referrer" loading="lazy"></iframe>',
  ).firstElementChild as HTMLIFrameElement;
  frame.className = opts.className ?? 'dashboard-live__frame';
  if (opts.title) frame.title = opts.title;

  // In the app the document is served from parallx-frame:// (electron/
  // sandboxFrameBridge.cjs): a blob:, srcdoc or data: document takes the
  // window's policy, which allows no inline script, so the app's own script
  // would never run. The URL arrives a moment later; nothing to release.
  const bridge = (doc.defaultView as unknown as { parallxElectron?: { sandboxFrame?: { register(html: string): Promise<{ url?: string; error?: string }> } } } | null)
    ?.parallxElectron?.sandboxFrame;
  if (bridge) {
    void bridge.register(html).then((r) => { if (r?.url) frame.src = r.url; }).catch((err) => console.warn('[sandboxedHtml] frame not served:', err));
    return { frame, revoke: () => { /* the main process keeps the newest documents */ } };
  }
  // Outside the app (tests): a blob: URL.
  const canBlob = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
  if (canBlob) {
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    frame.src = url;
    return { frame, revoke: () => { try { URL.revokeObjectURL(url); } catch { /* noop */ } } };
  }
  // Fallback (e.g. test envs without createObjectURL): srcdoc. Scripts won't
  // run under the inherited host CSP, but static content still renders.
  frame.srcdoc = html;
  return { frame, revoke: () => { /* nothing to release */ } };
}

/** The database an app was given (a page block's choice): `request` answers `parallx.data.*`, rejecting with the reason; `onChange` tells of any change to it. */
export interface FrameDataSource {
  request(op: string, args: readonly unknown[]): Promise<unknown>;
  onChange(listener: () => void): { dispose(): void };
}

/**
 * Answer `parallx.data.*` from `frame` out of `source`, and tell the frame
 * when the data changed. Only that frame's own window is read; the
 * subscription goes when the frame leaves the page.
 */
export function connectFrameData(frame: HTMLIFrameElement, source: FrameDataSource): void {
  const win = frame.ownerDocument.defaultView;
  if (!win) return;
  const sub = source.onChange(() => {
    if (!frame.isConnected) { stop(); return; }
    frame.contentWindow?.postMessage({ parallxDataChanged: true }, '*');
  });
  const onMessage = (e: MessageEvent): void => {
    if (!frame.isConnected) { stop(); return; }
    if (e.source !== frame.contentWindow) return;
    const ask = (e.data as { parallxData?: { id?: unknown; op?: unknown; args?: unknown } } | null)?.parallxData;
    if (!ask || typeof ask.id !== 'number' || typeof ask.op !== 'string') return;
    const reply = (msg: Record<string, unknown>): void => { frame.contentWindow?.postMessage({ parallxReply: { id: ask.id, ...msg } }, '*'); };
    const fail = (err: unknown): void => reply({ ok: false, error: err instanceof Error ? err.message : String(err) });
    try {
      source.request(ask.op, Array.isArray(ask.args) ? ask.args : []).then((result) => reply({ ok: true, result: result === undefined ? null : result }), fail);
    } catch (err) { fail(err); }
  };
  function stop(): void { win!.removeEventListener('message', onMessage); sub.dispose(); }
  win.addEventListener('message', onMessage);
}
