export const menuMealPeriods = [
  'BREAKFAST',
  'LUNCH',
  'DINNER',
  'SNACK',
] as const;
export function menuDateValid(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000'))
    return false;
  const instant = new Date(value + 'T00:00:00.000Z');
  return (
    Number.isFinite(instant.getTime()) &&
    instant.toISOString().slice(0, 10) === value
  );
}
export function menuTransitionAllowed(from: string, to: string): boolean {
  return (
    (from === 'DRAFT' && to === 'PUBLISHED') ||
    (from === 'PUBLISHED' && to === 'ARCHIVED')
  );
}
export function nutritionAvailability(
  calories: number | null,
): 'AVAILABLE' | 'UNAVAILABLE' {
  return calories === null ? 'UNAVAILABLE' : 'AVAILABLE';
}
