import { menuMealPeriods } from './menu';
export function preferenceFeatures(
  period: (typeof menuMealPeriods)[number],
  previous: 'LIKE' | 'DISLIKE' | 'NEUTRAL' | null,
) {
  return [
    ...menuMealPeriods.map((p) => Number(p === period)),
    previous === 'LIKE' ? 1 : previous === 'DISLIKE' ? -1 : 0,
    Number(previous === null),
  ];
}
