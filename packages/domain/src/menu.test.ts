import { expect, it } from 'vitest';
import {
  menuDateValid,
  menuTransitionAllowed,
  nutritionAvailability,
} from './menu';
it.each(['2026-09-09', '2024-02-29', '2030-12-31'])(
  'accepts date-only %s',
  (value) => expect(menuDateValid(value)).toBe(true),
);
it.each([
  '2026-02-29',
  '2026-02-30',
  '2026-13-01',
  '2026-00-01',
  '0000-01-01',
  '2026-01-01T00:00:00Z',
  '09/09/2026',
  '2026-1-1',
  '',
])('rejects invalid date %s', (value) =>
  expect(menuDateValid(value)).toBe(false),
);
it.each([
  ['DRAFT', 'PUBLISHED', true],
  ['PUBLISHED', 'ARCHIVED', true],
  ['DRAFT', 'ARCHIVED', false],
  ['ARCHIVED', 'PUBLISHED', false],
  ['PUBLISHED', 'DRAFT', false],
  ['PUBLISHED', 'PUBLISHED', false],
  ['unknown', 'PUBLISHED', false],
] as const)('transition %s to %s is %s', (from, to, result) =>
  expect(menuTransitionAllowed(from, to)).toBe(result),
);
it('keeps zero calories distinct from unavailable', () => {
  expect(nutritionAvailability(0)).toBe('AVAILABLE');
  expect(nutritionAvailability(null)).toBe('UNAVAILABLE');
  expect(nutritionAvailability(100)).toBe('AVAILABLE');
});
