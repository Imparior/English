// Библиотека: search, filter capsule, constructions by unit with ladder dots and the next review. From 600 px the detail sits on the right.
import { useMemo, useState } from 'react';
import { FILTER_LABELS, type LibFilter, libraryModel } from '../../models';
import { useApp } from '../app-data';
import { Block, BlockBody, Capsule, LadderDots, Row, Rows, SearchField, TopRoot } from '../components';
import { useNav } from '../router';
import { ConstructionDetail } from './ConstructionDetail';
import { AppScreen } from './frame';
import { useSplit } from './useSplit';

export function Library() {
  const app = useApp();
  const { go } = useNav();
  const split = useSplit();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<LibFilter>('all');
  const [sel, setSel] = useState<string | null>(null);
  const m = useMemo(() => libraryModel({ content: app.content, learner: app.learner, query, filter, now: Date.now() }), [app.content, app.learner, query, filter]);
  const visible = new Set(m.groups.flatMap((g) => g.rows.map((r) => r.id)));
  const picked = sel && visible.has(sel) ? sel : m.firstId;
  const items = (Object.keys(FILTER_LABELS) as LibFilter[]).map((v) => ({ value: v, label: v === 'due' && m.counts.due > 0 ? `${FILTER_LABELS[v]} ${m.counts.due}` : FILTER_LABELS[v] }));
  const state = m.shown === 0 ? 'empty' : query ? 'search' : 'list';

  const list = m.groups.map((g) => (
    <Block key={g.unit} head={`ЮНИТ ${g.unit} · ${g.rows.length}`}>
      <Rows>
        {g.rows.map((r) => (
          <Row key={r.id} title={r.pattern} sub={r.meaningRu} testId="lib-row" current={split && r.id === picked}
            right={<span className="v"><LadderDots stage={r.stage} /><span className={r.due ? 'acc' : undefined}>{r.next}</span></span>}
            onClick={() => (split ? setSel(r.id) : go(`construction?id=${r.id}`))} />
        ))}
      </Rows>
    </Block>
  ));
  return (
    <AppScreen top={<TopRoot title="Библиотека" sub={String(m.total)} />} state={state}>
      <div className="tools"><SearchField value={query} onChange={setQuery} placeholder="Поиск: конструкция или перевод" /></div>
      <div className="tools"><Capsule items={items} value={filter} onChange={setFilter} name="lib" /></div>
      {m.shown === 0 ? (
        <Block>
          <BlockBody>
            <p className="sec" data-testid="lib-empty">{query ? `Ничего не найдено по «${query}». Ищи по шаблону (used to) или по переводу (привык).` : 'В этой подборке пока пусто.'}</p>
          </BlockBody>
        </Block>
      ) : (
        <div className="panes two">
          <div className="pane">{list}</div>
          <div className="pane pane-b only-split sticky">{split && picked && <ConstructionDetail id={picked} onPick={setSel} />}</div>
        </div>
      )}
    </AppScreen>
  );
}
