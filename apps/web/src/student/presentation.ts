// The API supplies validated fixed-point values. Format only at the display boundary.
const kcal = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
export function calories(value: string | number | null, unavailable = '—') {
  return value === null ? unavailable : kcal.format(Number(value));
}
