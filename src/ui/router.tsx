// Hash router with "Back = one step" (docs/ARCHITECTURE.md, design/mockup/SCREENS.md "Behaviour the build must keep").
// Route: `#/<id>?k=v`. Every screen and every layer (dialog, card) is one history entry. Tab hops and task-to-task moves replace.
// A reload with no history (depth 0) goes ‹ to the screen's parent.
import { useCallback, useEffect, useSyncExternalStore } from 'react';

export interface RouteDef {
  parent?: string;
  /** A tab root: shows the bottom bar / rail / sidebar highlight. */
  tab?: boolean;
  /** A flow: no bottom bar, SessionBar or Back header, sticky Foot. */
  flow?: boolean;
}

export const ROUTES: Record<string, RouteDef> = {
  home: { tab: true },
  stats: { tab: true },
  library: { tab: true },
  record: { tab: true },
  diag: { parent: 'home', flow: true },
  summary: { parent: 'home', flow: true },
  'train-a': { parent: 'home', flow: true }, 'train-b': { parent: 'home', flow: true }, 'train-c': { parent: 'home', flow: true }, 'train-d': { parent: 'home', flow: true },
  'train-e': { parent: 'home', flow: true }, 'train-f': { parent: 'home', flow: true }, 'train-g': { parent: 'home', flow: true }, 'train-h': { parent: 'home', flow: true },
  weak: { parent: 'home' }, history: { parent: 'stats' }, construction: { parent: 'library' }, lab: { parent: 'record' }, ai: { parent: 'home' },
  backup: { parent: 'home' }, storage: { parent: 'home' }, settings: { parent: 'home' },
};

export interface Route {
  id: string;
  params: URLSearchParams;
  /** Open layer (dialog or card), part of the history. */
  layer: string | null;
}

export function parseHash(hash: string): Route {
  const h = hash.replace(/^#\/?/, '') || 'home';
  const [id = 'home', q = ''] = h.split('?');
  const params = new URLSearchParams(q);
  return { id: id in ROUTES ? id : 'home', params, layer: params.get('l') };
}

const depth = (): number => (history.state && typeof history.state.d === 'number' ? history.state.d : 0);
const emit = () => window.dispatchEvent(new Event('et-nav'));

function urlFor(to: string) {
  return `${location.pathname}${location.search}#/${to.replace(/^#?\/?/, '')}`;
}

/** Push (default) or replace. `to` is `id` or `id?k=v`. */
export function navigate(to: string, opts: { replace?: boolean } = {}) {
  if (opts.replace) history.replaceState({ d: depth() }, '', urlFor(to));
  else history.pushState({ d: depth() + 1 }, '', urlFor(to));
  emit();
}

export const toHref = (id: string, params?: Record<string, string>) => {
  const q = params && Object.keys(params).length ? `?${new URLSearchParams(params)}` : '';
  return `${id}${q}`;
};

/** Back = one step: browser history when we pushed, else the screen's parent. */
export function back() {
  if (depth() > 0) { history.back(); return; }
  const r = parseHash(location.hash);
  if (r.layer) { const p = new URLSearchParams(r.params); p.delete('l'); navigate(toHref(r.id, Object.fromEntries(p)), { replace: true }); return; }
  navigate(ROUTES[r.id]?.parent ?? 'home', { replace: true });
}

/** Open a layer on top of the current screen (one history entry). */
export function openLayer(name: string) {
  const r = parseHash(location.hash);
  const p = new URLSearchParams(r.params); p.set('l', name);
  navigate(toHref(r.id, Object.fromEntries(p)));
}

// ---- back guard: Back with an unchecked answer asks first --------------------------------------------------------

let onBlock: (() => void) | null = null;
let lastUrl = location.href;
let lastState: unknown = history.state;
const hashOf = (url: string) => url.slice(url.indexOf('#') < 0 ? url.length : url.indexOf('#'));
addEventListener('popstate', () => {
  // leaving an entry that has a layer open (the dialog itself) is a normal step
  if (onBlock && !parseHash(hashOf(lastUrl)).layer) {
    // undo the step: put the entry we just left back on top, then let the guard show its dialog
    history.pushState(lastState, '', lastUrl);
    onBlock();
    return;
  }
  lastUrl = location.href;
  lastState = history.state;
});
// pushes and replaces made by navigate() move "the entry we are on"
addEventListener('et-nav', () => { lastUrl = location.href; lastState = history.state; });

/** While `active`, a Back step off the screen is cancelled and `block` runs instead (it should open a layer). */
export function useBackGuard(active: boolean, block: () => void) {
  useEffect(() => {
    if (!active) return;
    onBlock = block;
    return () => { if (onBlock === block) onBlock = null; };
  }, [active, block]);
}

// ---- hooks -------------------------------------------------------------------------------------------------------

const subscribe = (cb: () => void) => {
  addEventListener('et-nav', cb);
  addEventListener('popstate', cb);
  return () => { removeEventListener('et-nav', cb); removeEventListener('popstate', cb); };
};
const snapshot = () => location.hash;

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, snapshot, () => '');
  return parseHash(hash);
}

export function useNav() {
  return {
    go: useCallback((to: string, replace = false) => navigate(to, { replace }), []),
    back: useCallback(() => back(), []),
    layer: useCallback((n: string) => openLayer(n), []),
  };
}

/** The tab a nested page belongs to: walk up the parents. */
export function tabOf(id: string): string {
  let k: string | undefined = id;
  for (let n = 0; k && n < 6; n++) {
    if (ROUTES[k]?.tab) return k;
    k = ROUTES[k]?.parent;
  }
  return '';
}
