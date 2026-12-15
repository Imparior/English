import { useEffect, useState } from 'react';
import { Record as RecordScreen } from './Record';
import { Storage } from './Storage';
import { VoiceLab } from './VoiceLab';

type Screen = 'home' | 'record' | 'storage' | 'lab';

const SOON = ['Продолжить обучение', 'Сегодняшняя тренировка', 'Повторение', 'Разговорная практика', 'Мои слабые места', 'Статистика', 'Библиотека изученного'];

export function App() {
  const [screen, setScreen] = useState<Screen>('home');
  // Back = one step: every screen change is a history entry.
  useEffect(() => {
    const onPop = (e: PopStateEvent) => setScreen((e.state?.screen as Screen) ?? 'home');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const go = (s: Screen) => { history.pushState({ screen: s }, ''); setScreen(s); };

  if (screen === 'record') return <RecordScreen onBack={() => history.back()} />;
  if (screen === 'storage') return <Storage onBack={() => history.back()} />;
  if (screen === 'lab') return <VoiceLab onBack={() => history.back()} />;
  return (
    <main>
      <h1>English Trainer</h1>
      <button className="tile primary" onClick={() => go('record')}>Запись голоса</button>
      <button className="tile" onClick={() => go('lab')}>Лаборатория голоса</button>
      {SOON.map((s) => <button key={s} className="tile" disabled>{s}<small>скоро</small></button>)}
      <button className="tile" onClick={() => go('storage')}>Хранилище</button>
    </main>
  );
}
