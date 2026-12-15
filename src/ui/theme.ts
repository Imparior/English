// Theme: light / dark / auto (auto follows the system). The pick lives in settings (IndexedDB); a copy in localStorage avoids a flash on start.
import type { ThemePref } from '../storage';

const KEY = 'et-theme';
const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
let pref: ThemePref = 'auto';

export const palOf = (p: ThemePref, systemDark: boolean) => (p === 'dark' || (p === 'auto' && systemDark) ? 'graphite' : 'light');

export function applyTheme(p: ThemePref = pref) {
  pref = p;
  const pal = palOf(p, !!mq?.matches);
  document.documentElement.dataset.pal = pal;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', pal === 'graphite' ? '#1d1e22' : '#f3f3f1');
  try { localStorage.setItem(KEY, p); } catch { /* private mode */ }
}

export function initTheme() {
  let saved: string | null = null;
  try { saved = localStorage.getItem(KEY); } catch { /* ignore */ }
  applyTheme(saved === 'light' || saved === 'dark' || saved === 'auto' ? saved : 'auto');
  mq?.addEventListener('change', () => applyTheme());
}

export function applyMotion(reduce: boolean) {
  document.documentElement.dataset.reduceMotion = reduce ? '1' : '0';
}
