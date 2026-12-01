import { describe, expect, it } from 'vitest';
import { readPublicConfig } from './public-env';

describe('public website configuration', () => {
  it('supports local setup and an explicit HTTPS API origin', () => {
    expect(readPublicConfig(undefined).apiOrigin).toBe('http://localhost:3001');
    expect(readPublicConfig('https://api.example.test').apiOrigin).toBe(
      'https://api.example.test',
    );
  });
  it.each([
    'not-an-origin',
    'javascript:alert(1)',
    'http://api.example.test',
    'https://user:private-password@example.test',
    'https://api.example.test/path',
    'https://api.example.test?redirect=evil',
  ])('rejects unsafe public configuration: %s', (value) => {
    expect(() => readPublicConfig(value)).toThrow(/NEXT_PUBLIC_API_URL/);
    try {
      readPublicConfig(value);
    } catch (error) {
      expect(String(error)).not.toContain(value);
    }
  });
});
