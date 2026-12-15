// Service worker update: ONE registration for the whole app (L2). `UpdateProvider` sits at the app root and owns the timer and the listener;
// the banner on every screen only reads the context. Tap = activate the waiting worker and reload (registerType 'prompt').
import { type ReactNode, createContext, useContext, useMemo } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

const HOUR = 60 * 60 * 1000;

export interface UpdateState { needRefresh: boolean; update(): void }
const Ctx = createContext<UpdateState>({ needRefresh: false, update: () => undefined });

export function UpdateProvider({ children }: { children: ReactNode }) {
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW({
    immediate: true,
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      // look for a newer version every hour and whenever the app comes back to the foreground (registered once, with the provider)
      setInterval(() => void reg.update().catch(() => undefined), HOUR);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void reg.update().catch(() => undefined); });
    },
  });
  const value = useMemo<UpdateState>(() => ({ needRefresh, update: () => void updateServiceWorker(true) }), [needRefresh, updateServiceWorker]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useUpdate = (): UpdateState => useContext(Ctx);
