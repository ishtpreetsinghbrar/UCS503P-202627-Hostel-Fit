import { createHmac } from 'node:crypto';
import { AuthError } from './errors.js';

/** Bounded, process-local rolling windows; replace with a shared store before multi-replica deployment. */
export class AuthThrottle {
  private readonly entries = new Map<string, number[]>();
  constructor(
    private readonly secret: string,
    private readonly clock: () => number = Date.now,
  ) {}
  check(
    operation: 'login' | 'register' | 'change-password',
    ip: string,
    account: string,
  ): void {
    const now = this.clock();
    const window = 15 * 60_000;
    for (const [key, times] of this.entries) {
      const live = times.filter((time) => time > now - window);
      if (live.length) this.entries.set(key, live);
      else this.entries.delete(key);
    }
    const digest = createHmac('sha256', this.secret)
      .update('hostelfit-rate-v1:')
      .update(account)
      .digest('hex');
    const keys = [`${operation}:ip:${ip}`, `${operation}:account:${digest}`];
    const limits = operation === 'login' ? [10, 20] : [5, 5];
    if (
      this.entries.size + keys.filter((key) => !this.entries.has(key)).length >
      10000
    )
      throw new AuthError('RATE_LIMITED');
    for (const [index, key] of keys.entries()) {
      if (
        (!this.entries.has(key) && this.entries.size >= 10000) ||
        (this.entries.get(key)?.length ?? 0) >= (limits[index] ?? 5)
      )
        throw new AuthError('RATE_LIMITED');
    }
    for (const key of keys)
      this.entries.set(key, [...(this.entries.get(key) ?? []), now]);
  }
}
