export function readPublicConfig(apiUrl: string | undefined) {
  if (apiUrl === 'same-origin') {
    return { apiOrigin: '' } as const;
  }
  // The local shell works without a configured API. No request or credential is created.
  const apiOrigin = apiUrl ?? 'http://localhost:3001';
  let parsed: URL;
  try {
    parsed = new URL(apiOrigin);
  } catch {
    throw new Error('Invalid NEXT_PUBLIC_API_URL');
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
  if (
    parsed.origin !== apiOrigin ||
    !(parsed.protocol === 'https:' || (local && parsed.protocol === 'http:'))
  ) {
    throw new Error(
      'NEXT_PUBLIC_API_URL must be an HTTPS origin or a loopback HTTP origin',
    );
  }
  return { apiOrigin } as const;
}
