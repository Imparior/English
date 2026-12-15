// Export of recordings for an AI: one audio file + one .txt (task text) per recording, a metadata.json and a README with the prompt, all in one zip.
// Pure (bytes in, bytes out). Nothing is sent anywhere; the learner shares the file himself.
import type { RecordingMeta } from '../storage/db';
import { zip, type ZipEntry } from './zip';

export const PACK_FORMAT = 'english-trainer-recordings';

export const extOf = (mime: string) => (mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : mime.includes('wav') ? 'wav' : 'webm');
const stamp = (ts: number) => new Date(ts).toISOString().slice(0, 16).replace(/[:T]/g, '-');
const safe = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 12);

/** `english-2026-12-15-08-24-H-1a2b3c4d` (no extension). Unique per recording id. */
export const recordingBaseName = (m: Pick<RecordingMeta, 'id' | 'ts' | 'mode'>) => `english-${stamp(m.ts)}-${safe(m.mode ?? 'X') || 'X'}-${safe(m.id.replace(/-/g, '')).slice(0, 8)}`;
export const recordingFileName = (m: Pick<RecordingMeta, 'id' | 'ts' | 'mode' | 'mime'>) => `${recordingBaseName(m)}.${extOf(m.mime)}`;

const MODE_EN: Record<string, string> = { F: 'shadowing (repeat after a reference voice)', G: 'quick spoken answer to a question', H: 'free speech on a topic', D: 'diagnostic: read a sentence aloud' };

/** Plain-text description of what the learner was asked to do (sent with the audio so the AI knows the task). English. */
export function recordingNote(m: RecordingMeta, patterns: Record<string, string> = {}): string {
  const lines = [
    `Recording: ${recordingFileName(m)}`, `Recording id: ${m.id}`, `Task type: ${MODE_EN[m.mode ?? ''] ?? 'free recording, no task'}`,
    `Length: ${(m.durationMs / 1000).toFixed(1)} s`,
  ];
  if (m.promptEn) lines.push(`Prompt (English): ${m.promptEn}`);
  if (m.promptRu) lines.push(`Prompt (Russian): ${m.promptRu}`);
  if (m.referenceText) lines.push(`Text the learner was asked to say: ${m.referenceText}`);
  if (m.constructionIds?.length) lines.push(`Target constructions: ${m.constructionIds.map((c) => (patterns[c] ? `${c} (${patterns[c]})` : c)).join(', ')}`);
  const a = m.analysis;
  if (a) {
    const f = (x: number | null, u: string) => (x === null ? 'not measured' : `${x} ${u}`);
    lines.push('Measured by the app (a rough signal processor, not a judge):',
      `- time to first speech: ${f(a.latencyMs, 'ms')}`, `- speech rate: ${f(a.speechRate, 'syllables/s')}`, `- pauses: ${a.pauseCount ?? 'not measured'}`,
      `- pitch range: ${f(a.pitchRangeSt, 'semitones')}`);
  }
  return `${lines.join('\n')}\n`;
}

export interface PackInput { meta: RecordingMeta; bytes: Uint8Array }

export function recordingsMetadata(items: RecordingMeta[], o: { now: number; appVersion?: string }) {
  return {
    format: PACK_FORMAT, v: 1, exportedAt: o.now, ...(o.appVersion ? { appVersion: o.appVersion } : {}),
    fields: {
      'recordings[].id': 'Recording id. An AI report refers to it as recordingId.', 'recordings[].audio': 'Audio file inside this zip.', 'recordings[].note': 'Text file with the task shown to the learner.',
      'recordings[].mode': 'F shadowing, G quick answer, H free speech, D diagnostic voice sample, absent = free recording.', 'recordings[].ts': 'Recorded at, ms since 1970 (UTC).',
      'recordings[].durationMs': 'Length in ms.', 'recordings[].promptEn': 'English prompt shown (G question, F phrase).', 'recordings[].promptRu': 'Russian prompt shown (H topic).',
      'recordings[].referenceText': 'The phrase the learner was asked to repeat or read aloud.', 'recordings[].constructionIds': 'Constructions the task was about.',
      'recordings[].analysis': 'Numbers measured by the app (units in the field names). null = not measured. They are signal measurements, not grades.',
    },
    recordings: items.map((m) => ({
      id: m.id, ts: m.ts, durationMs: m.durationMs, mime: m.mime, ...(m.mode ? { mode: m.mode } : {}),
      audio: `audio/${recordingFileName(m)}`, note: `prompts/${recordingBaseName(m)}.txt`,
      ...(m.promptEn ? { promptEn: m.promptEn } : {}), ...(m.promptRu ? { promptRu: m.promptRu } : {}), ...(m.referenceText ? { referenceText: m.referenceText } : {}),
      ...(m.constructionIds?.length ? { constructionIds: m.constructionIds } : {}), ...(m.attemptNo ? { attemptNo: m.attemptNo } : {}), ...(m.analysis ? { analysis: m.analysis } : {}),
    })),
  };
}

/** The zip entries (without compressing): audio/, prompts/, metadata.json, README.txt (the review prompt). */
export function packEntries(items: PackInput[], o: { now: number; readme: string; patterns?: Record<string, string>; appVersion?: string }): ZipEntry[] {
  const out: ZipEntry[] = [];
  const enc = new TextEncoder();
  for (const { meta, bytes } of items) {
    out.push({ name: `audio/${recordingFileName(meta)}`, data: bytes, mtime: meta.ts });
    out.push({ name: `prompts/${recordingBaseName(meta)}.txt`, data: enc.encode(recordingNote(meta, o.patterns)), mtime: meta.ts });
  }
  out.push({ name: 'metadata.json', data: enc.encode(JSON.stringify(recordingsMetadata(items.map((i) => i.meta), { now: o.now, ...(o.appVersion ? { appVersion: o.appVersion } : {}) }), null, 1)), mtime: o.now });
  out.push({ name: 'README.txt', data: enc.encode(o.readme), mtime: o.now });
  return out;
}

export const buildRecordingsPack = (items: PackInput[], o: Parameters<typeof packEntries>[1]): Uint8Array => zip(packEntries(items, o));
