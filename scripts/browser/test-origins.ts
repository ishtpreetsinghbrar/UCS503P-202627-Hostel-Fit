// Isolate shell tests from dev servers and avoid ambiguous localhost DNS fallback.
export const portalTestUrls = {
  admin: 'http://127.0.0.1:3310',
  web: 'http://127.0.0.1:3312',
} as const;
