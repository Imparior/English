// Tab «Импорт отчёта»: paste (or pick a file) -> parseAiReport against the real log -> preview of what changes -> confirm -> apply and persist.
import { useEffect, useMemo, useState } from 'react';
import { buildFixRequest, applyReport, planReportItems, type ReportItemsPlan, type ReviewImportResult, type SkipReason } from '../../ai';
import type { Attempt, LearnerState } from '../../engine';
import { plural } from '../../session';
import { patchRecording } from '../../storage';
import { type ParseReportResult, parseAiReport } from '../../stats';
import { useApp } from '../app-data';
import { Block, BlockBody, Board, Button, Buttons, CodeBox, DropZone, Field, FactTiles, Hint, Row, Rows, Verdict, useToast } from '../components';
import { copyText } from '../voice/files';

export type ImportPhase = 'import' | 'preview' | 'error' | 'done';
/** The importer's reasons are English (stable, tested); the learner reads Russian. */
const ruError = (e: string): string =>
  /^Not JSON/.test(e) ? 'JSON не найден. Вставь ответ чатбота целиком.'
    : /^format must be/.test(e) ? 'Это не отчёт English Trainer: поле format не совпадает.'
      : /^The JSON must be an object/.test(e) ? 'JSON должен быть объектом.'
        : /^v must be/.test(e) ? 'Версия отчёта (v) не поддерживается.'
          : /neither items/.test(e) ? 'В отчёте нет ни разбора ответов, ни конструкций: возможно, id не из твоего журнала.'
            : e;
const RESULT_RU = ['Неверно', 'С ошибкой', 'Верно', 'Верно'];
const VERDICT_RU = { correct: 'Верно', acceptable: 'Приемлемо', incorrect: 'Ошибка' } as const;
const SKIP_RU: Record<SkipReason, string> = {
  duplicate: 'этот отчёт уже был импортирован',
  'no-progress': 'конструкцию ты ещё не начинал',
  'already-graded': 'эту запись ты уже оценил сам',
};

interface Done { res: ReviewImportResult; undo: { changed: Attempt[]; attempts: Attempt[]; learner: LearnerState } | null }

export function AiImport({ onPhase }: { onPhase: (p: ImportPhase) => void }) {
  const app = useApp();
  const toast = useToast();
  const [text, setText] = useState('');
  const [parsed, setParsed] = useState<ParseReportResult | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [busy, setBusy] = useState(false);
  const phase: ImportPhase = done ? 'done' : !parsed ? 'import' : parsed.ok ? 'preview' : 'error';
  useEffect(() => onPhase(phase), [phase, onPhase]);

  const known = useMemo(() => app.content.constructions.map((c) => c.id), [app.content]);
  const byId = useMemo(() => new Map(app.attempts.map((a) => [a.id, a])), [app.attempts]);
  const patternOf = (id: string) => app.content.byId.get(id)?.pattern ?? id;
  const plan = useMemo<ReportItemsPlan | null>(() => (parsed?.ok && parsed.report ? planReportItems(parsed.report, { state: app.learner, attempts: app.attempts }) : null), [parsed, app.learner, app.attempts]);
  const check = (t = text) => setParsed(parseAiReport(t, { attempts: app.attempts, knownConstructionIds: known }));
  const reset = () => { setParsed(null); setDone(null); };

  async function apply() {
    if (!parsed?.ok || !parsed.report || busy) return;
    setBusy(true);
    try {
      const before = { attempts: app.attempts, learner: app.learner };
      const res = applyReport(parsed.report, { state: app.learner, attempts: app.attempts, now: Date.now() });
      await app.replaceLog({ changed: res.changed, attempts: res.attempts, learner: res.state });
      // the constructions the learner did not use are a note on the recording, not a failed answer
      const notes = res.plan.notUsed.length ? ` Не использовал: ${res.plan.notUsed.map((i) => patternOf(i.constructionId)).join(', ')}.` : '';
      const summary = `${parsed.report.summary.slice(0, 220)}${notes}`.slice(0, 300);
      for (const rid of new Set([...(parsed.report.recordingId ? [parsed.report.recordingId] : []), ...parsed.report.recordingIds])) {
        await patchRecording(rid, { aiReport: { at: Date.now(), ...(parsed.report.reviewer ? { reviewer: parsed.report.reviewer } : {}), summary }, queued: false });
      }
      const originals = res.changed.flatMap((a) => { const o = byId.get(a.id); return o ? [o] : []; });
      setDone({ res, undo: res.added === 0 ? { changed: originals, attempts: before.attempts, learner: before.learner } : null });
      toast(`Применено: ${res.reviewed + res.added} ${plural(res.reviewed + res.added, 'запись', 'записи', 'записей')}`);
    } finally { setBusy(false); }
  }
  async function undo() {
    if (!done?.undo) return;
    await app.replaceLog(done.undo);
    toast('Отчёт отменён');
    setDone(null); setParsed(null);
  }

  // ---- done
  if (done) {
    const r = done.res;
    return (
      <Board>
        <Block head="ГОТОВО">
          <BlockBody tight>
            <Verdict kind="ok" testId="import-done">Отчёт применён</Verdict>
            <FactTiles items={[{ value: r.reviewed, label: 'ответов проверено' }, { value: r.passToFail, label: 'зачтены зря' }, { value: r.failToPass, label: 'были верны', acc: r.failToPass > 0 }, ...(r.added ? [{ value: r.added, label: 'новых попыток' }] : [])].slice(0, 3)} />
            {(r.plan.notUsed.length > 0 || r.plan.skipped.length > 0) && (
              <p className="sec" data-testid="import-skipped">
                {r.plan.notUsed.length > 0 && <>Не использовал: {r.plan.notUsed.map((i) => patternOf(i.constructionId)).join(', ')} (заметка, не ошибка). </>}
                {r.plan.skipped.length > 0 && <>Без новой попытки: {r.plan.skipped.map((x) => `${patternOf(x.item.constructionId)} (${SKIP_RU[x.reason]})`).join('; ')}.</>}
              </p>
            )}
            <p className="sec">Оценка ИИ хранится в ответе (graded: ai), прежняя оценка сохранена. Ступени и повторения пересчитаны по журналу.</p>
            <Buttons>{done.undo && <Button onClick={() => void undo()} data-testid="undo">Отменить</Button>}<Button kind="p" onClick={reset}>Готово</Button></Buttons>
          </BlockBody>
        </Block>
      </Board>
    );
  }
  // ---- error: nothing could be imported
  if (parsed && !parsed.ok) {
    const problems = [...parsed.errors, ...parsed.warnings];
    return (
      <Board>
        <Block head="ИМПОРТ ОТЧЁТА">
          <BlockBody tight>
            <div data-testid="import-error"><Hint icon="warn"><b>Не импортировано:</b> {parsed.errors.map(ruError).join(' ')}</Hint></div>
            {parsed.warnings.length > 0 && <CodeBox>{parsed.warnings.join('\n')}</CodeBox>}
            <CodeBox>{text.length > 300 ? `${text.slice(0, 300)} …` : text}</CodeBox>
            <div className="btns col">
              <Button kind="p" icon="copy" data-testid="copy-fix" onClick={() => void copyText(buildFixRequest(problems)).then((ok) => toast(ok ? 'Просьба для ChatGPT скопирована' : 'Не удалось скопировать'))}>Скопировать просьбу исправить</Button>
              <Button icon="refresh" onClick={() => setParsed(null)}>Вставить другой ответ</Button>
            </div>
          </BlockBody>
        </Block>
      </Board>
    );
  }
  // ---- preview
  if (parsed?.ok && parsed.report) {
    const rep = parsed.report, pv = parsed.preview;
    const nothing = (pv?.applicable ?? 0) === 0 && (plan?.add.length ?? 0) === 0;
    const reviewRows = rep.attemptReviews.slice(0, 8).map((r) => ({ r, a: byId.get(r.id) }));
    const dropped = parsed.dropped.length;
    // an answer review has no per-construction items: that warning is noise there
    const warnings = parsed.warnings.filter((w) => !(rep.attemptReviews.length && w.startsWith('items missing')));
    return (
      <Board>
        <Block head={`ОТЧЁТ${rep.reviewer ? ` ОТ ${rep.reviewer.toUpperCase()}` : ''} · ПРОВЕРЕН`}>
          <BlockBody tight>
            <div data-testid="import-preview">
              <FactTiles items={[{ value: pv?.applicable ?? 0, label: plural(pv?.applicable ?? 0, 'ответ', 'ответа', 'ответов') }, { value: pv?.passToFail ?? 0, label: 'зачтены зря' }, { value: pv?.failToPass ?? 0, label: 'были верны', acc: (pv?.failToPass ?? 0) > 0 }]} />
            </div>
            {rep.summary && <p className="sec">{rep.summary}</p>}
            {(dropped > 0 || warnings.length > 0) && (
              <div data-testid="import-warnings">
                <Hint icon="warn">Часть отчёта пропущена: {dropped} {plural(dropped, 'запись', 'записи', 'записей')}{pv && pv.unknownIds.length ? `, ${pv.unknownIds.length} с неизвестным id` : ''}. Остальное в порядке.</Hint>
                {warnings.length > 0 && <CodeBox>{warnings.slice(0, 8).join('\n')}</CodeBox>}
              </div>
            )}
          </BlockBody>
          {reviewRows.length > 0 && (
            <Rows>
              {reviewRows.map(({ r, a }) => (
                <div className="r" key={r.id} data-testid="review-row">
                  <span className="tx">
                    <span className="t w">{a?.answerText ?? r.id}</span>
                    <span className="s">{VERDICT_RU[r.verdict]}{a ? ` · было «${RESULT_RU[a.result]}»` : ''}{r.correctedEn ? ` → ${r.correctedEn}` : ''}{r.noteRu ? ` · ${r.noteRu}` : ''}</span>
                  </span>
                </div>
              ))}
            </Rows>
          )}
        </Block>
        {rep.items.length > 0 && (
          <Block head="РАЗБОР РАЗГОВОРА">
            <Rows>{rep.items.slice(0, 8).map((it, i) => (
              <Row key={i} dense title={app.content.byId.get(it.constructionId)?.pattern ?? it.constructionId} sub={`${it.used ? RESULT_RU[it.result] : 'Не использовал'}${it.quote ? ` · «${it.quote}»` : ''}${it.note ? ` · ${it.note}` : ''}`} />
            ))}</Rows>
          </Block>
        )}
        <Block head="ЧТО ИЗМЕНИТСЯ">
          <Rows>
            <Row dense title={`${pv?.changes.length ?? 0} ${plural(pv?.changes.length ?? 0, 'ответ', 'ответа', 'ответов')} сменят оценку`} sub={pv?.changes.length ? `${pv.passToFail} зачтены зря → в слабые места, ${pv.failToPass} верные → ступень выше` : 'оценки остаются, добавится отметка проверки ИИ'} />
            {plan && plan.add.length > 0 && <Row dense title={`${plan.add.length} ${plural(plan.add.length, 'новая попытка', 'новые попытки', 'новых попыток')} в журнале`} sub="проверки навыка «говорение», оценка ИИ, по одной на конструкцию" />}
            {plan && plan.notUsed.length > 0 && <Row dense title={`${plan.notUsed.length} ${plural(plan.notUsed.length, 'конструкция', 'конструкции', 'конструкций')} не использовано`} sub="только заметка, ошибкой не считается" testId="imp-not-used" />}
            {plan && plan.skipped.length > 0 && <Row dense title={`${plan.skipped.length} без новой попытки`} sub={[...new Set(plan.skipped.map((x) => SKIP_RU[x.reason]))].join('; ')} testId="imp-skipped" />}
          </Rows>
          <BlockBody>
            <p className="meta">Оценка ИИ хранится отдельно (graded: ai), прежняя оценка не теряется.</p>
            <Buttons>
              <Button onClick={() => setParsed(null)} data-testid="import-cancel">Отмена</Button>
              <Button kind="p" data-testid="import-apply" disabled={nothing || busy} title={nothing ? 'В отчёте нет ответов из твоего журнала' : ''} onClick={() => void apply()}>Импортировать</Button>
            </Buttons>
          </BlockBody>
        </Block>
      </Board>
    );
  }
  // ---- import
  return (
    <Board>
      <Block head="ИМПОРТ ОТЧЁТА">
        <BlockBody tight>
          <DropZone label="Выбери файл .json или вставь текст ответа" accept=".json,application/json,text/plain" testId="ai-file" onText={(t) => { setText(t); check(t); }} />
          <Field value={text} onChange={setText} placeholder="Вставь JSON из ответа ChatGPT" rows={5} testId="ai-paste" />
          <Buttons><Button kind="p" data-testid="ai-check" disabled={!text.trim()} title={text.trim() ? '' : 'Вставь текст или выбери файл'} onClick={() => check()}>Проверить отчёт</Button></Buttons>
          <p className="meta">Принимается ответ чатбота целиком: JSON найдётся в тексте. Ничего не применится, пока ты не подтвердишь.</p>
        </BlockBody>
      </Block>
    </Board>
  );
}
