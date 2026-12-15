// App-root error boundary (M1/M5): a render error must not leave a white page with the learner's log hidden behind it.
// The crash screen shows what happened in Russian, offers "Скачать резервную копию" (reads IndexedDB itself, no app context) and a reload.
import { Component, type ErrorInfo, type ReactNode, useState } from 'react';
import { downloadBackupFile } from './backup-file';

export function CrashScreen({ message, onReload = () => location.reload() }: { message: string; onReload?: () => void }) {
  const [state, setState] = useState<{ kind: 'idle' | 'busy' | 'ok' | 'err'; text?: string }>({ kind: 'idle' });
  async function exportBackup() {
    setState({ kind: 'busy' });
    try { setState({ kind: 'ok', text: await downloadBackupFile() }); } catch (e) { setState({ kind: 'err', text: e instanceof Error ? e.message : String(e) }); }
  }
  return (
    <div className="boot" role="alert" data-testid="crash" style={{ padding: 24, textAlign: 'center', alignContent: 'center', gap: 12 }}>
      <div>
        <p style={{ fontWeight: 600, fontSize: 18, color: 'var(--c3-ink)' }}>Что-то пошло не так</p>
        <p>Ответы и прогресс лежат в хранилище устройства. Сохрани резервную копию, потом перезагрузи страницу.</p>
        <p className="meta" data-testid="crash-message" style={{ wordBreak: 'break-word' }}>{message}</p>
        {state.kind === 'ok' && <p data-testid="crash-saved">Файл {state.text} скачан.</p>}
        {state.kind === 'err' && <p data-testid="crash-export-error">Не удалось сохранить копию: {state.text}</p>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap', marginTop: 12 }}>
          <button type="button" className="btn" data-testid="crash-export" disabled={state.kind === 'busy'} onClick={() => void exportBackup()}>Скачать резервную копию</button>
          <button type="button" className="btn p" data-testid="crash-reload" onClick={onReload}>Перезагрузить</button>
        </div>
      </div>
    </div>
  );
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: unknown): { error: Error } { return { error: error instanceof Error ? error : new Error(String(error)) }; }
  override componentDidCatch(error: Error, info: ErrorInfo) { console.error('crash', error, info.componentStack); }
  override render() { return this.state.error ? <CrashScreen message={this.state.error.message || String(this.state.error)} /> : this.props.children; }
}
