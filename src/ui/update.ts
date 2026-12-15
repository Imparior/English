// Service worker update: the banner shows when a new version is waiting; tap = activate and reload (registerType 'prompt').
import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

const HOUR = 60 * 60 * 1000;

export function useUpdate() {
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW({
    immediate: true,
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      // look for a newer version every hour and whenever the app comes back to the foreground
      setInterval(() => void reg.update().catch(() => undefined), HOUR);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void reg.update().catch(() => undefined); });
    },
  });
  useEffect(() => undefined, []);
  return { needRefresh, update: () => void updateServiceWorker(true) };
}
