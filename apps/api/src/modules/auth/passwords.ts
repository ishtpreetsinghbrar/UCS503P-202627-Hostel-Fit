import { randomBytes } from 'node:crypto';
import * as argon2 from 'argon2';
import { AuthError } from './errors.js';

// Same production-strength profile in tests; no environment can lower its cost.
export const passwordParameters = {
  type: argon2.argon2id,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1,
  hashLength: 32,
} as const;
let active = 0;
async function bounded<T>(work: () => Promise<T>): Promise<T> {
  if (active >= 4) throw new AuthError('AUTH_BUSY');
  active++;
  try {
    return await work();
  } finally {
    active--;
  }
}
export const hashPassword = (password: string): Promise<string> =>
  bounded(() => argon2.hash(password, passwordParameters));
let dummy: Promise<string> | undefined;
export function initializePasswordVerifier(): Promise<string> {
  dummy ??= hashPassword(randomBytes(32).toString('hex'));
  return dummy;
}
export async function verifyPassword(
  hash: string | null,
  password: string,
): Promise<boolean> {
  const encoded = hash ?? (await initializePasswordVerifier());
  const valid = await bounded(() => argon2.verify(encoded, password));
  return hash !== null && valid;
}
