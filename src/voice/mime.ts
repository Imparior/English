const CANDIDATES = ['audio/webm;codecs=opus', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'];
/** First container the browser can record; '' means let the browser choose. */
export function pickMime(isSupported: (m: string) => boolean): string {
  return CANDIDATES.find(isSupported) ?? '';
}
