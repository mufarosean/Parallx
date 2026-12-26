// spokenTurn.ts — what a message said aloud carries with it to the model.

export interface ISpokenTurn {
  /** The message was said aloud and the answer is read aloud as it is written: 'quick' answers without reasoning first, 'careful' as the chat is set. */
  readonly spoken?: 'quick' | 'careful';
}
