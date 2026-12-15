// Настройки: theme, motion, minutes, listening text, speech rate, diagnostic, app version. Stage 9 adds storage size and backup date.
import { shortDate } from '../../session';
import { useApp } from '../app-data';
import { Block, BlockBody, Board, MINUTE_ITEMS, Row, Rows, Segmented, SpeedPicker, THEME_ITEMS, TopBack } from '../components';
import { useNav } from '../router';
import { AppScreen } from './frame';

export function Settings() {
  const app = useApp();
  const { go, back } = useNav();
  const s = app.settings;
  const d = app.diagnostic;
  return (
    <AppScreen top={<TopBack title="Настройки" onBack={back} />} state="main">
      <Board>
        <Block head="ВНЕШНИЙ ВИД">
          <BlockBody tight>
            <Segmented items={[...THEME_ITEMS]} value={s.theme} onChange={(v) => void app.patchSettings({ theme: v })} large label="Тема" name="theme" />
          </BlockBody>
          <Rows><Row title="Меньше анимации" sub="Без пружин и размытия при смене экрана" sw={s.reduceMotion} onClick={() => void app.patchSettings({ reduceMotion: !s.reduceMotion })} /></Rows>
        </Block>
        <Block head="ЗАНЯТИЯ">
          <BlockBody tight>
            <span className="meta">Минут на сегодня по умолчанию</span>
            <Segmented items={MINUTE_ITEMS} value={String(s.defaultMinutes)} onChange={(v) => void app.patchSettings({ defaultMinutes: v === 'unlimited' ? 'unlimited' : (Number(v) as 5) })} label="Минут по умолчанию" name="minutes" />
            <span className="meta">Скорость озвучки</span>
            <SpeedPicker rate={s.ttsRate} onChange={(r) => void app.patchSettings({ ttsRate: r })} />
          </BlockBody>
          <Rows><Row title="Показывать текст при аудировании сразу" sub="Иначе текст открывается после прослушивания" sw={s.showListeningText} onClick={() => void app.patchSettings({ showListeningText: !s.showListeningText })} /></Rows>
        </Block>
        <Block head="ДИАГНОСТИКА">
          <Rows>
            <Row title="Пройти диагностику" sub={d && !d.partial && !d.skipped ? `Последний раз ${shortDate(d.at)}` : d?.skipped ? 'Пропущена' : 'Ещё не проходил'} onClick={() => go('diag')} />
          </Rows>
        </Block>
        <Block head="ДАННЫЕ">
          <Rows>
            <Row lead="disk" title="Хранилище" sub="Записи и место на устройстве" onClick={() => go('storage')} />
            <Row lead="archive" title="Резервная копия" sub="Скоро" onClick={() => go('backup')} />
          </Rows>
        </Block>
        <Block head="ПРИЛОЖЕНИЕ"><Rows><Row title="Версия" value={__APP_VERSION__} /></Rows></Block>
      </Board>
    </AppScreen>
  );
}
