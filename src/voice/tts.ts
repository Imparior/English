/** Speech output. Swap providers (pre-rendered neural audio later) without touching screens. */
export const RATES = [0.6, 0.75, 0.9, 1, 1.15] as const;
export interface TtsProvider {
  readonly id: string;
  available(): boolean;
  speak(text: string, rate: number): Promise<void>;
  cancel(): void;
}

/** BCP 47 tags come as `en-US` (Chrome desktop, iOS) or `en_US` (Android), in any case. */
export const normLang = (lang: string): string => lang.trim().toLowerCase().replace(/_/g, '-');
export const isEnUs = (lang: string): boolean => normLang(lang) === 'en-us';
export const isEnglish = (lang: string): boolean => /^en(-|$)/.test(normLang(lang));

/** American English first, then any English voice; undefined when the device has none. */
export function pickEnglishVoice<V extends { lang: string }>(voices: readonly V[]): V | undefined {
  return voices.find((v) => isEnUs(v.lang)) ?? voices.find((v) => isEnglish(v.lang));
}

/** 'yes' / 'no' when the voice list is known, 'unknown' while the browser has not loaded it yet (Chrome fills it late). Only 'no' is a reason not to plan listening. */
export function englishVoiceStatus(voices: readonly { lang: string }[] | null): 'yes' | 'no' | 'unknown' {
  if (voices === null) return 'no';
  if (voices.length === 0) return 'unknown';
  return voices.some((v) => isEnglish(v.lang)) ? 'yes' : 'no';
}

const hasSynth = () => typeof speechSynthesis !== 'undefined';
/** Does this device have a voice that can read English? 'unknown' until the voice list is loaded. */
export const deviceEnglishVoice = (): 'yes' | 'no' | 'unknown' => (hasSynth() ? englishVoiceStatus(speechSynthesis.getVoices()) : englishVoiceStatus(null));

export class SystemTts implements TtsProvider {
  readonly id = 'system';
  available() { return hasSynth(); }
  speak(text: string, rate: number): Promise<void> {
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US'; u.rate = rate;
      const v = pickEnglishVoice(speechSynthesis.getVoices());
      if (v) u.voice = v;
      u.onend = () => resolve(); u.onerror = () => resolve();
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    });
  }
  cancel() { speechSynthesis.cancel(); }
}
