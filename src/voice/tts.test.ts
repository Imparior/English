import { describe, expect, it } from 'vitest';
import { englishVoiceStatus, isEnUs, isEnglish, pickEnglishVoice } from './tts';

describe('English voice detection (M10)', () => {
  it('matches en-US and en_US in any case, with spaces around', () => {
    for (const l of ['en-US', 'en_US', 'EN-us', 'en_us', ' en-US ']) expect(isEnUs(l), l).toBe(true);
    for (const l of ['en-GB', 'ru-RU', 'en', 'eng-US', 'fr_US']) expect(isEnUs(l), l).toBe(false);
  });
  it('any English tag counts as English, other languages do not', () => {
    for (const l of ['en', 'en-GB', 'en_AU', 'EN']) expect(isEnglish(l), l).toBe(true);
    for (const l of ['ru-RU', 'enm', 'de_DE', '']) expect(isEnglish(l), l).toBe(false);
  });
  it('picks American English first (also as en_US from Android), then any English, else nothing', () => {
    const v = (lang: string) => ({ lang, name: lang });
    expect(pickEnglishVoice([v('en-GB'), v('en_US'), v('ru-RU')])?.name).toBe('en_US');
    expect(pickEnglishVoice([v('ru-RU'), v('en-GB')])?.name).toBe('en-GB');
    expect(pickEnglishVoice([v('ru-RU'), v('de-DE')])).toBeUndefined();
  });
  it('listening is planned unless the voice list is known and has no English voice', () => {
    expect(englishVoiceStatus([{ lang: 'ru-RU' }, { lang: 'en_US' }])).toBe('yes');
    expect(englishVoiceStatus([{ lang: 'ru-RU' }])).toBe('no');
    expect(englishVoiceStatus([])).toBe('unknown'); // Chrome has not loaded the list yet
    expect(englishVoiceStatus(null)).toBe('no'); // no speechSynthesis at all
  });
});
