import { describe, expect, it } from 'vitest';
import { parseServerEnv } from './env.js';

const valid = {
  CSRF_SECRET: '0123456789abcdef'.repeat(4),
  DATABASE_URL: 'postgresql://local:local@localhost:5432/local',
};
describe('server environment validation', () => {
  it('defaults to loopback and no allowed CORS origins', () => {
    expect(parseServerEnv(valid)).toMatchObject({
      API_HOST: '127.0.0.1',
      API_PORT: 3001,
      CORS_ORIGINS: [],
    });
  });
  it.each([
    { API_PORT: '0' },
    { API_PORT: 'oops' },
    { CORS_ORIGINS: '*' },
    { CORS_ORIGINS: 'https://example.test/path' },
    { DATABASE_URL: 'https://example.test' },
    { NODE_ENV: 'production', CORS_ORIGINS: 'http://localhost:3000' },
    { NODE_ENV: 'production', LOG_LEVEL: 'debug' },
  ])('rejects unsafe configuration: %j', (overrides) => {
    expect(() => parseServerEnv({ ...valid, ...overrides })).toThrow(
      'Invalid server configuration',
    );
  });
  it('does not expose invalid secrets in validation errors', () => {
    expect(() =>
      parseServerEnv({ ...valid, DATABASE_URL: 'private-secret' }),
    ).toThrow('Invalid server configuration: DATABASE_URL');
  });
  it('requires database configuration without requiring a live database', () => {
    expect(() => parseServerEnv({})).toThrow('DATABASE_URL');
  });
});
