import { useEffect, useState } from 'react';
import { listRecordings, requestPersistence, storageUsage } from '../storage';

const mb = (n: number) => `${(n / 1048576).toFixed(1)} МБ`;

export function Storage({ onBack }: { onBack: () => void }) {
  const [u, setU] = useState({ usage: 0, quota: 0, persisted: false });
  const [count, setCount] = useState(0);
  const load = async () => { setU(await storageUsage()); setCount((await listRecordings()).length); };
  useEffect(() => { void load(); }, []);
  return (
    <div className="lmain">
      <header><button className="back" onClick={onBack} aria-label="Назад">‹</button><h1>Хранилище</h1></header>
      <p>Записей: {count}</p>
      <p>Занято {mb(u.usage)} из {mb(u.quota)}</p>
      <p>Защита от очистки браузером: {u.persisted ? 'включена' : 'выключена'}</p>
      {!u.persisted && <button className="ltile primary" onClick={async () => { await requestPersistence(); await load(); }}>Включить защиту</button>}
    </div>
  );
}
