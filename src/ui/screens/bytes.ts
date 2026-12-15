/** "12,3 МБ" / "1,2 ГБ". */
export const mb = (n: number) => (n >= 1073741824 ? `${(n / 1073741824).toFixed(1).replace('.', ',')} ГБ` : `${(n / 1048576).toFixed(1).replace('.', ',')} МБ`);
