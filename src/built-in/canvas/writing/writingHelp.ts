// writingHelp.ts — help with writing, as one editor extension: marks for
// grammar and the endings of words. Both are decorations over the page.

import { Extension } from '@tiptap/core';
import type { ICanvasDataService } from '../canvasTypes.js';
import { completionOn } from '../../../services/writing/writingSettings.js';
import { completionPlugin } from './completionPlugin.js';
import { grammarPlugin } from './grammarPlugin.js';
import { finishSentence } from './sentence.js';
import { wordSourceFor } from './wordSource.js';
import './writing.css';

export const WritingHelp = Extension.create<{ dataService?: ICanvasDataService; pageId?: string; say?: (message: string) => void }>({
  name: 'writingHelp',
  // Before the keys of lists, tables and columns: Tab is an ending's only while one shows.
  priority: 1100,
  addOptions() { return {}; },
  onCreate() {
    if (this.options.dataService && this.editor.isEditable && completionOn()) wordSourceFor(this.options.dataService).start();
  },
  addProseMirrorPlugins() {
    const { dataService, pageId } = this.options;
    if (!dataService || !pageId) return [];
    return [
      completionPlugin({
        on: completionOn,
        finish: (before) => {
          const source = wordSourceFor(dataService);
          source.start(0); // turned on after the page was opened
          return source.index.finish(before, pageId);
        },
        sentence: async (before, signal) => finishSentence(before, (await dataService.getPage(pageId))?.title ?? '', signal),
        say: this.options.say,
      }),
      grammarPlugin(),
    ];
  },
});
