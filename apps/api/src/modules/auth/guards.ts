import { createHmac, timingSafeEqual } from 'node:crypto';
import type { FastifyRequest, FastifyReply } from 'fastify';
import type { ServerEnv } from '../../config/env.js';
import type { AuthContext, AuthService } from './service.js';
import { AuthError } from './errors.js';

declare module 'fastify' {
  interface FastifyRequest {
    auth: AuthContext | null;
  }
}
export const cookieName = (env: ServerEnv): string =>
  env.NODE_ENV === 'production'
    ? '__Host-hostelfit_session'
    : 'hostelfit_session';
export const cookieOptions = (env: ServerEnv) => ({
  path: '/',
  httpOnly: true,
  secure: env.SESSION_COOKIE_SECURE ?? env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
});
export const clearSessionCookie = (
  reply: FastifyReply,
  env: ServerEnv,
): void => {
  reply.clearCookie(cookieName(env), cookieOptions(env));
};
export const csrfToken = (context: AuthContext, secret: string): string =>
  createHmac('sha256', Buffer.from(secret, 'hex'))
    .update(`hostelfit-csrf-v1:${context.sessionId}`)
    .digest('hex');
export function requireCsrf(request: FastifyRequest, env: ServerEnv): void {
  const token = request.headers['x-csrf-token'];
  if (
    !request.auth ||
    typeof token !== 'string' ||
    !/^[a-f0-9]{64}$/.test(token) ||
    !timingSafeEqual(
      Buffer.from(token, 'hex'),
      Buffer.from(csrfToken(request.auth, env.CSRF_SECRET), 'hex'),
    )
  )
    throw new AuthError('CSRF_REJECTED');
}
export function requireBrowserMutation(
  request: FastifyRequest,
  env: ServerEnv,
): void {
  if (
    !request.headers.origin ||
    !env.CORS_ORIGINS.includes(request.headers.origin) ||
    request.headers['x-hostelfit-request'] !== '1' ||
    !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(
      request.headers['content-type'] ?? '',
    )
  )
    throw new AuthError('CSRF_REJECTED');
}
export function requireAuthenticatedUser(service: AuthService, env: ServerEnv) {
  return async (request: FastifyRequest): Promise<void> => {
    request.auth = await service.authenticate(request.cookies[cookieName(env)]);
  };
}
export function requireRole(role: AuthContext['role']) {
  return async (request: FastifyRequest): Promise<void> => {
    if (!request.auth) throw new AuthError('UNAUTHENTICATED');
    if (request.auth.role !== role) throw new AuthError('FORBIDDEN');
  };
}
export const requireAdmin = requireRole('ADMIN');
/** Menu administrators are deliberately NOT owners of student fitness records. */
export function requireStudentOwner(
  context: AuthContext | null,
  ownerId: string,
): void {
  if (!context) throw new AuthError('UNAUTHENTICATED');
  if (context.role !== 'STUDENT' || context.userId !== ownerId)
    throw new AuthError('FORBIDDEN');
}
