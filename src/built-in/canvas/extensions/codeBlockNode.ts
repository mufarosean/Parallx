// codeBlockNode.ts — the code block: its language and Copy appear while it is pointed at or written in
//
// Tab indents. The language is asked in a menu; the ones used last come first.

import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { createBlock, createIconButton, createMenu, createReading } from '../../../ui/kit.js';
import { showBlock } from './shownBlocks.js';

const NAMES: Record<string, string> = {
  plaintext: 'Plain Text', bash: 'Bash', c: 'C', cpp: 'C++', csharp: 'C#', css: 'CSS', diff: 'Diff', go: 'Go', graphql: 'GraphQL', ini: 'INI', java: 'Java',
  javascript: 'JavaScript', json: 'JSON', kotlin: 'Kotlin', less: 'Less', lua: 'Lua', makefile: 'Makefile', markdown: 'Markdown', objectivec: 'Objective-C',
  perl: 'Perl', php: 'PHP', python: 'Python', r: 'R', ruby: 'Ruby', rust: 'Rust', scss: 'SCSS', shell: 'Shell', sql: 'SQL', swift: 'Swift',
  typescript: 'TypeScript', vbnet: 'VB.NET', xml: 'HTML and XML', yaml: 'YAML',
};
const ALSO: Record<string, string> = { js: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript', py: 'python', sh: 'bash', html: 'xml', yml: 'yaml', md: 'markdown', rb: 'ruby', rs: 'rust', cs: 'csharp', 'c++': 'cpp', text: 'plaintext', txt: 'plaintext', vb: 'vbnet' };

/** A language's name as people write it; one the app does not know keeps its own. */
export function languageName(id: unknown): string {
  const given = String(id ?? '').trim();
  const key = given.toLowerCase();
  return NAMES[ALSO[key] ?? key] ?? (given || 'Plain Text');
}

const USED = 'canvas.codeLanguages';
const used = (): string[] => { try { const v = JSON.parse(localStorage.getItem(USED) ?? '[]'); return Array.isArray(v) ? v.filter((l) => typeof l === 'string' && NAMES[l]) : []; } catch { return []; } };
const remember = (id: string): void => { try { localStorage.setItem(USED, JSON.stringify([id, ...used().filter((l) => l !== id)].slice(0, 4))); } catch { /* the menu is in its usual order */ } };

export const CodeBlock = CodeBlockLowlight.extend({
  addNodeView() {
    return ({ node, getPos, editor }: any) => {
      let now = node;
      const dom = createBlock(null, 'pre', { className: 'canvas-code-block' });
      const block = showBlock({
        copy: () => { void navigator.clipboard.writeText(now.textContent).then(() => { copy.classList.add('is-done'); copy.title = 'Copied'; setTimeout(() => { copy.classList.remove('is-done'); copy.title = 'Copy'; }, 1200); }); },
        language: () => {
          if (!editor.isEditable) return;
          const current = ALSO[String(now.attrs.language).toLowerCase()] ?? now.attrs.language ?? 'plaintext';
          const item = (id: string) => ({ label: NAMES[id]!, checked: id === current, onSelect: () => {
            remember(id);
            const pos = getPos();
            editor.chain().focus().command(({ tr }: any) => { tr.setNodeAttribute(pos, 'language', id); return true; }).run();
          } });
          const first = used();
          const r = language.getBoundingClientRect();
          createMenu({ x: r.left, y: r.bottom + 4 }, { id: 'canvas.code.languages', label: 'Language', items: [...first.map(item), ...(first.length ? [{ separator: true }] : []), ...Object.keys(NAMES).filter((id) => !first.includes(id)).map(item)] });
        },
      });
      const bar = createBlock(dom, 'div', { className: 'canvas-code-block__bar' });
      bar.contentEditable = 'false';
      const language = createReading(bar, { id: `canvas.code.language.${block.id}`, label: 'Language', text: languageName(now.attrs.language), className: 'canvas-code-block__language', command: 'canvas.code.language', args: [block.id] });
      language.setAttribute('aria-haspopup', 'menu');
      const copy = createIconButton(bar, { id: `canvas.code.copy.${block.id}`, icon: 'copy', title: 'Copy', size: 'sm', command: 'canvas.code.copy', args: [block.id] });
      const contentDOM = createBlock(dom, 'code');
      return {
        dom, contentDOM,
        update(next: any) { if (next.type.name !== 'codeBlock') return false; now = next; const name = languageName(next.attrs.language); if (language.textContent !== name) language.textContent = name; return true; },
        stopEvent: (e: Event) => bar.contains(e.target as Node),
        ignoreMutation: (m: any) => m.type !== 'selection' && !contentDOM.contains(m.target),
        destroy: () => block.dispose(),
      };
    };
  },
});
