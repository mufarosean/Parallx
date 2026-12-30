// shownBlocks.ts — blocks on screen, so that a command can act on the one it was pressed in
//
// A block's control runs a command (the kit's rule: a palette, the assistant
// and a key can run it too) and says which block it means by this id.

export interface IShownBlock {
  /** Which commands it answers, by the last part of their name: `canvas.code.copy` is `copy`. */
  readonly [action: string]: (() => void) | undefined;
}

const shown = new Map<string, IShownBlock>();
let count = 0;

export function showBlock(block: IShownBlock): { readonly id: string; dispose(): void } {
  const id = `b${++count}`;
  shown.set(id, block);
  return { id, dispose: () => { shown.delete(id); } };
}

export function actOnBlock(id: unknown, action: string): void { shown.get(String(id))?.[action]?.(); }
