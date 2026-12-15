import { useEffect, useState } from 'react';

/** True when the app's own width (the `#app` box, not the window) is at least 600 px: list | detail layouts show both panes. */
export function useSplit(): boolean {
  const [split, setSplit] = useState(() => (document.getElementById('app')?.clientWidth ?? window.innerWidth) >= 600);
  useEffect(() => {
    const el = document.getElementById('app');
    if (!el) return;
    const set = () => setSplit(el.clientWidth >= 600);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return split;
}
