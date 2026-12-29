// A page longer than one answer: webFetch says so, how long the page is and
// how to read on, and gives the next part of the page it already has. A page
// with nothing to read is an error, not an empty success.
import { describe, it, expect, beforeEach } from 'vitest';
// @ts-expect-error JS module with no types
import { __test__ as W } from '../../ext/web-research/main.js';

const URL_ = 'https://long.example/page';
let requests = 0;
const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');
const bodyOf = (content: string) => /<untrusted_web_content[^>]*>\n([\s\S]*)\n<\/untrusted_web_content>$/.exec(content)![1];

beforeEach(async () => {
  // @ts-expect-error no declaration file for jsdom here
  const { JSDOM } = await import('jsdom');
  W._setDOMParser(class { parseFromString(s: string) { return new JSDOM(s).window.document; } });
  W.resetTurn('t');
  requests = 0;
});

function serve(text: string) {
  W._setBridge({ 'webFetch:request': async ({ url }: { url: string }) => { requests++; return { ok: true, result: { status: 200, finalUrl: url, contentType: 'text/html', body: `<html><body><p>${text}</p></body></html>` } }; } });
  W.seedTurnFromUserMessage('t', URL_);
}

describe('webFetch on a long page', () => {
  it('reads to the end part by part, with one request, and every word once', async () => {
    const whole = words(20_000);
    serve(whole);
    let offset = 0;
    let read = '';
    let last = '';
    for (let i = 0; i < 10; i++) {
      const r = await W.webFetchTool({ url: URL_, ...(offset ? { offset } : {}) }, 't');
      expect(r.isError).toBe(false);
      last = r.content;
      read += bodyOf(r.content);
      const next = /offset (\d+)\./.exec(r.content.split('\n')[0]);
      if (!next) break;
      expect(r.content).toMatch(new RegExp(`^\\[Part of the page: characters ${offset} to ${next[1]} of ${whole.length}\\.`));
      offset = Number(next[1]);
    }
    expect(read).toBe(whole);
    expect(last).toContain('This is the end of the page.');
    expect(requests).toBe(1);
    const past = await W.webFetchTool({ url: URL_, offset: whole.length }, 't');
    expect(past).toMatchObject({ isError: true, errorCode: 'PAST_END' });
  });

  it('fits the room the chat gives, so the chat cuts nothing off unsaid', async () => {
    serve(words(5000));
    const r = await W.webFetchTool({ url: URL_ }, 't', 6000);
    expect(r.content.length).toBeLessThanOrEqual(6000);
    expect(r.content).toContain('call webFetch with the same url and offset');
  });

  it('a short page is given whole, with nothing added', async () => {
    serve('hello there');
    const r = await W.webFetchTool({ url: URL_ }, 't');
    expect(r.content).toBe(`<untrusted_web_content source="${URL_}">\nhello there\n</untrusted_web_content>`);
  });

  it('an empty page and an offset that is no number are errors', async () => {
    serve('');
    expect(await W.webFetchTool({ url: URL_ }, 't')).toMatchObject({ isError: true, errorCode: 'EMPTY_PAGE' });
    expect(await W.webFetchTool({ url: URL_, offset: 'next' }, 't')).toMatchObject({ isError: true, errorCode: 'BAD_OFFSET' });
  });
});
