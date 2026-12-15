// App data: content index, settings, learner state, attempt log, sessions, diagnostic. Loaded once from IndexedDB; every change is
// written first (one transaction) and then mirrored in memory.
import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { type Attempt, type ContentIndex, type LearnerState, emptyLearner, indexContent, mulberry32 } from '../engine';
import { type DiagnosticRecord, type Settings, type StoredSession, DB_STALE_EVENT, DEFAULT_SETTINGS, repos } from '../storage';
import { CrashScreen } from './ErrorBoundary';
import { abandon as abandonSession, startSession } from '../session';
import { deviceEnglishVoice } from '../voice';
import { applyMotion, applyTheme } from './theme';

export interface AppData {
  content: ContentIndex;
  settings: Settings;
  learner: LearnerState;
  attempts: Attempt[];
  sessions: StoredSession[];
  diagnostic: DiagnosticRecord | undefined;
  active: StoredSession | undefined;
  patchSettings(p: Partial<Settings>): Promise<void>;
  /** Plan and save a new session (an unfinished one becomes abandoned). */
  beginSession(minutes: Settings['defaultMinutes']): Promise<StoredSession>;
  /** After every task: save attempt + learner + session atomically, then mirror in memory. */
  commitTask(o: { attempt?: Attempt; learner: LearnerState; session: StoredSession }): Promise<void>;
  saveSession(s: StoredSession): Promise<void>;
  /** `attempt`: the typed answer of this probe as an attempt (phase 'diagnostic'), written with the partial record in one transaction. */
  saveDiagnostic(rec: DiagnosticRecord, learner?: LearnerState, attempt?: Attempt): Promise<void>;
  abandonActive(): Promise<void>;
  /** After an AI report was applied (or undone): write the changed attempt rows and the learner delta, then mirror both in memory. */
  replaceLog(o: { changed: Attempt[]; attempts: Attempt[]; learner: LearnerState }): Promise<void>;
}

const Ctx = createContext<AppData | null>(null);
export const useApp = (): AppData => {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside AppDataProvider');
  return v;
};

// The authored pack is a big JSON: loaded as its own chunk (dynamic import) together with the stores, so the app shell stays small.
const EMPTY = indexContent({ constructions: [], examples: [], transforms: [], questions: [], topics: [] });

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [content, setContent] = useState<ContentIndex>(EMPTY);
  const [error, setError] = useState('');
  // another tab opened a newer version of the database: this tab's connection was closed, a reload reopens it (L3)
  const [stale, setStale] = useState(false);
  useEffect(() => {
    const on = () => setStale(true);
    window.addEventListener(DB_STALE_EVENT, on);
    return () => window.removeEventListener(DB_STALE_EVENT, on);
  }, []);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [learner, setLearner] = useState<LearnerState>(emptyLearner());
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [sessions, setSessions] = useState<StoredSession[]>([]);
  const [diagnostic, setDiagnostic] = useState<DiagnosticRecord | undefined>();
  // latest values for the actions (they are called from event handlers after awaits)
  const live = useRef({ learner, sessions });
  live.current = { learner, sessions };

  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const [s, l, a, ss, d, data] = await Promise.all([repos.settings.get(), repos.learner.load(), repos.attempts.all(), repos.sessions.all(), repos.diagnostic.get(), import('../content/data')]);
        if (off) return;
        setContent(indexContent(data.pack));
        setSettings(s); setLearner(l); setAttempts(a); setSessions(ss); setDiagnostic(d);
        applyTheme(s.theme); applyMotion(s.reduceMotion);
        void navigator.storage?.persist?.();
        setReady(true);
      } catch (e) {
        setError(String(e));
      }
    })();
    return () => { off = true; };
  }, []);

  const upsertSession = useCallback((s: StoredSession) => setSessions((xs) => [s, ...xs.filter((x) => x.id !== s.id)].sort((a, b) => b.startedAt - a.startedAt)), []);

  const value = useMemo<AppData>(() => ({
    content, settings, learner, attempts, sessions, diagnostic, active: sessions.find((s) => s.status === 'active'),
    async patchSettings(p) {
      const next = await repos.settings.patch(p);
      setSettings(next);
      if (p.theme) applyTheme(p.theme);
      if (p.reduceMotion !== undefined) applyMotion(p.reduceMotion);
    },
    async beginSession(minutes) {
      const now = Date.now();
      const old = live.current.sessions.find((s) => s.status === 'active');
      if (old) { const a = abandonSession(old, now); await repos.sessions.put(a); upsertSession(a); }
      const s = startSession({ content, learner: live.current.learner, minutes, now, rnd: mulberry32(now), caps: { listening: deviceEnglishVoice() !== 'no' } });
      await repos.sessions.put(s);
      upsertSession(s);
      return s;
    },
    async commitTask({ attempt, learner: next, session }) {
      await repos.commitTask({ ...(attempt ? { attempt } : {}), prev: live.current.learner, next, session });
      live.current = { ...live.current, learner: next };
      setLearner(next);
      if (attempt) setAttempts((xs) => [...xs, attempt]);
      upsertSession(session);
    },
    async saveSession(s) { await repos.sessions.put(s); upsertSession(s); },
    async saveDiagnostic(rec, next, attempt) {
      if (next) { await repos.diagnostic.save(rec, live.current.learner, next); live.current = { ...live.current, learner: next }; setLearner(next); }
      else await repos.diagnostic.savePartial(rec, attempt);
      if (attempt) setAttempts((xs) => [...xs.filter((x) => x.id !== attempt.id), attempt]);
      setDiagnostic(rec);
    },
    async replaceLog({ changed, attempts: all, learner: next }) {
      await repos.commitReview({ changed, prev: live.current.learner, next });
      live.current = { ...live.current, learner: next };
      setLearner(next); setAttempts(all);
    },
    async abandonActive() {
      const old = live.current.sessions.find((s) => s.status === 'active');
      if (!old) return;
      const a = abandonSession(old, Date.now());
      await repos.sessions.put(a); upsertSession(a);
    },
  }), [content, settings, learner, attempts, sessions, diagnostic, upsertSession]);

  if (error) return <CrashScreen message={`Не удалось открыть хранилище: ${error}`} />;
  if (!ready) return <div className="boot">Загрузка…</div>;
  return (
    <Ctx.Provider value={value}>
      {stale && (
        <button type="button" className="upd" role="alert" data-testid="db-stale" onClick={() => location.reload()}>
          <i className="dot" />Приложение обновилось в другой вкладке. Перезагрузи страницу, чтобы продолжить<span className="go">Перезагрузить</span>
        </button>
      )}
      {children}
    </Ctx.Provider>
  );
}
