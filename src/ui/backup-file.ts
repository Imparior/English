// Download the whole backup as a file straight from the database. Used by the Backup screen's twin on the crash screen, which must work
// when React state, the app data provider or a screen is broken: it reads the stores itself and touches no app context.
import { backupFileName, buildBackup, markBackup, readStores, repos, serializeBackup } from '../storage';

export async function downloadBackupFile(now = Date.now()): Promise<string> {
  const text = serializeBackup(buildBackup(await readStores(repos.backend), now));
  const name = backupFileName(now);
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  await markBackup(repos.backend, now).catch(() => undefined);
  return name;
}
