// modelSees.ts — whether a model takes pictures.

import type { ILanguageModelInfo } from './chatTypes.js';

interface IModelSource {
  getModels(): Promise<readonly ILanguageModelInfo[]>;
  getModelInfo?(modelId: string): Promise<ILanguageModelInfo | undefined>;
}

/** False too when nobody could say. */
export async function modelSees(models: IModelSource, id: string): Promise<boolean> {
  const info = models.getModelInfo ? await models.getModelInfo(id).catch(() => undefined) : (await models.getModels().catch(() => [])).find((m) => m.id === id);
  return !!info?.capabilities?.includes('vision');
}
