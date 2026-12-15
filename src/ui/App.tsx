import { AppDataProvider } from './app-data';
import { ToastProvider } from './components';
import { useRoute } from './router';
import { Diagnostic } from './screens/Diagnostic';
import { Home } from './screens/Home';
import { LabScreen, RecordTab, StorageScreen } from './screens/Legacy';
import { Settings } from './screens/Settings';
import { Soon } from './screens/Soon';
import { Summary } from './screens/Summary';
import { TaskScreen } from './screens/task/TaskScreen';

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
    case 'storage': return <StorageScreen />;
    case 'settings': return <Settings />;
    case 'stats': return <Soon tab title="Статистика" what="Семь показателей по проверкам, активность по дням и лестница конструкций." tiles={[{ icon: 'stats', title: '7 показателей', sub: 'Только проверки и отложенные проверки' }, { icon: 'weak', title: 'Слабые места', sub: 'Конструкции с ошибками за 30 дней', to: 'weak' }]} />;
    case 'library': return <Soon tab title="Библиотека" what="Все конструкции по юнитам: ступень, следующее повторение, примеры." tiles={[{ icon: 'library', title: '60 конструкций', sub: '12 юнитов' }]} />;
    case 'weak': return <Soon title="Слабые места" what="Список конструкций с ошибками и кнопка «Потренировать»." />;
    case 'history': return <Soon title="История" what="Все сессии по месяцам." />;
    case 'construction': return <Soon title="Конструкция" what="Описание, примеры и статистика конструкции." />;
    case 'ai': return <Soon title="Практика с ChatGPT" what="Промпт для разговора, пакет записей и импорт отчёта." />;
    case 'backup': return <Soon title="Резервная копия" what="Скачать и восстановить все данные одним файлом." />;
    default: return <Home />;
  }
}

export function App() {
  return (
    <AppDataProvider>
      <div id="app"><ToastProvider><Routes /></ToastProvider></div>
    </AppDataProvider>
  );
}
