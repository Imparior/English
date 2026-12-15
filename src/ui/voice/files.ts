// Browser file helpers: download, Web Share with files (audio + .txt prompt), clipboard. Used by the ai screen.
import { recordingFileName, recordingBaseName, recordingNote } from '../../voice';
import type { RecordingRow } from '../../storage';

export function downloadBlob(name: string, blob: Blob) {
  const u = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(u), 2000);
}

export const downloadRecording = (r: RecordingRow) => downloadBlob(recordingFileName(r), r.blob);

/** Web Share with the audio files and one .txt note per recording; falls back to downloading the audio (returns false). */
export async function shareRecordings(rows: RecordingRow[], patterns: Record<string, string> = {}): Promise<boolean> {
  const files = rows.flatMap((r) => [new File([r.blob], recordingFileName(r), { type: r.mime }), new File([recordingNote(r, patterns)], `${recordingBaseName(r)}.txt`, { type: 'text/plain' })]);
  if (navigator.canShare?.({ files })) {
    try { await navigator.share({ files, title: 'Записи English Trainer' }); } catch { /* cancelled */ }
    return true;
  }
  for (const r of rows) downloadRecording(r);
  return false;
}

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

export async function shareText(text: string, title: string): Promise<boolean> {
  if (!navigator.share) return false;
  try { await navigator.share({ text, title }); } catch { /* cancelled */ }
  return true;
}
