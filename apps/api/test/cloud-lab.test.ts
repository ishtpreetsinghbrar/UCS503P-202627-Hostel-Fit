import { expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseServerEnv } from '../src/config/env.js';
import { AuthService } from '../src/modules/auth/service.js';

it('protects the production cloud research lab', async () => {
  const env = parseServerEnv({
    NODE_ENV: 'production',
    HOSTELFIT_MEALRANK_DEMO: '0',
    HOSTELFIT_CLOUD_LAB: '1',
    DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
    CSRF_SECRET: '0123456789abcdef'.repeat(4),
    SESSION_COOKIE_SECURE: 'true',
    CORS_ORIGINS: 'https://admin.example.test',
  });

  const app = await buildApp(env, { logger: false });

  const routes = ['/api/v1/admin/ai-lab', '/api/v1/admin/ai-lab/research'];

  try {
    for (const url of routes) {
      expect((await app.inject(url)).statusCode).toBe(401);
    }

    const auth = vi.spyOn(AuthService.prototype, 'authenticate');

    auth.mockResolvedValue({
      userId: 'test-student',
      sessionId: 'test-session',
      role: 'STUDENT',
    });

    for (const url of routes) {
      expect((await app.inject(url)).statusCode).toBe(403);
    }

    auth.mockResolvedValue({
      userId: 'test-admin',
      sessionId: 'test-session',
      role: 'ADMIN',
    });

    for (const url of routes) {
      expect((await app.inject(url)).statusCode).toBe(200);
    }

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/ai-lab/simulate',
      payload: {},
    });

    expect(response.statusCode).toBe(403);
  } finally {
    vi.restoreAllMocks();
    await app.close();
  }
});
