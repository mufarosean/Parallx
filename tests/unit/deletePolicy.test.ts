/**
 * The delete policy: a workspace setting read without throwing and pushed
 * to the main-process delete handler as one object.
 */
import { describe, it, expect } from 'vitest';
import {
  DELETE_TO_RECYCLE_BIN_SETTING,
  registerDeletePolicySettings,
  readDeletePolicy,
  isDeletePolicySetting,
  applyDeletePolicy,
} from '../../src/services/deletePolicy';
import type { ISettingSchema } from '../../src/services/settingsRegistryService';

function fakeRegistry(initial?: Record<string, unknown>) {
  const schemas = new Map<string, ISettingSchema>();
  const values = new Map<string, unknown>(Object.entries(initial ?? {}));
  let registrations = 0;
  return {
    registrations: () => registrations,
    register(schema: ISettingSchema) { registrations++; schemas.set(schema.key, schema); },
    getSchema(key: string) { return schemas.get(key); },
    getValue<T>(key: string): T {
      const s = schemas.get(key);
      if (!s) throw new Error(`unregistered: ${key}`);
      return (values.has(key) ? values.get(key) : s.default) as T;
    },
    set(key: string, v: unknown) { values.set(key, v); },
  };
}

describe('deletePolicy', () => {
  it('registers its setting once', () => {
    const reg = fakeRegistry();
    registerDeletePolicySettings(reg);
    registerDeletePolicySettings(reg);
    expect(reg.registrations()).toBe(1);
    expect(reg.getSchema(DELETE_TO_RECYCLE_BIN_SETTING)).toBeTruthy();
    expect(reg.getSchema('files.eraserPath')).toBeUndefined();
  });

  it('defaults to the Recycle Bin', () => {
    expect(readDeletePolicy(fakeRegistry())).toEqual({ recycleBin: true });
    expect(readDeletePolicy(undefined)).toEqual({ recycleBin: true });
  });

  it('reads the workspace value', () => {
    const reg = fakeRegistry({ [DELETE_TO_RECYCLE_BIN_SETTING]: false });
    expect(readDeletePolicy(reg)).toEqual({ recycleBin: false });
  });

  it('knows which setting keys it owns', () => {
    expect(isDeletePolicySetting(DELETE_TO_RECYCLE_BIN_SETTING)).toBe(true);
    expect(isDeletePolicySetting('files.eraserPath')).toBe(false);
    expect(isDeletePolicySetting('workspace.sealed')).toBe(false);
  });

  it('pushes the policy to the sink and survives a missing or failing sink', async () => {
    const reg = fakeRegistry({ [DELETE_TO_RECYCLE_BIN_SETTING]: false });
    const seen: unknown[] = [];
    const policy = applyDeletePolicy(reg, { setDeletePolicy: async (p) => { seen.push(p); } });
    expect(policy.recycleBin).toBe(false);
    expect(seen).toEqual([{ recycleBin: false }]);
    expect(() => applyDeletePolicy(reg, undefined)).not.toThrow();
    expect(() => applyDeletePolicy(reg, null)).not.toThrow();
    expect(() => applyDeletePolicy(reg, { setDeletePolicy: () => Promise.reject(new Error('no ipc')) })).not.toThrow();
    await Promise.resolve();
  });
});
