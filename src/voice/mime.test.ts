import { expect, it } from 'vitest';
import { pickMime } from './mime';
it('prefers webm/opus', () => expect(pickMime(() => true)).toBe('audio/webm;codecs=opus'));
it('falls back to mp4 on Safari-like', () => expect(pickMime((m) => m.startsWith('audio/mp4'))).toBe('audio/mp4;codecs=mp4a.40.2'));
it('returns empty when nothing is supported', () => expect(pickMime(() => false)).toBe(''));
