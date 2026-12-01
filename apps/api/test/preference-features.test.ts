import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { preferenceFeatures } from '@hostelfit/domain';
const cases = JSON.parse(
  readFileSync(
    new URL(
      '../../../ml/reference/preference-v1/features.json',
      import.meta.url,
    ),
    'utf8',
  ),
) as {
  period: Parameters<typeof preferenceFeatures>[0];
  previous: Parameters<typeof preferenceFeatures>[1];
  vector: number[];
}[];
it.each(cases)('encodes $period and $previous in positional schema v1', (row) =>
  expect(preferenceFeatures(row.period, row.previous)).toEqual(row.vector),
);
