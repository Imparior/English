import { Suspense } from 'react';
import { AppDataProvider } from './app-data';
import { ToastProvider } from './components';
import { useRoute } from './router';
import { Diagnostic } from './screens/Diagnostic';
import { Home } from './screens/Home';
import { lazyScreen } from './lazy';
import { LabScreen, RecordTab } from './screens/Legacy';
import { Soon } from './screens/Soon';
import { Summary } from './screens/Summary';
import { TaskScreen } from './screens/task/TaskScreen';

// Stage 9 screens load on first visit (own chunks).
const Stats = lazyScreen(() => import('./screens/Stats'), 'Stats');
const Library = lazyScreen(() => import('./screens/Library'), 'Library');
const Construction = lazyScreen(() => import('./screens/Construction'), 'Construction');
const Weak = lazyScreen(() => import('./screens/Weak'), 'Weak');
const History = lazyScreen(() => import('./screens/History'), 'History');
const Backup = lazyScreen(() => import('./screens/Backup'), 'Backup');
const StoragePage = lazyScreen(() => import('./screens/StoragePage'), 'StoragePage');
const Settings = lazyScreen(() => import('./screens/Settings'), 'Settings');

function Routes() {
  const { id } = useRoute();
  switch (id) {
    case 'home': return <Home />;
    case 'diag': return <Diagnostic />;
    case 'summary': return <Summary />;
    case 'train-a': case 'train-b': case 'train-c': case 'train-d': case 'train-e': return <TaskScreen mode={id.slice(6)} />;
    case 'train-f': return <Soon flow title="F · Шэдоуинг" what="Повторение фразы за диктором и сравнение мелодии. Появится вместе с остальными голосовыми заданиями." />;
    case 'train-g': return <Soon flow title="G · Быстрый ответ" what="Короткий устный ответ на вопрос. Появится вместе с остальными голосовыми заданиями." />;
    case 'train-h': return <Soon flow title="H · Свободная речь" what="Рассказ по теме с целевыми конструкциями. Появится вместе с остальными голосовыми заданиями." />;
    case 'record': return <RecordTab />;
    case 'lab': return <LabScreen />;
    case 'storage': return <StoragePage />;
    case 'settings': return <Settings />;
    case 'stats': return <Stats />;
    case 'library': return <Library />;
    case 'weak': return <Weak />;
    case 'history': return <History />;
    case 'construction': return <Construction />;
    case 'ai': return <Soon title="Практика с ChatGPT" what="Промпт для разговора, пакет записей и импорт отчёта." />;
    case 'backup': return <Backup />;
    default: return <Home />;
  }
}

export function App() {
  return (
    <AppDataProvider>
      <div id="app"><ToastProvider><Suspense fallback={<div className="boot">Загрузка…</div>}><Routes /></Suspense></ToastProvider></div>
    </AppDataProvider>
  );
}
