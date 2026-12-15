// Настройки: theme, motion, TTS voice and speed, default minutes, listening text, diagnostic, data (storage, backup, ChatGPT), app version.
import { useEffect, useState } from 'react';
import { shortDate } from '../../session';
import { lastBackupAt, repos, storageUsage } from '../../storage';
import { useApp } from '../app-data';
import { Block, BlockBody, Board, Button, MINUTE_ITEMS, Row, Rows, Segmented, SpeedPicker, THEME_ITEMS, TopBack, useToast } from '../components';
import { useNav } from '../router';
import { AppScreen } from './frame';
import { mb } from './bytes';
import { useSpeech } from './task/shared';

export function Settings() {
  const app = useApp();
  const { go, back } = useNav();
  const toast = useToast();
  const speech = useSpeech();
  const s = app.settings;
  const d = app.diagnostic;
  const [usage, setUsage] = useState<number | null>(null);
  const [last, setLast] = useState<number | null>(null);
  useEffect(() => { void storageUsage().then((u) => setUsage(u.usage)); void lastBackupAt(repos.backend).then(setLast); }, []);

  async function checkUpdate() {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (!reg) { toast('Обновления проверяются в установленном приложении'); return; }
    await reg.update().catch(() => undefined);
    await new Promise((r) => setTimeout(r, 1200));
    toast(reg.waiting || reg.installing ? 'Есть новая версия: нажми «Обновить» вверху' : 'Установлена последняя версия');
  }

  return (
    <AppScreen top={<TopBack title="Настройки" onBack={back} />} state="main">
      <Board>
        <Block head="ВИД">
          <BlockBody tight>
            <Segmented items={[...THEME_ITEMS]} value={s.theme} onChange={(v) => void app.patchSettings({ theme: v })} large label="Тема" name="theme" />
            <p className="meta">Авто: как в системе телефона.</p>
          </BlockBody>
          <Rows><Row title="Меньше анимации" sub="Без пружин и размытия при смене экрана" sw={s.reduceMotion} onClick={() => void app.patchSettings({ reduceMotion: !s.reduceMotion })} /></Rows>
        </Block>
        <Block head="ОЗВУЧКА">
          <BlockBody tight>
            <span className="sec">Голос</span>
            <Segmented items={[{ value: 'neural', label: 'Нейронный' }, { value: 'system', label: 'Системный' }]} value={s.ttsVoice} onChange={(v) => void app.patchSettings({ ttsVoice: v })} label="Голос" name="voice" />
            <p className="meta">Нейронный голос появится вместе с готовой озвучкой фраз. Пока всегда играет системный.</p>
            <span className="sec">Скорость фраз</span>
            <SpeedPicker rate={s.ttsRate} onChange={(r) => void app.patchSettings({ ttsRate: r })} />
            <div className="btns">
              <Button size="m" icon={speech.playing ? 'pause' : 'play'} data-testid="sample" onClick={() => (speech.playing ? speech.stop() : void speech.speak('I used to live in Moscow.', s.ttsRate))}>Послушать пример</Button>
            </div>
            {!speech.available && <p className="meta">Озвучка не поддерживается в этом браузере.</p>}
          </BlockBody>
        </Block>
        <Block head="ТРЕНИРОВКИ">
          <BlockBody tight>
            <span className="sec">Время по умолчанию, мин</span>
            <Segmented items={MINUTE_ITEMS} value={String(s.defaultMinutes)} onChange={(v) => void app.patchSettings({ defaultMinutes: v === 'unlimited' ? 'unlimited' : (Number(v) as 5) })} label="Время по умолчанию" name="defmin" />
          </BlockBody>
          <Rows>
            <Row title="Показывать текст при аудировании" sub="Сразу, без прослушивания" sw={s.showListeningText} onClick={() => void app.patchSettings({ showListeningText: !s.showListeningText })} />
            <Row title="Пройти диагностику заново" sub={d && !d.partial && !d.skipped ? `Последняя: ${shortDate(d.at)}` : d?.skipped ? 'Пропущена' : 'Ещё не проходил'} onClick={() => go('diag')} />
          </Rows>
        </Block>
        <Block head="ДАННЫЕ">
          <Rows>
            <Row lead="disk" title="Хранилище" sub={usage === null ? 'Записи и место на устройстве' : mb(usage)} onClick={() => go('storage')} />
            <Row lead="archive" title="Резервная копия" sub={last ? `Последняя: ${shortDate(last)}` : 'Копий ещё не было'} onClick={() => go('backup')} />
            <Row lead="spark" title="Практика с ChatGPT" sub="Промпт, отчёты, экспорт статистики" onClick={() => go('ai')} />
          </Rows>
        </Block>
        <Block head="О ПРИЛОЖЕНИИ">
          <Rows>
            <Row dense title="Версия" value={__APP_VERSION__} />
            <Row dense title="Проверить обновления" onClick={() => void checkUpdate()} testId="check-update" />
          </Rows>
        </Block>
      </Board>
    </AppScreen>
  );
}
