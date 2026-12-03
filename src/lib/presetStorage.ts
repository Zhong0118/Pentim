import { decodePreferences, modelEndpoint, modelOrigin, type ModelPreset, type Preferences } from './presets.ts';

export const settingsKey = 'pentim.settings.v1';
type Store = Pick<Storage, 'getItem' | 'setItem'>;
export interface Vault {
  sessionOnly?: boolean;
  read(id: string, origin: string): Promise<string>;
  write(id: string, value: string, origin: string): Promise<void>;
  remove(id: string): Promise<void>;
}

function encode(settings: Preferences, vault: Vault) {
  return JSON.stringify(
    vault.sessionOnly
      ? { ...settings, presets: settings.presets.map((p) => ({ ...p, hasKey: false })) }
      : settings,
  );
}

function locked<T>(fn: () => Promise<T>) {
  return globalThis.navigator?.locks ? navigator.locks.request(settingsKey, fn) : fn();
}
export function loadPreferences(storage: Store, vault: Vault): Promise<Preferences> {
  return locked(async () => {
    const raw = storage.getItem(settingsKey);
    const { settings, keys } = decodePreferences(raw);
    for (const preset of settings.presets) {
      const origin = modelOrigin(preset.baseUrl);
      if (!origin) {
        preset.baseUrl = '';
        preset.hasKey = false;
        continue;
      }
      try {
        const key = keys.get(preset.id);
        if (key) await vault.write(preset.id, key, origin);
        if (preset.hasKey || vault.sessionOnly) preset.hasKey = !!(await vault.read(preset.id, origin));
      } catch {
        preset.hasKey = false;
      }
    }
    const clean = encode(settings, vault);
    if (raw !== clean) storage.setItem(settingsKey, clean);
    return settings;
  });
}

// Read the destination and its credential under the same lock used to save them.
export function requestKey(storage: Store, vault: Vault, preset: ModelPreset, edited?: string) {
  return locked(async () => {
    const origin = modelEndpoint(preset.baseUrl).origin;
    if (edited !== undefined) return edited;
    const saved = decodePreferences(storage.getItem(settingsKey)).settings.presets.find(p => p.id === preset.id);
    if (!saved || modelOrigin(saved.baseUrl) !== origin || !(saved.hasKey || vault.sessionOnly)) return '';
    return vault.read(preset.id, origin);
  });
}

export function savePreferences(
  storage: Store,
  vault: Vault,
  previous: Preferences,
  draft: Preferences,
  edits: Record<string, string>,
) {
  return locked(async () => {
    const stored = decodePreferences(storage.getItem(settingsKey)).settings;
    if (stored.revision !== previous.revision) throw new Error('配置已在其他窗口更新，请重新打开偏好设置');
    if (
      !draft.presets.length ||
      !draft.presets.some((p) => p.id === draft.activeId) ||
      draft.presets.some((p) => !p.name.trim())
    )
      throw new Error('请保留一套启用配置，并填写预设名称');
    const next = decodePreferences(JSON.stringify({ ...draft, revision: stored.revision + 1 })).settings;
    for (const p of next.presets) if (p.baseUrl.trim()) modelEndpoint(p.baseUrl);
    const changes = new Map<string, { key: string; oldOrigin: string; origin: string }>();
    for (const p of next.presets) {
      const old = stored.presets.find(s => s.id === p.id);
      const oldOrigin = old ? modelOrigin(old.baseUrl) : '';
      const origin = modelOrigin(p.baseUrl);
      if (Object.hasOwn(edits, p.id)) {
        const key = edits[p.id];
        if (key && !origin) throw new Error('请先填写完整的接口地址');
        changes.set(p.id, { key, oldOrigin, origin });
        p.hasKey = !!key;
      } else if (!old || origin !== oldOrigin) {
        if (old && (old.hasKey || vault.sessionOnly)) changes.set(p.id, { key: '', oldOrigin, origin });
        p.hasKey = false;
      } else {
        p.hasKey = vault.sessionOnly ? !!(await vault.read(p.id, origin)) : old.hasKey;
      }
    }
    for (const old of stored.presets) {
      if (!next.presets.some(p => p.id === old.id))
        changes.set(old.id, { key: '', oldOrigin: modelOrigin(old.baseUrl), origin: '' });
    }
    const undo = new Map<string, { key: string; origin: string }>();
    const put = (id: string, key: string, origin: string) => key ? vault.write(id, key, origin) : vault.remove(id);
    try {
      for (const [id, { key, oldOrigin, origin }] of changes) {
        const original = await vault.read(id, oldOrigin);
        if (original === key && (!key || oldOrigin === origin)) continue;
        await put(id, key, origin);
        undo.set(id, { key: original, origin: oldOrigin });
      }
      storage.setItem(settingsKey, encode(next, vault));
    } catch (e) {
      for (const [id, { key, origin }] of undo) await put(id, key, origin);
      throw e;
    }
    return next;
  });
}
