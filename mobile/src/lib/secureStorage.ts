import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

// Supabase sessions can exceed the size the Keychain handles comfortably,
// so values are split into chunks. Everything stays in the iOS Keychain,
// readable only after the phone is first unlocked.
const CHUNK = 1800;
const opts: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
const safe = (k: string) => k.replace(/[^A-Za-z0-9._-]/g, '_');

const nativeStorage = {
  async getItem(key: string): Promise<string | null> {
    const k = safe(key);
    const count = await SecureStore.getItemAsync(`${k}.n`, opts);
    if (count === null) return null;
    const parts: string[] = [];
    for (let i = 0; i < Number(count); i++) {
      const p = await SecureStore.getItemAsync(`${k}.${i}`, opts);
      if (p === null) return null;
      parts.push(p);
    }
    return parts.join('');
  },
  async setItem(key: string, value: string): Promise<void> {
    const k = safe(key);
    await nativeStorage.removeItem(key);
    const n = Math.ceil(value.length / CHUNK);
    for (let i = 0; i < n; i++) await SecureStore.setItemAsync(`${k}.${i}`, value.slice(i * CHUNK, (i + 1) * CHUNK), opts);
    await SecureStore.setItemAsync(`${k}.n`, String(n), opts);
  },
  async removeItem(key: string): Promise<void> {
    const k = safe(key);
    const count = await SecureStore.getItemAsync(`${k}.n`, opts);
    for (let i = 0; i < Number(count ?? 0); i++) await SecureStore.deleteItemAsync(`${k}.${i}`, opts);
    await SecureStore.deleteItemAsync(`${k}.n`, opts);
  },
};

// The web preview has no Keychain; the browser's own storage is used there.
const webStorage = {
  async getItem(key: string) { return globalThis.localStorage?.getItem(key) ?? null; },
  async setItem(key: string, value: string) { globalThis.localStorage?.setItem(key, value); },
  async removeItem(key: string) { globalThis.localStorage?.removeItem(key); },
};

export const secureStorage = Platform.OS === 'web' ? webStorage : nativeStorage;
