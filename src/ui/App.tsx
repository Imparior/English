import { Suspense } from 'react';
import { ErrorBoundary } from './ErrorBoundary';
import { UpdateProvider } from './update';
import { AiScreen } from './screens/Ai';
import { AppDataProvider } from './app-data';
import { ToastProvider } from './components';
import { useRoute } from './router';
import { Diagnostic } from './screens/Diagnostic';
import { Home } from './screens/Home';
import { lazyScreen } from './lazy';
import { LabScreen, RecordTab } from './screens/Legacy';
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
    case 'train-a': case 'train-b': case 'train-c': case 'train-d': case 'train-e': case 'train-f': case 'train-g': case 'train-h': return <TaskScreen mode={id.slice(6)} />;
    case 'record': return <RecordTab />;
    case 'lab': return <LabScreen />;
    case 'storage': return <StoragePage />;
    case 'settings': return <Settings />;
    case 'stats': return <Stats />;
    case 'library': return <Library />;
    case 'weak': return <Weak />;
    case 'history': return <History />;
    case 'construction': return <Construction />;
    case 'ai': return <AiScreen />;
    case 'backup': return <Backup />;
    default: return <Home />;
  }
}

export function App() {
  return (
    <ErrorBoundary>
      <UpdateProvider>
        <AppDataProvider>
          <div id="app"><ToastProvider><Suspense fallback={<div className="boot">Загрузка…</div>}><Routes /></Suspense></ToastProvider></div>
        </AppDataProvider>
      </UpdateProvider>
    </ErrorBoundary>
  );
}
