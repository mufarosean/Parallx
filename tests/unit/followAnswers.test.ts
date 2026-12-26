// followAnswers.test.ts — an answer handed on as it grows and once it is done (src/built-in/chat/utilities/followAnswers.ts).
import { describe, expect, it, vi } from 'vitest';
import { Emitter } from '../../src/platform/events';
import { followAnswers, type IAnsweringChat } from '../../src/built-in/chat/utilities/followAnswers';
import { shownChatApi } from '../../src/services/shownChat';

describe('followAnswers', () => {
  const change = new Emitter<string>(), complete = new Emitter<{ sessionId: string }>(); let response = { parts: [] as object[], isComplete: false };
  followAnswers({ onDidChangeSession: change.event, onDidCompleteRequest: complete.event, getSession: () => ({ messages: [{ request: { text: 'Do it', requestId: 'r' }, response }] }) } as unknown as IAnsweringChat);
  const api = shownChatApi((d) => d); const md = (content: string) => ({ kind: 'markdown', content });
  it('tells how far it has got, without the thinking, only when it grew, then that it is done', () => {
    const writing = vi.fn(), done = vi.fn(); const a = api.onDidWrite(writing), b = api.onDidAnswer(done);
    response = { parts: [{ kind: 'thinking', content: 'hm' }], isComplete: false }; change.fire('s'); expect(writing).not.toHaveBeenCalled();
    response.parts.push(md('It is')); change.fire('s'); change.fire('s'); expect(writing.mock.calls).toEqual([[{ sessionId: 's', text: 'It is', to: 'Do it', id: 'r', tools: 0, parts: [{ text: 'It is', whole: false }] }]]);
    response = { parts: [md('It is done.')], isComplete: true }; change.fire('s'); expect(writing).toHaveBeenCalledOnce(); complete.fire({ sessionId: 's' }); expect(done).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 's', text: 'It is done.', to: 'Do it' }));
    a.dispose(); b.dispose(); response = { parts: [md('More')], isComplete: false }; change.fire('s'); expect(writing).toHaveBeenCalledOnce();
  });
  it('says what it wrote between its steps, and which of it is whole', () => {
    const writing = vi.fn(), a = api.onDidWrite(writing); response = { parts: [md('Looking.'), { kind: 'toolInvocation', toolName: 'x' }], isComplete: false }; change.fire('s');
    expect(writing.mock.calls[0][0]).toMatchObject({ tools: 1, parts: [{ text: 'Looking.', whole: true }] }); a.dispose();
  });
});
