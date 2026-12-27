// openclawToolLinks.test.ts — a link a tool gave is not "written by hand" when the answer carries it.
import { beforeEach, describe, expect, it } from 'vitest';
import { noteToolLinks } from '../../src/openclaw/openclawToolLinks';
import { markToolUntrusted } from '../../src/openclaw/openclawToolPolicy';
import { checkCitations } from '../../src/openclaw/openclawCitationCheck';
import { _resetSourceHandlesForTest, wasLinkMinted } from '../../src/services/sourceHandles';

const SID = 's'; const TOM = 'parallx://creations/character?file=character-7da393ed.json';
const answer = (uri: string) => `Here he is: [Tom Hale](${uri})`;
const problems = (uri: string) => checkCitations(answer(uri), { lookup: () => undefined, sessionHandles: [], turnHandles: [], isLinkMinted: (u) => wasLinkMinted(SID, u) }).problems.map((p) => p.kind);
beforeEach(() => _resetSourceHandlesForTest());

describe('links a tool handed over', () => {
  it('pass the check when the answer copies them, wherever they stood in the result', () => {
    expect(problems(TOM)).toEqual(['unchecked-link']);
    noteToolLinks(SID, { name: 'save_things', content: `Saved 1 of 1.\n- Tom Hale: ${TOM}\nSee also (parallx://creations/characters), or parallx://home/home.`, isError: false });
    expect(problems(TOM)).toEqual([]);
    expect(problems('parallx://creations/characters')).toEqual([]);
    expect(problems('parallx://home/home')).toEqual([]);
  });
  it('one the tool never gave is still sent back', () => {
    noteToolLinks(SID, { name: 'save_things', content: TOM, isError: false });
    expect(problems(TOM.replace('7da3', '0000'))).toEqual(['unchecked-link']);
  });
  it('a failed call, the web and an MCP server vouch for nothing', () => {
    const web = markToolUntrusted('web_thing');
    noteToolLinks(SID, { name: 'save_things', content: TOM, isError: true });
    noteToolLinks(SID, { name: 'web_thing', content: TOM, isError: false });
    noteToolLinks(SID, { name: 'mcp__x__y', content: TOM, isError: false });
    noteToolLinks(undefined, { name: 'save_things', content: TOM, isError: false });
    expect(problems(TOM)).toEqual(['unchecked-link']);
    web.dispose();
  });
});
