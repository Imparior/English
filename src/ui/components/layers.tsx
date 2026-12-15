// Shared components, part 4: layers. Card (sheet / right half / centred), Dialog, Toast. A layer is one history entry:
// Back, Escape and a tap on the dim close it (the caller passes `onClose` = router back()).
import { type ReactNode, createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { IconButton, cx } from './atoms';

export function Dim({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose]);
  return <div className="dim" onClick={onClose} />;
}

export function Card({ title, onClose, children, foot, headRight }: { title: string; onClose: () => void; children: ReactNode; foot?: ReactNode; headRight?: ReactNode }) {
  return (
    <>
      <Dim onClose={onClose} />
      <div className="card" role="dialog" aria-label={title}>
        <div className="grab" />
        <div className="ch"><h2>{title}</h2>{headRight}<IconButton name="close" label="Закрыть" onClick={onClose} /></div>
        <div className="cb">{children}</div>
        {foot && <div className="cf">{foot}</div>}
      </div>
    </>
  );
}

export function Dialog({ title, onClose, children, foot }: { title: string; onClose: () => void; children: ReactNode; foot: ReactNode }) {
  return (
    <>
      <Dim onClose={onClose} />
      <div className={cx('card', 'dialog')} role="dialog" aria-label={title}>
        <div className="ch"><h2>{title}</h2></div>
        <div className="cb">{children}</div>
        <div className="cf">{foot}</div>
      </div>
    </>
  );
}

// ---- Toast: what happened + «Отменить» -----------------------------------------------------------------------------------------------
interface ToastState { text: string; undo?: () => void; key: number }
const ToastCtx = createContext<(text: string, undo?: () => void) => void>(() => undefined);
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<ToastState | null>(null);
  const timer = useRef<number>(0);
  const show = useCallback((text: string, undo?: () => void) => {
    window.clearTimeout(timer.current);
    setT({ text, undo, key: Date.now() });
    timer.current = window.setTimeout(() => setT(null), 4000);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {t && (
        <div className="toast" role="status" key={t.key}>
          <span>{t.text}</span>
          {t.undo && <button type="button" className="btn q" onClick={() => { t.undo?.(); setT(null); }}>Отменить</button>}
        </div>
      )}
    </ToastCtx.Provider>
  );
}
