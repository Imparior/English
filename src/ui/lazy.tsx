// Lazy screens: heavy screens load their own chunk on first visit. The shell (App) stays small.
import { type ComponentType, lazy } from 'react';

export function lazyScreen<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  return lazy(() => load().then((m) => ({ default: m[name] })));
}
