// spokenSend.test.ts — a message that was said joins, turns or is sent, and is never left waiting (src/services/spokenSend.ts).
import { describe, expect, it, vi } from 'vitest';
import { holdSpoken, sendSpoken, type ISpokenChat } from '../../src/services/spokenSend';
import type { IChatSession } from '../../src/services/chatTypes';

function rig(busy: boolean, parts: object[] = []) {
  const session = { id: 's', requestInProgress: busy, messages: [{ request: { text: 'Add a task.', requestId: 'r1' }, response: { parts } }] } as unknown as { requestInProgress: boolean } & Pick<IChatSession, 'id' | 'messages' | 'requestInProgress'>;
  const chat = { sendRequest: vi.fn(async () => undefined), cancelRequest: vi.fn(() => { setTimeout(() => { session.requestInProgress = false; }, 5); }), queueRequest: vi.fn() };
  return { session, chat, send: (text: string, joins?: string) => sendSpoken(chat as unknown as ISpokenChat, session, text, { spoken: 'quick', joins }) };
}
describe('sendSpoken', () => {
  it('sends when the chat is free', async () => { const r = rig(false); await r.send('Hi.'); expect(r.chat.sendRequest).toHaveBeenCalledWith('s', 'Hi.', { spoken: 'quick' }); });
  it('takes back a message only begun and sends both as one, in its place', async () => {
    const r = rig(true, [{ kind: 'thinking' }]); await r.send('For Friday.', 'add a task.');
    expect(r.chat.cancelRequest).toHaveBeenCalled(); expect(r.chat.sendRequest).toHaveBeenCalledWith('s', 'Add a task for Friday.', expect.objectContaining({ replayOfRequestId: 'r1', spoken: 'quick' })); expect(r.chat.queueRequest).not.toHaveBeenCalled();
  });
  it('stops an answer that has done nothing while more is said, then goes on with both, or as it was', async () => {
    const r = rig(true); expect(holdSpoken(r.chat, r.session, 'Add a task.')).toBe('r1'); await new Promise((x) => setTimeout(x, 10)); await r.send('For Friday.', 'add a task.'); expect(r.chat.sendRequest).toHaveBeenLastCalledWith('s', 'Add a task for Friday.', expect.objectContaining({ replayOfRequestId: 'r1' }));
    const e = rig(true); holdSpoken(e.chat, e.session, 'Add a task.'); await new Promise((x) => setTimeout(x, 10)); await e.send('', 'Add a task.'); expect(e.chat.sendRequest).toHaveBeenLastCalledWith('s', 'Add a task.', expect.objectContaining({ replayOfRequestId: 'r1' }));
    const b = rig(true, [{ kind: 'toolInvocation' }]); expect(holdSpoken(b.chat, b.session, 'Add a task.')).toBeUndefined(); expect(b.chat.cancelRequest).not.toHaveBeenCalled();
  });
  it('never touches an answer that is finished, nor another conversation\'s', async () => {
    const done = rig(false); await done.send('For Friday.', 'Add a task.'); expect(done.chat.sendRequest).toHaveBeenCalledWith('s', 'For Friday.', { spoken: 'quick' });
    const other = rig(true); expect(holdSpoken(other.chat, other.session, 'What is this?')).toBeUndefined(); await other.send('And that?', 'What is this?'); expect(other.chat.cancelRequest).not.toHaveBeenCalled();
  });
  it('takes the files attached with it, and those of the message it joins', async () => {
    const r = rig(true); (r.session.messages[0].request as { attachments?: unknown }).attachments = ['a']; await sendSpoken(r.chat as unknown as ISpokenChat, r.session, 'And this.', { spoken: 'quick', joins: 'Add a task.' }, ['b'] as never); expect(r.chat.sendRequest).toHaveBeenCalledWith('s', expect.any(String), expect.objectContaining({ attachments: ['a', 'b'] }));
  });
  it('undoes nothing once a tool was used: it turns the answer instead', async () => { const r = rig(true, [{ kind: 'toolInvocation' }]); await r.send('For Friday.', 'add a task.'); expect(r.chat.cancelRequest).not.toHaveBeenCalled(); expect(r.chat.queueRequest).toHaveBeenCalledWith('s', 'For Friday.', 1, { spoken: 'quick' }); });
  it('turns the answer when it was talked over', async () => { const r = rig(true); await r.send('No, the other one.'); expect(r.chat.queueRequest).toHaveBeenCalledWith('s', 'No, the other one.', 1, { spoken: 'quick' }); });
});
