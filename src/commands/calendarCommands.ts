// calendarCommands.ts — the calendar registry, reachable from any tool
//
// Built-ins import src/services/calendarSources.ts; an extension has only the
// `api` surface, so it runs this command and keeps the live object it returns
// (`{ registerSource, hasSource, listBusy, listCalendars, putEntries,
// registerOpener, getOpener, onDidChange }`). The same door as
// `progress.getRegistry`, in the core so no tool is the owner.

import type { CommandDescriptor } from './commandTypes.js';
import { calendarRegistry } from '../services/calendarSources.js';

export const calendarGetRegistry: CommandDescriptor = {
  id: 'calendar.getRegistry',
  title: 'Get Calendar Sources',
  category: 'Calendar',
  handler: () => calendarRegistry,
};
