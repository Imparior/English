import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { RecordingMeta } from '../storage/db';
import { buildRecordingsPack, packEntries, recordingBaseName, recordingFileName, recordingNote } from './pack';
import { crc32, unzip, zip } from './zip';

const enc = (s: string) => new TextEncoder().encode(s);

describe('zip writer (store)', () => {
  it('crc32 of "123456789" is the standard check value', () => expect(crc32(enc('123456789'))).toBe(0xcbf43926));

  it('round trip: names (UTF-8), bytes, empty file, binary', () => {
    const bin = new Uint8Array(70000).map((_, i) => (i * 31) % 256);
    const out = unzip(zip([{ name: 'a.txt', data: enc('hello') }, { name: 'папка/файл.txt', data: enc('привет') }, { name: 'empty', data: new Uint8Array(0) }, { name: 'bin/x.webm', data: bin }]));
    expect(out.map((e) => e.name)).toEqual(['a.txt', 'папка/файл.txt', 'empty', 'bin/x.webm']);
    expect(new TextDecoder().decode(out[1]!.data)).toBe('привет');
    expect(out[2]!.data.length).toBe(0);
    expect(out[3]!.data).toEqual(bin);
  });

  it('is deterministic and detects corruption', () => {
    const a = zip([{ name: 'x', data: enc('abc') }]);
    expect(zip([{ name: 'x', data: enc('abc') }])).toEqual(a);
    const bad = a.slice();
    bad[32] = (bad[32] as number) ^ 0xff; // a data byte
    expect(() => unzip(bad)).toThrow(/crc/);
    expect(() => unzip(enc('not a zip at all, definitely longer than 22 bytes'))).toThrow();
  });

  it('is a valid zip for the system unzip', () => {
    let have = true;
    try { execFileSync('unzip', ['-v'], { stdio: 'ignore' }); } catch { have = false; }
    if (!have) return;
    const dir = mkdtempSync(join(tmpdir(), 'zip-'));
    const f = join(dir, 'a.zip');
    writeFileSync(f, zip([{ name: 'audio/one.webm', data: new Uint8Array(5000).fill(7) }, { name: 'metadata.json', data: enc('{"a":1}') }]));
    const log = execFileSync('unzip', ['-t', f]).toString();
    expect(log).toMatch(/No errors detected/);
  });
});

const meta = (o: Partial<RecordingMeta> = {}): RecordingMeta => ({ id: '1a2b3c4d-0000-4000-8000-000000000000', ts: Date.UTC(2026, 11, 15, 8, 24), durationMs: 4200, mime: 'audio/webm;codecs=opus', size: 100, label: '', ...o });

describe('recordings pack', () => {
  it('names files by time, mode and id; the extension follows the mime', () => {
    expect(recordingBaseName(meta({ mode: 'F' }))).toBe('english-2026-12-15-08-24-F-1a2b3c4d');
    expect(recordingFileName(meta({ mode: 'H', mime: 'audio/mp4' }))).toMatch(/-H-1a2b3c4d\.m4a$/);
  });

  it('the note carries the task text and measured values in English', () => {
    const n = recordingNote(meta({ mode: 'G', promptEn: 'What did you use to do?', constructionIds: ['used-to'], analysis: { v: 1, analyzedAt: 1, latencyMs: 1800, speechSpanMs: 5000, phonationMs: 4000, pauseCount: 2, totalPauseMs: 900, longestPauseMs: 600, syllableCount: 14, speechRate: 2.8, articulationRate: 3.5, pitchMedianHz: 150, pitchRangeSt: 9, finalDirection: 'fall', finalChangeSt: -3, peakDbfs: -6, snrDb: 30, flags: [], notMeasured: [] } }), { 'used-to': 'used to + V' });
    expect(n).toContain('quick spoken answer');
    expect(n).toContain('What did you use to do?');
    expect(n).toContain('used-to (used to + V)');
    expect(n).toContain('time to first speech: 1800 ms');
  });

  it('a pack unzips into audio/, prompts/, metadata.json and README.txt that agree with each other', () => {
    const a = meta({ id: 'aaaaaaaa-1', mode: 'H', promptRu: 'Расскажи о работе.', ts: Date.UTC(2026, 11, 15, 8, 27) });
    const b = meta({ id: 'bbbbbbbb-2', mode: 'F', referenceText: 'Would you mind closing the window?' });
    const bytes = buildRecordingsPack([{ meta: a, bytes: new Uint8Array([1, 2, 3]) }, { meta: b, bytes: new Uint8Array([4, 5]) }], { now: Date.UTC(2026, 11, 15, 9), readme: 'PROMPT TEXT' });
    const files = unzip(bytes);
    const names = files.map((f) => f.name);
    expect(names).toEqual([`audio/${recordingFileName(a)}`, `prompts/${recordingBaseName(a)}.txt`, `audio/${recordingFileName(b)}`, `prompts/${recordingBaseName(b)}.txt`, 'metadata.json', 'README.txt']);
    const metaJson = JSON.parse(new TextDecoder().decode(files.find((f) => f.name === 'metadata.json')!.data));
    expect(metaJson.format).toBe('english-trainer-recordings');
    expect(metaJson.recordings.map((r: { audio: string }) => r.audio)).toEqual([names[0], names[2]]);
    expect(metaJson.recordings[0].promptRu).toBe('Расскажи о работе.');
    expect(new TextDecoder().decode(files.at(-1)!.data)).toBe('PROMPT TEXT');
    expect(files[0]!.data).toEqual(new Uint8Array([1, 2, 3]));
    expect(packEntries([], { now: 1, readme: 'r' }).map((e) => e.name)).toEqual(['metadata.json', 'README.txt']);
  });
});
