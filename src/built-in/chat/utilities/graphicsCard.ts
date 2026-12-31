// graphicsCard.ts: the room left on the graphics card, read from its driver by the main process.

type Door = { invoke(channel: string, ...args: unknown[]): Promise<unknown> };

/** Free memory on the largest card, in MiB; undefined when there is no card to read. */
export async function readGraphicsCard(): Promise<{ readonly freeMiB: number } | undefined> {
  const door = (globalThis as { parallxElectron?: { optionalBridges?: Door } }).parallxElectron?.optionalBridges;
  const cards = await door?.invoke('runtimes:cards') as readonly { vramMiB: number; freeMiB: number }[] | undefined;
  const largest = [...(cards ?? [])].sort((a, b) => b.vramMiB - a.vramMiB)[0];
  return largest ? { freeMiB: largest.freeMiB } : undefined;
}
