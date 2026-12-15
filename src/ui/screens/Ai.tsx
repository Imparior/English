// Практика с ChatGPT (`ai`): tab «Промпт» (answer review prompt, voice practice prompt, recordings pack, stats JSON) and tab «Импорт отчёта»
// (paste the chatbot's reply -> check -> preview -> apply). The Manual provider: the learner carries text between the app and the chatbot; nothing is sent.
import { useEffect, useMemo, useState } from 'react';
import {
  PRACTICE_TOPICS, REVIEW_BATCH, buildAnswerReviewPrompt, buildRecordingReviewPrompt, buildVoicePracticePrompt, manualProvider, type PracticeTopic,
} from '../../ai';
import { dueStates, isWeak, weakness } from '../../engine';
import { plural } from '../../session';
import { type RecordingRow, listRecordings } from '../../storage';
import { aggregate, buildReviewQueue, exportJSON } from '../../stats';
import { buildRecordingsPack, recordingFileName } from '../../voice';
import { useApp } from '../app-data';
import { Block, BlockBody, Board, Button, Buttons, Capsule, CodeBox, FactTiles, Row, Rows, Segmented, TopBack, useToast } from '../components';
import { navigate, useNav, useRoute } from '../router';
import { copyText, downloadBlob, downloadRecording, shareRecordings, shareText } from '../voice/files';
import { kb, mmss } from '../voice/format';
import { AiImport, type ImportPhase } from './AiImport';
import { AppScreen } from './frame';

const MODE_RU: Record<string, string> = { F: 'Шэдоуинг', G: 'Быстрый ответ', H: 'Свободная речь', D: 'Диагностика' };
const whenOf = (ts: number) => new Date(ts).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const stampDay = (ts: number) => new Date(ts).toISOString().slice(0, 10);

export function AiScreen() {
  const route = useRoute();
  const { back } = useNav();
  const tab = route.params.get('s') === 'import' ? 'import' : 'export';
  const [phase, setPhase] = useState<ImportPhase>('import');
  const state = tab === 'export' ? 'export' : phase;
  const tabs = (
    <div className="tools">
      <Capsule items={[{ value: 'export', label: 'Промпт' }, { value: 'import', label: 'Импорт отчёта' }]} value={tab} name="ai" onChange={(v) => navigate(`ai?s=${v}`, { replace: true })} />
    </div>
  );
  return (
    <AppScreen top={<TopBack title="Практика с ChatGPT" onBack={back} />} state={state}>
      {tabs}
      {tab === 'export' ? <AiExport /> : <AiImport onPhase={setPhase} />}
    </AppScreen>
  );
}

function AiExport() {
  const app = useApp();
  const toast = useToast();
  const [topic, setTopic] = useState<PracticeTopic>('weak');
  const [rows, setRows] = useState<RecordingRow[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<'queue' | 'session' | 'all'>('queue');
  const [busy, setBusy] = useState(false);
  const now = Date.now();

  useEffect(() => {
    void listRecordings().then((r) => { setRows(r); setPicked(new Set(r.filter((x) => x.queued && !x.aiReport).map((x) => x.id))); });
  }, []);

  const patterns = useMemo(() => Object.fromEntries(app.content.constructions.map((c) => [c.id, c.pattern])), [app.content]);
  const queue = useMemo(() => buildReviewQueue(app.attempts), [app.attempts]);
  const batch = useMemo(() => queue.slice(0, REVIEW_BATCH), [queue]);
  const reviewPrompt = useMemo(() => buildAnswerReviewPrompt(batch), [batch]);
  const ver = useMemo(() => aggregate(app.attempts, { now }).indicators.verification, [app.attempts]); // eslint-disable-line react-hooks/exhaustive-deps

  const practice = useMemo(() => {
    const ids = topic === 'weak'
      ? Object.values(app.learner.progress).filter(isWeak).sort((a, b) => weakness(b) - weakness(a)).map((p) => p.constructionId)
      : topic === 'due'
        ? [...new Set(dueStates(app.learner.skills, now).map((s) => s.constructionId))]
        : Object.values(app.learner.progress).filter((p) => p.level < 8).map((p) => p.constructionId);
    const cs = ids.slice(0, 3).flatMap((id) => { const c = app.content.byId.get(id); return c ? [{ id, pattern: c.pattern, meaningRu: c.meaningRu, ...(c.ruPitfall ? { pitfall: c.ruPitfall } : {}) }] : []; });
    return { constructions: cs, text: buildVoicePracticePrompt({ topic, constructions: cs }) };
  }, [topic, app.learner, app.content]); // eslint-disable-line react-hooks/exhaustive-deps

  // Manual provider: the prompt is handed over to the learner (copy / share); the reply comes back through the import tab
  const [steps, setSteps] = useState<string[]>([]);
  useEffect(() => { void manualProvider.submit({ task: 'answer-review', prompt: reviewPrompt, refs: batch.map((b) => b.id) }).then((r) => setSteps(r.status === 'handoff' ? r.steps : [])); }, [reviewPrompt, batch]);
  const copy = async (text: string, what: string) => toast((await copyText(text)) ? `${what} скопирован` : 'Не удалось скопировать: выдели текст и скопируй вручную');
  const share = async (text: string, title: string) => { if (!(await shareText(text, title))) await copy(text, 'Промпт'); };

  const lastSession = useMemo(() => app.sessions.find((s) => rows.some((r) => r.sessionId === s.id))?.id, [app.sessions, rows]);
  const choose = (f: typeof filter) => {
    setFilter(f);
    setPicked(new Set(rows.filter((r) => (f === 'queue' ? r.queued && !r.aiReport : f === 'session' ? r.sessionId === lastSession : true)).map((r) => r.id)));
  };
  const chosen = rows.filter((r) => picked.has(r.id));
  const size = chosen.reduce((n, r) => n + r.size, 0);

  async function pack() {
    if (!chosen.length || busy) return;
    setBusy(true);
    try {
      const items = await Promise.all(chosen.map(async (meta) => ({ meta: (({ blob: _b, ...m }) => m)(meta), bytes: new Uint8Array(await meta.blob.arrayBuffer()) })));
      const cids = [...new Set(chosen.flatMap((r) => r.constructionIds ?? []))];
      const readme = buildRecordingReviewPrompt({
        recordings: chosen.map((r) => ({ id: r.id, file: `audio/${recordingFileName(r)}`, ...(r.mode ? { mode: r.mode } : {}), note: 'prompts/' })),
        constructions: cids.flatMap((id) => { const c = app.content.byId.get(id); return c ? [{ id, pattern: c.pattern, meaningRu: c.meaningRu }] : []; }),
      });
      const bytes = buildRecordingsPack(items, { now: Date.now(), readme, patterns, appVersion: __APP_VERSION__ });
      downloadBlob(`english-recordings-${stampDay(Date.now())}.zip`, new Blob([bytes as BlobPart], { type: 'application/zip' }));
      toast(`Архив скачан · ${chosen.length} ${plural(chosen.length, 'запись', 'записи', 'записей')}`);
    } finally { setBusy(false); }
  }

  const statsDoc = (reviewQueueOnly: boolean) => exportJSON({
    attempts: app.attempts, progress: app.learner.progress, skills: app.learner.skills, constructions: app.content.constructions.map((c) => ({ id: c.id, pattern: c.pattern, unit: c.unit })),
    now: Date.now(), appVersion: __APP_VERSION__, reviewQueueOnly,
  });
  const dlStats = (queueOnly: boolean) => { const t = statsDoc(queueOnly); downloadBlob(`english-${queueOnly ? 'review-queue' : 'stats'}-${stampDay(Date.now())}.json`, new Blob([t], { type: 'application/json' })); toast('Файл скачан'); };

  return (
    <Board>
      <Block head="ПРОВЕРКА ОТВЕТОВ">
        <BlockBody tight>
          <FactTiles items={[{ value: queue.length, label: 'ждут проверки', acc: queue.length > 0 }, { value: ver.aiVerified, label: 'проверено ИИ' }, { value: ver.templateOrSelf, label: 'без ИИ' }]} />
          {queue.length === 0
            ? <p className="sec" data-testid="review-empty">Нет сохранённых ответов без проверки. Ответы, которые ты печатаешь в заданиях, попадают сюда сами.</p>
            : (
              <>
                <p className="sec" data-testid="review-count">В промпте {Math.min(REVIEW_BATCH, queue.length)} {plural(Math.min(REVIEW_BATCH, queue.length), 'ответ', 'ответа', 'ответов')}{queue.length > REVIEW_BATCH ? ` из ${queue.length}: за раз не больше ${REVIEW_BATCH}, остальные в следующий раз` : ''}. Сначала те, что не совпали с шаблоном. Скопируй промпт в ChatGPT или Claude, ответ вставь на вкладке «Импорт отчёта».</p>
                <CodeBox testId="review-prompt">{reviewPrompt}</CodeBox>
                <Buttons>
                  <Button icon="share" data-testid="share-review" onClick={() => void share(reviewPrompt, 'Проверка ответов')}>Поделиться</Button>
                  <Button kind="p" icon="copy" data-testid="copy-review" onClick={() => void copy(reviewPrompt, 'Промпт')}>Копировать</Button>
                </Buttons>
                {steps.length > 0 && <p className="meta" data-testid="review-steps">{steps.map((t, i) => `${i + 1}. ${t}`).join(' · ')}</p>}
                <Button kind="q" size="m" data-testid="to-import" onClick={() => navigate('ai?s=import', { replace: true })}>Ответ получен: импортировать</Button>
              </>
            )}
        </BlockBody>
      </Block>

      <Block head="ГОЛОСОВАЯ ПРАКТИКА">
        <BlockBody tight>
          <p className="sec">Скопируй промпт в голосовой режим ChatGPT. В конце он вернёт отчёт: импортируй его здесь.</p>
          <Segmented items={PRACTICE_TOPICS.map((t) => ({ value: t.value, label: t.label }))} value={topic} onChange={setTopic} label="Тема" name="aitopic" />
          {practice.constructions.length === 0 && topic !== 'free' && <p className="meta">Целей пока нет, промпт для свободного разговора.</p>}
          <CodeBox testId="practice-prompt">{practice.text}</CodeBox>
          <Buttons>
            <Button icon="share" onClick={() => void share(practice.text, 'Голосовая практика')}>Поделиться</Button>
            <Button icon="copy" data-testid="copy-practice" onClick={() => void copy(practice.text, 'Промпт')}>Копировать</Button>
          </Buttons>
        </BlockBody>
      </Block>

      <Block head="РАЗБОР ЗАПИСЕЙ">
        <BlockBody tight>
          <Capsule items={[{ value: 'queue', label: 'В очереди' }, { value: 'session', label: 'Последняя сессия' }, { value: 'all', label: 'Все' }]} value={filter} onChange={choose} name="rec-pick" />
        </BlockBody>
        {rows.length === 0
          ? <BlockBody><p className="sec" data-testid="no-recordings">Записей с заданий пока нет. Свободная речь попадает сюда сама.</p></BlockBody>
          : (
            <Rows>
              {rows.slice(0, 12).map((r) => (
                <Row key={r.id} title={`${MODE_RU[r.mode ?? ''] ?? 'Запись без задания'}${r.constructionIds?.[0] ? ` · ${patterns[r.constructionIds[0]] ?? r.constructionIds[0]}` : ''}`}
                  sub={`${whenOf(r.ts)} · ${mmss(r.durationMs)}${r.queued && !r.aiReport ? ' · в очереди' : ''}`} sw={picked.has(r.id)} testId="rec-row"
                  onClick={() => setPicked((s) => { const n = new Set(s); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; })}
                  right={<Button iconOnly size="s" icon="download" aria-label="Скачать запись" title="Скачать запись" onClick={(e) => { e.stopPropagation(); downloadRecording(r); }} />} />
              ))}
            </Rows>
          )}
        <BlockBody>
          <Buttons>
            <Button icon="share" disabled={!chosen.length} data-testid="share-pack" onClick={() => void shareRecordings(chosen, patterns)}>Поделиться</Button>
            <Button icon="download" disabled={!chosen.length || busy} data-testid="download-pack" title={chosen.length ? '' : 'Выбери записи'} onClick={() => void pack()}>{chosen.length ? `Скачать архив · ${kb(size)}` : 'Выбери записи'}</Button>
          </Buttons>
          <p className="meta">Аудио + текст задания + промпт для разбора. Поделиться отправляет аудио и .txt с заданием. Ничего не отправляется само.</p>
        </BlockBody>
      </Block>

      <Block head="СТАТИСТИКА ДЛЯ ИИ">
        <Rows>
          <Row lead="file" title="Экспорт статистики" sub="JSON с описанием полей" onClick={() => dlStats(false)} testId="dl-stats" />
          <Row lead="file" title="Только очередь проверки" sub={`${queue.length} ${plural(queue.length, 'ответ', 'ответа', 'ответов')} · JSON`} onClick={() => dlStats(true)} testId="dl-queue" />
        </Rows>
      </Block>
    </Board>
  );
}
