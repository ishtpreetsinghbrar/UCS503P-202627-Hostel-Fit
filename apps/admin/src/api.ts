import * as c from '@hostelfit/contracts';
import { readPublicConfig } from '../../web/src/config/public-env';
export const apiOrigin = readPublicConfig(
  process.env.NEXT_PUBLIC_API_URL,
).apiOrigin;
type Parser<T> = { parse(input: unknown): T };
let csrf: string | undefined;
const errors: Record<string, string> = {
  STALE_UPDATE:
    'Another administrator changed this record. Refresh and review the latest version before retrying.',
  MENU_IMMUTABLE: 'Only a draft can be edited.',
  MENU_CONFLICT:
    'A menu or catalogue constraint conflicts with this change. Review dates, positions and existing records.',
  INCOMPLETE_MENU:
    'Add at least one day and an item to every scheduled day before publishing.',
  INVALID_TIMEZONE: 'Enter a valid timezone such as Asia/Kolkata.',
  INVALID_CREDENTIALS: 'Check your email and password.',
  INACTIVE_CATALOGUE: 'This catalogue entry is inactive.',
  CSRF_REJECTED: 'The session changed. Reload and sign in again.',
};
export const message = (e: unknown) =>
  e instanceof Error ? e.message : 'Request failed.';
async function request<T>(
  path: string,
  schema: Parser<T>,
  init: RequestInit = {},
) {
  let res: Response;
  try {
    res = await fetch(apiOrigin + '/api/v1' + path, {
      ...init,
      credentials: 'include',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
    });
  } catch {
    throw Error('Connection interrupted. Check the service and retry.');
  }
  if (!res.ok) {
    if (
      (res.status === 401 || res.status === 403) &&
      path.startsWith('/admin/')
    )
      window.dispatchEvent(new Event('admin-session-ended'));
    if (path.startsWith('/admin/ai-lab') && res.status === 404)
      throw Error(
        'The local demo is disabled. Enable HOSTELFIT_MEALRANK_DEMO=1 in the development API environment and restart the API.',
      );
    const error = c.apiErrorSchema.safeParse(
      await res.json().catch(() => null),
    );
    throw Error(
      (error.success && errors[error.data.error.code]) ||
        (res.status === 429
          ? 'Too many requests. Wait a minute before retrying.'
          : res.status === 401
            ? 'Sign in to continue.'
            : 'The service could not complete this request. Review the form and retry.'),
    );
  }
  const result = await res.json();
  try {
    return schema.parse(result);
  } catch {
    throw Error('Unexpected service response. Refresh to try again.');
  }
}
export async function restore() {
  csrf = undefined;
  const token = (await request('/auth/csrf', c.csrfResponseSchema)).csrfToken;
  const session = await request('/auth/session', c.sessionResponseSchema);
  if (session.user.role !== 'ADMIN')
    throw Error('An administrator account is required.');
  csrf = token;
  return session.user;
}
export async function login(email: string, password: string) {
  const session = await request('/auth/login', c.sessionResponseSchema, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-HostelFit-Request': '1' },
    body: JSON.stringify({ email, password }),
  });
  if (session.user.role !== 'ADMIN')
    throw Error('An administrator account is required.');
}
export async function write<T>(
  path: string,
  method: string,
  body: unknown,
  schema: Parser<T>,
  token?: string,
  key?: string,
) {
  if (!csrf) throw Error('Sign in again to make a change.');
  return request(path, schema, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-HostelFit-Request': '1',
      'X-CSRF-Token': csrf,
      ...(token ? { 'If-Match': token } : {}),
      ...(key ? { 'Idempotency-Key': key } : {}),
    },
    body: JSON.stringify(body),
  });
}
export const logout = () =>
  write('/auth/logout', 'POST', {}, c.authSuccessSchema);
export const get = <T>(path: string, schema: Parser<T>) =>
  request('/admin/' + path, schema);
export const save = <T>(
  path: string,
  body: unknown,
  schema: Parser<T>,
  token?: string,
  method = 'POST',
  key?: string,
) => write('/admin/' + path, method, body, schema, token, key);
