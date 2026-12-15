/** Speech output. Swap providers (pre-rendered neural audio later) without touching screens. */
export const RATES = [0.6, 0.75, 0.9, 1, 1.15] as const;
export interface TtsProvider {
  readonly id: string;
  available(): boolean;
  speak(text: string, rate: number): Promise<void>;
  cancel(): void;
}
export class SystemTts implements TtsProvider {
  readonly id = 'system';
  available() { return typeof speechSynthesis !== 'undefined'; }
  speak(text: string, rate: number): Promise<void> {
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US'; u.rate = rate;
      const v = speechSynthesis.getVoices().find((x) => x.lang === 'en-US');
      if (v) u.voice = v;
      u.onend = () => resolve(); u.onerror = () => resolve();
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    });
  }
  cancel() { speechSynthesis.cancel(); }
}
