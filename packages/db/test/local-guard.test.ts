import { describe, expect, it } from 'vitest';
import {
  localDatabaseUrl,
  temporaryDatabaseUrl,
} from '../scripts/local-guard.js';

const valid = {
  NODE_ENV: 'development',
  HOSTELFIT_ALLOW_LOCAL_DATABASE_WRITES: '1',
  POSTGRES_USER: 'hostelfit_dev',
  POSTGRES_DB: 'hostelfit_dev',
  DATABASE_URL:
    'postgresql://hostelfit_dev:synthetic@127.0.0.1:5432/hostelfit_dev',
};
describe('development database safety guard', () => {
  it('accepts only the explicit local development destination', () => {
    expect(localDatabaseUrl(valid).hostname).toBe('127.0.0.1');
  });
  it.each([
    { NODE_ENV: 'production' },
    { HOSTELFIT_ALLOW_LOCAL_DATABASE_WRITES: '0' },
    {
      DATABASE_URL: valid.DATABASE_URL.replace(
        '127.0.0.1',
        'database.example.com',
      ),
    },
    { DATABASE_URL: valid.DATABASE_URL.replace('127.0.0.1', 'localhost') },
    { DATABASE_URL: valid.DATABASE_URL.replace('5432', '6432') },
    { DATABASE_URL: `${valid.DATABASE_URL}?host=production.example.com` },
    { DATABASE_URL: `${valid.DATABASE_URL}#ignored` },
    {
      DATABASE_URL: valid.DATABASE_URL.replace('/hostelfit_dev', '/production'),
    },
    { DATABASE_URL: valid.DATABASE_URL.replace('postgresql:', 'sqlite:') },
    { POSTGRES_USER: 'production' },
    { POSTGRES_DB: 'production' },
  ])('refuses unsafe configuration %j', (override) => {
    expect(() => localDatabaseUrl({ ...valid, ...override })).toThrow(
      'guard refused',
    );
  });
  it('cannot turn an arbitrary name into a cleanup target', () => {
    expect(() => temporaryDatabaseUrl('hostelfit_dev', valid)).toThrow(
      'Invalid test run',
    );
    expect(temporaryDatabaseUrl('a'.repeat(32), valid).pathname).toBe(
      `/hostelfit_test_${'a'.repeat(32)}`,
    );
  });
});
