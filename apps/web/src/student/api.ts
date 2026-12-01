import * as c from '@hostelfit/contracts';
import { readPublicConfig } from '../config/public-env';

const base =
  readPublicConfig(process.env.NEXT_PUBLIC_API_URL).apiOrigin + '/api/v1';
export type Schema<T> = { parse(value: unknown): T };
const messages: Record<string, string> = {
  INVALID_CREDENTIALS: 'Check your email and password and try again.',
  PROFILE_INCOMPLETE: 'Complete the missing estimator inputs in Profile.',
  TARGET_RECALCULATION_REQUIRED: 'Your current target needs recalculation.',
  UNSUPPORTED_ESTIMATE: 'An estimate is unavailable for these inputs.',
  WEIGHT_CONFLICT:
    'This measurement changed or its time is already recorded. Reload the entry before editing.',
  MENU_NOT_PUBLISHED:
    'No menu has been published for this mess on the selected date. Choose another date to browse published meals.',
  INVALID_MEAL_DATE:
    'Choose a completed meal within the last seven days in the mess timezone.',
  INVALID_WORKOUT_DATE:
    'Choose a completed workout within the last seven days.',
  CSRF_REJECTED: 'The request could not be verified. Reload and try again.',
  IDEMPOTENCY_CONFLICT:
    'The request conflicts with an earlier submission. Check history before trying again.',
};
const fieldNames: Record<string, string> = {
  birthYear: 'birth year',
  heightCm: 'height in centimetres',
  weightKg: 'profile weight in kilograms',
  estimatorSex: 'estimator coefficient',
  activityLevel: 'activity level',
};
export class RequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    fields: string[] = [],
  ) {
    super(
      (messages[code] ??
        (status === 401
          ? 'Please sign in again.'
          : status === 403
            ? 'This action is unavailable for this account.'
            : status === 429
              ? 'Too many requests. Wait a minute and retry.'
              : status === 409
                ? 'The record or selection has changed. Reload and review it.'
                : status === 400
                  ? 'Check the entered values and try again.'
                  : 'Unable to complete the request. Please retry.')) +
        (fields.length
          ? ' In Profile & Goals, enter ' +
            fields
              .map((f) => fieldNames[f] ?? 'the requested value')
              .join(', ') +
            '.'
          : ''),
    );
  }
}
async function send<T>(
  path: string,
  schema: Schema<T>,
  init: RequestInit = {},
) {
  let response: Response;
  try {
    response = await fetch(base + path, {
      ...init,
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    });
  } catch {
    throw new Error('Cannot reach HostelFit. Check your connection and retry.');
  }
  if (!response.ok) {
    const error = c.apiErrorSchema.safeParse(
      await response.json().catch(() => null),
    );
    if (
      response.status === 401 &&
      location.pathname.startsWith('/student/') &&
      path !== '/auth/login'
    )
      window.dispatchEvent(new Event('session-expired'));
    throw new RequestError(
      response.status,
      error.success ? error.data.error.code : '',
      error.success ? error.data.error.missingFields : [],
    );
  }
  const value = response.status === 204 ? null : await response.json();
  try {
    return schema.parse(value);
  } catch {
    throw new Error(
      'The service returned an unexpected response. Please reload.',
    );
  }
}
let pageToken: string | undefined;
export async function read<T>(path: string, schema: Schema<T>) {
  if (path === '/auth/session') {
    // Bind mutations from this document to the restored session. A cookie switch
    // in another tab must not silently authorize an already-open edit form.
    pageToken = (await send('/auth/csrf', c.csrfResponseSchema)).csrfToken;
  }
  return send(path, schema);
}
export async function mutate<T>(
  path: string,
  method: string,
  body: unknown,
  schema: Schema<T>,
  headers: Record<string, string> = {},
) {
  const auth = path === '/auth/login' || path === '/auth/register';
  const csrf = auth
    ? {}
    : {
        'X-CSRF-Token':
          pageToken ??
          (await read('/auth/csrf', c.csrfResponseSchema)).csrfToken,
      };
  const result = await send(path, schema, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-HostelFit-Request': '1',
      ...csrf,
      ...headers,
    },
    body: JSON.stringify(body),
  });
  if (path.startsWith('/auth/') && path !== '/auth/register') {
    pageToken = undefined;
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel('hostelfit-session');
      channel.postMessage('changed');
      channel.close();
    }
  }
  return result;
}
export const removed = {
  parse: (v: unknown) => {
    if (v !== null) throw Error();
    return null;
  },
};
export const message = (e: unknown) =>
  e instanceof Error ? e.message : 'Unable to complete the request.';
export function localDay(zone?: string) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}
export function previousWeek(day: string) {
  return new Date(Date.parse(day) - 6 * 86400000).toISOString().slice(0, 10);
}
export function localInput(instant: Date) {
  return new Date(+instant - instant.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
export const title = (value: string) =>
  value
    .toLowerCase()
    .replaceAll('_', ' ')
    .replace(/^./, (x) => x.toUpperCase());
