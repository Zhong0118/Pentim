import { isTauriRuntime } from './fileIO.ts';
import type { Vault } from './presetStorage';

const session = new Map<string, { origin: string; key: string }>();
export const desktopVault = isTauriRuntime();
export const presetVault: Vault = desktopVault
  ? {
      async read(id) {
        const { invoke } = await import('@tauri-apps/api/core');
        return invoke<string>('read_preset_secret', { id });
      },
      async write(id, key) {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('write_preset_secret', { id, key });
      },
      async remove(id) {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('delete_preset_secret', { id });
      },
    }
  : {
      sessionOnly: true,
      async read(id, origin) {
        const entry = session.get(id);
        if (entry?.origin === origin) return entry.key;
        session.delete(id);
        return '';
      },
      async write(id, key, origin) {
        session.set(id, { key, origin });
      },
      async remove(id) {
        session.delete(id);
      },
    };
