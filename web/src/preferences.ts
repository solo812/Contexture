import { useEffect, useState } from 'react';
import type { Route } from './routes';

export type SavedView = Pick<Route, 'section' | 'query' | 'facets' | 'cursor'> & { scroll: number };
export type Preferences = { pins: string[]; saved?: SavedView };
export const empty: Preferences = { pins: [] };
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const decode = (s: string) => Uint8Array.from(atob(s), (v) => v.charCodeAt(0));

// Keep saved views local to this browser and workspace.
const storageKey = 'contexture.preferences.key';
export async function vault({ path }: { path: string }) {
  let seed = localStorage.getItem(storageKey);
  if (!seed) {
    seed = b64(crypto.getRandomValues(new Uint8Array(32)));
    localStorage.setItem(storageKey, seed);
  }
  const derive = (purpose: string) =>
    crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([purpose, path, seed])));
  const key = await crypto.subtle.importKey('raw', await derive('preferences'), 'AES-GCM', false, ['decrypt', 'encrypt']);
  const name = 'contexture.atlas.' + b64(new Uint8Array(await derive('location')));
  return {
    async read(): Promise<Preferences> {
      const saved = localStorage.getItem(name);
      if (!saved) return empty;
      const bytes = decode(saved);
      const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12));
      return JSON.parse(new TextDecoder().decode(data));
    },
    async write(value: Preferences) {
      if (!value.saved && !value.pins.length) return localStorage.removeItem(name);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(value)));
      localStorage.setItem(name, b64(new Uint8Array([...iv, ...new Uint8Array(data)])));
    },
  };
}


const changed = 'contexture-preferences';
/** Scroll positions of saved views being restored from the navigation, by route address. */
export const restoredScroll = new Map<string, number>();
/** Tell every view of this workspace that pins or the saved view changed. */
export function preferencesChanged(path: string) {
  window.dispatchEvent(new CustomEvent(changed, { detail: path }));
}

// When the browser refuses storage, preferences last for this tab and stay separate per workspace.
const memory = new Map<string, Preferences>();
export const pinLimit = 64;

/** Save pins and the saved view. Returns false when they could only be kept for this tab. */
export async function savePreferences(path: string, value: Preferences): Promise<boolean> {
  memory.set(path, value);
  try {
    await (await vault({ path })).write(value);
    return true;
  } catch {
    return false;
  } finally {
    preferencesChanged(path);
  }
}

/** Toggle a pin. Returns the new preferences, or undefined when the pin limit is reached. */
export function togglePin(preferences: Preferences, id: string): Preferences | undefined {
  const { pins } = preferences;
  if (pins.includes(id)) return { ...preferences, pins: pins.filter(p => p !== id) };
  return pins.length >= pinLimit ? undefined : { ...preferences, pins: [...pins, id] };
}

/** Pins and the saved view for one workspace, kept current when another view changes them. */
export function usePreferences(path?: string): Preferences | undefined {
  const [value, setValue] = useState<Preferences>();
  useEffect(() => {
    if (!path) { setValue(undefined); return; }
    let alive = true;
    const read = async () => {
      // Browsing a rule or reviewing a proposal must not create a preference key.
      let stored = empty;
      try {
        if (localStorage.getItem(storageKey)) stored = await (await vault({ path })).read();
      } catch { /* Preferences may be unavailable in this browser. */ }
      if (alive) setValue(memory.get(path) ?? stored);
    };
    const listen = (event: Event) => { if ((event as CustomEvent).detail === path) void read(); };
    void read();
    window.addEventListener(changed, listen);
    return () => { alive = false; window.removeEventListener(changed, listen); };
  }, [path]);
  return value;
}
