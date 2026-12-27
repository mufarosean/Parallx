// openclawToolLinks.ts — links a tool handed over are the tool's, not the model's
//
// A tool that makes or lists things gives each its `parallx://` link (a saved
// character, a deck, a page), and the model copies them into its answer. The
// citation check (openclawCitationCheck.ts) sends back a link written by
// hand; one that stands word for word in a tool's result was not. A failed
// call and a source of outside content (web search, an MCP server) vouch for
// nothing.

import { recordMintedLink } from '../services/sourceHandles.js';
import { getToolColor } from './openclawToolPolicy.js';

const LINK_RE = /parallx:\/\/[^\s)\]>"'`]+/g;

export function noteToolLinks(sessionId: string | undefined, result: { readonly name: string; readonly content: string; readonly isError: boolean }): void {
  if (!sessionId || result.isError || getToolColor(result.name) === 'red') return;
  for (const [link] of result.content.matchAll(LINK_RE)) recordMintedLink(sessionId, link.replace(/[.,;:]+$/, ''));
}
