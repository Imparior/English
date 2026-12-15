// Конструкция: the detail card as its own page (from the library on a phone, from weak spots, stats, summary).
import { useEffect } from 'react';
import { useApp } from '../app-data';
import { Board, TopBack } from '../components';
import { navigate, useNav, useRoute } from '../router';
import { ConstructionDetail } from './ConstructionDetail';
import { AppScreen } from './frame';

export function Construction() {
  const app = useApp();
  const { back } = useNav();
  const id = useRoute().params.get('id') ?? '';
  const c = app.content.byId.get(id);
  useEffect(() => { if (!c) navigate('library', { replace: true }); }, [c]);
  if (!c) return null;
  return (
    <AppScreen top={<TopBack title={c.pattern} onBack={back} />} state="detail">
      <Board><ConstructionDetail id={id} /></Board>
    </AppScreen>
  );
}
