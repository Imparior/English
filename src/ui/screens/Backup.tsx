// Резервная копия: export all data (without audio) as one JSON file; import with a preview, then merge (adds, never deletes) or replace (confirmed).
import { useEffect, useRef, useState } from 'react';
import { clock, plural, shortDate } from '../../session';
import {
  type BackupFile, type ImportMode, type ImportPreview, type ParseErrorCode, applyImport, backupFileName, buildBackup, lastBackupAt, markBackup, parseBackup, previewImport,
  readStores, repos, serializeBackup,
} from '../../storage';
import { Block, BlockBody, Board, Button, Buttons, Dialog, Hint, Icon, Row, Rows, Segmented, TopBack, Verdict, useToast } from '../components';
import { back, useNav, useRoute } from '../router';
import { AppScreen } from './frame';

const DONE_KEY = 'et-import-done';
const kb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1).replace('.', ',')} МБ` : `${Math.max(1, Math.round(n / 1024))} КБ`);
const when = (ts: number) => `${shortDate(ts)}, ${clock(ts)}`;

const ERROR_RU: Record<ParseErrorCode, string> = {
  size: 'Файл слишком большой для резервной копии.',
  json: 'Файл не читается: это не JSON.',
  format: 'Это не резервная копия English Trainer.',
  newer: 'Копия сделана более новой версией приложения. Обнови приложение и попробуй снова.',
  empty: 'В файле нет данных для импорта.',
};

interface Loaded { name: string; file: BackupFile; dropped: number; preview: ImportPreview; localAttempts: number }
interface Done { mode: ImportMode; added: number; updated: number; attempts: number }

export function Backup() {
  const route = useRoute();
  const { back: goBack, layer } = useNav();
  const toast = useToast();
  const [last, setLast] = useState<number | null>(null);
  const [size, setSize] = useState<number | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [mode, setMode] = useState<ImportMode>('merge');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const done: Done | null = (() => { if (route.params.get('s') !== 'done') return null; try { return JSON.parse(sessionStorage.getItem(DONE_KEY) ?? 'null') as Done | null; } catch { return null; } })();

  useEffect(() => {
    void lastBackupAt(repos.backend).then(setLast);
    void readStores(repos.backend).then((s) => setSize(serializeBackup(buildBackup(s, 0)).length));
  }, []);

  async function download() {
    const now = Date.now();
    const text = serializeBackup(buildBackup(await readStores(repos.backend), now));
    const name = backupFileName(now);
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    await markBackup(repos.backend, now);
    setLast(now);
    toast(`Файл ${name} скачан`);
  }

  async function pick(f: File | undefined) {
    if (!f) return;
    setError(null); setLoaded(null);
    const parsed = parseBackup(await f.text());
    if (!parsed.ok) { setError(ERROR_RU[parsed.code]); return; }
    const local = await readStores(repos.backend);
    setLoaded({
      name: f.name, file: parsed.file, dropped: Object.values(parsed.dropped).reduce((a, b) => a + b, 0),
      preview: previewImport(local, parsed.file), localAttempts: local.attempts.length,
    });
    setMode('merge');
  }

  async function run() {
    if (!loaded) return;
    setBusy(true);
    try {
      await applyImport(repos.backend, loaded.file, mode);
      const p = loaded.preview;
      sessionStorage.setItem(DONE_KEY, JSON.stringify({ mode, added: p.total.added, updated: p.total.updated, attempts: loaded.file.stores.attempts.length } satisfies Done));
      // the app data was read once at start: reload so every screen sees the imported data
      history.replaceState({ d: 0 }, '', `${location.pathname}${location.search}#/backup?s=done`);
      location.reload();
    } catch (e) {
      setBusy(false);
      setError(`Не удалось импортировать: ${String(e)}`);
      if (route.layer) back();
    }
  }

  const confirming = route.layer === 'confirm';
  const p = loaded?.preview;
  const state = done ? 'done' : loaded ? 'preview' : 'idle';

  const rows = p && loaded ? (
    [
      ['Попытки', 'attempts'], ['Сессии', 'sessions'], ['Прогресс конструкций', 'progress'], ['Расписание повторений', 'skills'],
    ] as const
  ).map(([title, k]) => {
    const r = p[k];
    const bits = [`новых ${r.added}`, r.updated ? `обновится ${r.updated}` : ''].filter(Boolean).join(' · ');
    return <Row key={k} dense title={title} value={r.inFile} valueSub={bits} testId={`imp-${k}`} />;
  }) : null;

  return (
    <AppScreen top={<TopBack title="Резервная копия" onBack={goBack} />} state={state}
      layers={confirming && loaded ? (
        <Dialog title="Заменить все данные?" onClose={back}
          foot={<><Button onClick={back}>Отмена</Button><Button kind="d" data-testid="confirm-replace" disabled={busy} onClick={() => void run()}>Заменить</Button></>}>
          <p className="sec">Сейчас на устройстве {loaded.localAttempts} {plural(loaded.localAttempts, 'попытка', 'попытки', 'попыток')}. Всё, чего нет в файле, будет стёрто. Записи голоса останутся. Если не уверен, сначала скачай копию.</p>
        </Dialog>
      ) : undefined}>
      <Board>
        <Block head="ЭКСПОРТ">
          <BlockBody tight>
            <p className="sec" data-testid="last-backup">{last ? `Последняя копия: ${when(last)}.` : 'Копий ещё не было.'} Копия хранится только в твоих файлах.</p>
            <p className="meta">Попытки с ответами, сессии, прогресс и настройки{size ? ` · ${kb(size)}` : ''}. Звук записей в файл не входит: он остаётся в браузере (отдельный архив с аудио будет позже).</p>
            <Buttons><Button kind="p" icon="download" data-testid="export" onClick={() => void download()}>Скачать копию</Button></Buttons>
          </BlockBody>
        </Block>
        {!loaded && !done && (
          <Block head="ИМПОРТ">
            <BlockBody tight>
              {error && <Hint icon="warn"><span data-testid="import-error">{error}</span></Hint>}
              <label className="drop" data-testid="drop"><Icon name="upload" /><span>Выбери файл копии (.json)</span>
                <input ref={input} type="file" accept=".json,application/json" hidden data-testid="import-file" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
            </BlockBody>
          </Block>
        )}
        {loaded && p && !done && (
          <Block head={`ИМПОРТ · ${loaded.name.toUpperCase()}`}>
            <Rows>{rows}
              <Row dense title="Записи голоса" value={p.recordings.inFile} valueSub="только описания, без звука" testId="imp-recordings" />
            </Rows>
            <BlockBody>
              {loaded.dropped > 0 && <Hint icon="warn"><span data-testid="dropped">Пропущено повреждённых записей: {loaded.dropped}.</span></Hint>}
              <Segmented items={[{ value: 'merge', label: 'Объединить' }, { value: 'replace', label: 'Заменить всё' }]} value={mode} onChange={setMode} label="Как импортировать" name="mergemode" />
              <p className="meta">{mode === 'merge'
                ? 'Объединить: добавит новое и возьмёт более свежую версию, ничего не удалит.'
                : 'Заменить: сотрёт данные на устройстве и оставит только то, что в файле. Записи голоса не трогает.'}</p>
              {error && <Hint icon="warn"><span data-testid="import-error">{error}</span></Hint>}
              <Buttons>
                <Button onClick={() => { setLoaded(null); setError(null); }}>Отмена</Button>
                {mode === 'merge'
                  ? <Button kind="p" data-testid="do-import" disabled={busy} onClick={() => void run()}>Объединить</Button>
                  : <Button kind="d" data-testid="do-import" disabled={busy} onClick={() => layer('confirm')}>Заменить всё</Button>}
              </Buttons>
            </BlockBody>
          </Block>
        )}
        {done && (
          <Block head="ИМПОРТ · ГОТОВО">
            <BlockBody tight>
              <Verdict kind="ok" icon="check"><span data-testid="import-done">{done.mode === 'replace' ? 'Данные заменены' : 'Импортировано'} · {done.added} {plural(done.added, 'новая запись', 'новые записи', 'новых записей')}{done.updated ? `, обновлено ${done.updated}` : ''}</span></Verdict>
              <p className="meta">Попыток в файле: {done.attempts}.</p>
            </BlockBody>
          </Block>
        )}
      </Board>
    </AppScreen>
  );
}
