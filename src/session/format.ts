// Russian formatting (copy rules: decimal comma, 24 h, dates "15 дек" / "Пн, 15 дек", true minus). Pure; the caller passes timestamps.
const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const WEEKDAYS = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

export function plural(n: number, one: string, few: string, many: string): string {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many;
}

export const shortDate = (ts: number) => { const d = new Date(ts); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
export const weekdayDate = (ts: number) => { const d = new Date(ts); return `${WEEKDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`; };
export const weekdayShort = (ts: number) => WEEKDAYS[new Date(ts).getDay()] as string;
export const clock = (ts: number) => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/** Local midnight of the day of `ts`. */
export const dayStart = (ts: number) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
/** Whole local days between two timestamps (b - a), by calendar day. */
export const daysBetween = (a: number, b: number) => Math.round((dayStart(b) - dayStart(a)) / 86_400_000);

/** "завтра", "через 3 дня", "сегодня" for a review at `due` seen from `now`. */
export function inDays(due: number, now: number): string {
  const n = Math.max(0, daysBetween(now, due));
  if (n === 0) return 'сегодня';
  if (n === 1) return 'завтра';
  return `через ${n} ${plural(n, 'день', 'дня', 'дней')}`;
}

/** m:ss for seconds (0 -> "0:00"). */
export const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
export const minutesWord = (n: number) => `${n} ${plural(n, 'минута', 'минуты', 'минут')}`;
export const decimal = (n: number, d = 1) => n.toFixed(d).replace('.', ',');
