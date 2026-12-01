import { describe, it, expect } from 'vitest';
import { calories } from './presentation';
import { RequestError } from './api';

describe('student-facing values', () => {
  it('keeps unknown, zero and signed calorie values distinct', () => {
    expect(calories(null, 'Unknown')).toBe('Unknown');
    expect(calories('0.00')).toBe('0');
    expect(calories('-1234.50')).toBe('-1,234.5');
    expect(calories('63.05')).toBe('63.05');
  });
  it('names missing profile fields in terms a student can act on', () => {
    const message = new RequestError(422, 'PROFILE_INCOMPLETE', [
      'birthYear',
      'heightCm',
      'weightKg',
      'estimatorSex',
      'activityLevel',
    ]).message;
    expect(message).toContain(
      'enter birth year, height in centimetres, profile weight in kilograms, estimator coefficient, activity level',
    );
  });
});
