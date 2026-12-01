import { describe, expect, it } from 'vitest';
import { passwordSchema, registerRequestSchema } from '@hostelfit/contracts';
import { parseServerEnv } from '../../config/env.js';
import { requireStudentOwner } from './guards.js';
import { AuthThrottle } from './throttle.js';

const valid = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://test:test@127.0.0.1/db',
  CSRF_SECRET: '0123456789abcdef'.repeat(4),
  CORS_ORIGINS: 'https://student.example.test',
};
describe('auth policy boundaries', () => {
  it.each([
    { CSRF_SECRET: undefined },
    { CSRF_SECRET: '0'.repeat(64) },
    { SESSION_COOKIE_SECURE: 'false' },
    { SESSION_TTL_SECONDS: '99999999' },
    { SESSION_TTL_SECONDS: '0' },
    { CORS_ORIGINS: '*' },
    { CORS_ORIGINS: '' },
  ])('fails closed on insecure production policy %j', (override) => {
    expect(() => parseServerEnv({ ...valid, ...override })).toThrow(
      'Invalid server configuration',
    );
  });
  it('allows long Unicode passphrases without truncating or trimming', () => {
    const password = ` ${'🔒'.repeat(15)} with spaces `;
    expect(passwordSchema.parse(password)).toBe(password);
    expect(
      registerRequestSchema.parse({
        email: ' Mixed@Example.invalid ',
        password,
      }).email,
    ).toBe('Mixed@Example.invalid');
    expect(passwordSchema.safeParse('\uD800'.repeat(16)).success).toBe(false);
    expect(passwordSchema.safeParse('a'.repeat(129)).success).toBe(false);
  });
  it('enforces ownership independently of administrator permission', () => {
    expect(() => requireStudentOwner(null, 'one')).toThrow(
      'Authentication required',
    );
    expect(() =>
      requireStudentOwner(
        { userId: 'one', role: 'STUDENT', sessionId: 'session' },
        'two',
      ),
    ).toThrow('Access denied');
    expect(() =>
      requireStudentOwner(
        { userId: 'one', role: 'ADMIN', sessionId: 'session' },
        'one',
      ),
    ).toThrow('Access denied');
    expect(() =>
      requireStudentOwner(
        { userId: 'one', role: 'STUDENT', sessionId: 'session' },
        'one',
      ),
    ).not.toThrow();
  });
  it('limits a distributed account signal and releases rolling windows without permanent lockout', () => {
    let now = 0;
    const throttle = new AuthThrottle(valid.CSRF_SECRET, () => now);
    for (let i = 0; i < 20; i++)
      throttle.check('login', `ip-${i}`, 'normalized-account');
    expect(() =>
      throttle.check('login', 'fresh-ip', 'normalized-account'),
    ).toThrow('Too many requests');
    now = 15 * 60000 + 1;
    expect(() =>
      throttle.check('login', 'fresh-ip', 'normalized-account'),
    ).not.toThrow();
  });
});
