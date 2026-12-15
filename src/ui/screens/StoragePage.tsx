// Хранилище: usage by part (recordings, progress and history), protection from browser cleanup, old recordings cleanup with undo.
import { useCallback, useEffect, useState } from 'react';
import { plural, shortDate } from '../../session';
import { type RecordingRow, buildBackup, deleteRecording, lastBackupAt, listRecordings, readStores, repos, requestPersistence, saveRecording, serializeBackup, storageUsage } from '../../storage';
import { Block, BlockBody, Board, Button, Row, Rows, TopBack, useToast } from '../components';
import { useNav } from '../router';
import { mb } from './bytes';
import { AppScreen } from './frame';

const OLD_DAYS = 90;

export function StoragePage() {
  const { go, back } = useNav();
  const toast = useToast();
  const [u, setU] = useState({ usage: 0, quota: 0, persisted: false });
  const [recs, setRecs] = useState<RecordingRow[]>([]);
  const [progressBytes, setProgressBytes] = useState(0);
  const [last, setLast] = useState<number | null>(null);
  const [cleaned, setCleaned] = useState(false);
  const load = useCallback(async () => {
    setU(await storageUsage());
    setRecs(await listRecordings());
    setProgressBytes(serializeBackup(buildBackup(await readStores(repos.backend), 0)).length);
    setLast(await lastBackupAt(repos.backend));
  }, []);
  useEffect(() => { void load(); }, [load]);

  const recBytes = recs.reduce((s, r) => s + r.size, 0);
  const old = recs.filter((r) => r.ts < Date.now() - OLD_DAYS * 86_400_000);
  const oldBytes = old.reduce((s, r) => s + r.size, 0);
  const total = Math.max(u.usage, recBytes + progressBytes);
  const parts = [['Записи голоса', recBytes, 'var(--c3-chart)'], ['Прогресс и история', progressBytes, 'var(--c3-acc-fill)']] as const;
  const w = (v: number) => `${Math.max(1.5, u.quota ? (v / u.quota) * 100 : (v / Math.max(1, total)) * 100)}%`;

  async function protect() {
    if (u.persisted) { toast('Защита включена. Снять её можно в настройках браузера.'); return; }
    const ok = await requestPersistence();
    await load();
    toast(ok ? 'Защита от очистки включена' : 'Браузер пока не дал защиту: она включится, когда приложением будут пользоваться чаще.');
  }
  async function clean() {
    const rows = old;
    for (const r of rows) await deleteRecording(r.id);
    setCleaned(true);
    await load();
    toast(`${rows.length} ${plural(rows.length, 'запись удалена', 'записи удалены', 'записей удалено')}`, async () => { for (const r of rows) await saveRecording(r); setCleaned(false); await load(); });
  }

  return (
    <AppScreen top={<TopBack title="Хранилище" onBack={back} />} state={cleaned ? 'clean' : u.persisted ? 'normal' : 'unprotected'}>
      <Board>
        <Block head={`ЗАНЯТО · ${mb(total)}${u.quota ? ` ИЗ ${mb(u.quota)}` : ''}`.toUpperCase()}>
          <BlockBody tight><div className="usage" role="img" aria-label="Занятое место по частям">{parts.map(([t, v, c]) => <i key={t} style={{ width: w(v), background: c }} />)}</div></BlockBody>
          <Rows>
            {parts.map(([t, v, c]) => (
              <Row key={t} dense lead={<i className="dot" style={{ background: c, width: 10, height: 10 }} />} title={t} value={mb(v)} testId="usage-row" />
            ))}
          </Rows>
        </Block>
        <Block head="ЗАЩИТА ОТ ОЧИСТКИ">
          <Rows>
            <Row title="Не удалять данные браузером" sub={u.persisted ? 'Включено' : 'Выключено: браузер может стереть всё при нехватке места'} sw={u.persisted} testId="persist" onClick={() => void protect()} />
          </Rows>
        </Block>
        <Block head="ОЧИСТКА">
          <Rows>
            <Row title={`Записи старше ${OLD_DAYS} дней`} sub={old.length ? `${old.length} ${plural(old.length, 'запись', 'записи', 'записей')} · ${mb(oldBytes)}` : 'Таких записей нет'}
              right={old.length ? <Button kind="d" size="s" data-testid="clean-old" onClick={() => void clean()}>Удалить</Button> : undefined} />
          </Rows>
        </Block>
        <Block>
          <Rows><Row lead="archive" title="Резервная копия" sub={last ? `Последняя: ${shortDate(last)}` : 'Копий ещё не было'} onClick={() => go('backup')} /></Rows>
        </Block>
      </Board>
    </AppScreen>
  );
}
