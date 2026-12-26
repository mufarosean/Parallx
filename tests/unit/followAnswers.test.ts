// followAnswers.test.ts — an answer handed on as it grows and once it is done (src/built-in/chat/utilities/followAnswers.ts).
import { describe, expect, it, vi } from 'vitest';
import { Emitter } from '../../src/platform/events';
import { followAnswers, type IAnsweringChat } from '../../src/built-in/chat/utilities/followAnswers';
import { shownChatApi } from '../../src/services/shownChat';

describe('followAnswers', () => {
  const change = new Emitter<string>(), complete = new Emitter<{ sessionId: string }>(); let response = { parts: [] as object[], isComplete: false };
  followAnswers({ onDidChangeSession: change.event, onDidCompleteRequest: complete.event, getSession: () => ({ messages: [{ response }] }) } as unknown as IAnsweringChat);
  const api = shownChatApi((d) => d); const md = (content: string) => ({ kind: 'markdown', content });
  it('tells how far it has got, without the thinking, only when it grew, then that it is done', () => {
    const writing = vi.fn(), done = vi.fn(); const a = api.onDidWrite(writing), b = api.onDidAnswer(done);
    response = { parts: [{ kind: 'thinking', content: 'hm' }], isComplete: false }; change.fire('s'); expect(writing).not.toHaveBeenCalled();
    response.parts.push(md('It is')); change.fire('s'); change.fire('s'); expect(writing.mock.calls).toEqual([[{ sessionId: 's', text: 'It is' }]]);
    response = { parts: [md('It is done.')], isComplete: true }; change.fire('s'); expect(writing).toHaveBeenCalledOnce(); complete.fire({ sessionId: 's' }); expect(done).toHaveBeenCalledWith({ sessionId: 's', text: 'It is done.' });
    a.dispose(); b.dispose(); response = { parts: [md('More')], isComplete: false }; change.fire('s'); expect(writing).toHaveBeenCalledOnce();
  });
});
