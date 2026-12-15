// Shared components, part 3: shell (sidebar / rail / bottom bar), update banner, Screen wrapper.
import { type ReactNode } from 'react';
import { Icon, type IconName } from '../icons';
import { type Route, tabOf, useNav } from '../router';
import { useUpdate } from '../update';
import { cx } from './atoms';

export const TABS: [string, IconName, string][] = [['home', 'today', 'Сегодня'], ['stats', 'stats', 'Статистика'], ['library', 'library', 'Библиотека'], ['record', 'mic', 'Голос']];
const SIDE_MORE: [string, IconName, string][] = [['weak', 'weak', 'Слабые места'], ['ai', 'spark', 'Практика с ChatGPT'], ['lab', 'lab', 'Лаборатория']];
const SIDE_DATA: [string, IconName, string][] = [['settings', 'gear', 'Настройки'], ['backup', 'archive', 'Резервная копия'], ['storage', 'disk', 'Хранилище']];

/** Sidebar from 1280, Rail (icons) 900-1279; hidden below. */
export function Sidebar({ cur, weakCount }: { cur: string; weakCount: number }) {
  const { go } = useNav();
  const tab = tabOf(cur);
  const inSide = [...TABS, ...SIDE_MORE, ...SIDE_DATA].some((x) => x[0] === cur);
  const item = ([id, ic, label]: [string, IconName, string]) => (
    <button key={id} type="button" className="nav-i" title={label} aria-current={id === cur || (!inSide && id === tab) ? 'page' : undefined} onClick={() => go(id, TABS.some((t) => t[0] === id) && !!tab)}>
      <Icon name={ic} /><span className="t">{label}</span>{id === 'weak' && weakCount > 0 && <span className="n">{weakCount}</span>}
    </button>
  );
  return (
    <aside className="side" aria-label="Разделы">
      <div className="brand"><span className="mark">En</span><span>English</span></div>
      {TABS.map(item)}
      <span className="cap caps">Практика</span>
      {SIDE_MORE.map(item)}
      <span className="grow" />
      {SIDE_DATA.map(item)}
    </aside>
  );
}

/** Phone and Fold: 4 icons, the current one on a plate; badge = due count. */
export function BottomBar({ cur, due }: { cur: string; due: number }) {
  const { go } = useNav();
  return (
    <nav className="bar" aria-label="Разделы">
      {TABS.map(([id, ic, label]) => (
        <button key={id} type="button" aria-label={label} title={label} aria-current={id === cur ? 'page' : undefined} onClick={() => go(id, true)}>
          <Icon name={ic} />{id === 'home' && due > 0 && <span className="badge">{due > 99 ? '99+' : due}</span>}
        </button>
      ))}
    </nav>
  );
}

/** "New version" strip on every screen when the service worker has an update waiting; tap reloads. */
export function UpdateBanner() {
  const { needRefresh, update } = useUpdate();
  // `?update=1` shows the strip without a waiting worker (design check, as in the mockup)
  if (!needRefresh && new URLSearchParams(location.search).get('update') !== '1') return null;
  // the version of the waiting worker is not known to the running page: do not print the running one as the new one
  return <button type="button" className="upd" onClick={update}><i className="dot" />Доступно обновление<span className="go">Обновить</span></button>;
}

/** One screen: shell + header + page. Flows (no tab) hide the bottom bar. Layers (Card, Dialog, Toast) go in `layers`. */
export function Screen({ route, top, flow, children, layers, due = 0, weakCount = 0, screen, state, taskId }: {
  route: Route; top: ReactNode; flow?: boolean; children: ReactNode; layers?: ReactNode; due?: number; weakCount?: number; screen?: string; state?: string; taskId?: string;
}) {
  return (
    <>
      <div className="shell">
        <Sidebar cur={route.id} weakCount={weakCount} />
        <div className="main">
          <UpdateBanner />
          {top}
          <main className={cx('page', flow && 'flow')} data-screen={screen ?? route.id} data-state={state} data-task={taskId}>{children}</main>
          {!flow && <BottomBar cur={tabOf(route.id)} due={due} />}
        </div>
      </div>
      {layers}
    </>
  );
}
