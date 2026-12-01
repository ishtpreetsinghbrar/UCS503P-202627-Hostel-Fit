import { Client } from 'pg';

/** No DNS aliases, URL query overrides, remote hosts or arbitrary database names. */
export function localDatabaseUrl(env: NodeJS.ProcessEnv = process.env): URL {
  const url = URL.parse(env.DATABASE_URL ?? '');
  if (
    !url ||
    !['development', 'test'].includes(env.NODE_ENV ?? '') ||
    env.HOSTELFIT_ALLOW_LOCAL_DATABASE_WRITES !== '1' ||
    !['postgresql:', 'postgres:'].includes(url.protocol) ||
    !['127.0.0.1', '[::1]'].includes(url.hostname) ||
    (url.port !== '' && url.port !== '5432') ||
    url.search ||
    url.hash ||
    url.username !== 'hostelfit_dev' ||
    !url.password ||
    env.POSTGRES_USER !== 'hostelfit_dev' ||
    env.POSTGRES_DB !== 'hostelfit_dev' ||
    url.pathname !== '/hostelfit_dev'
  )
    throw new Error('Local database guard refused the operation');
  return url;
}

export async function connectLocal(
  env: NodeJS.ProcessEnv = process.env,
): Promise<Client> {
  const url = localDatabaseUrl(env);
  const client = new Client({
    connectionString: url.href,
    connectionTimeoutMillis: 5000,
  });
  try {
    await client.connect();
    const result = await client.query<{ db: string; usr: string }>(
      'SELECT current_database() AS db, current_user AS usr',
    );
    if (
      result.rows[0]?.db !== 'hostelfit_dev' ||
      result.rows[0]?.usr !== 'hostelfit_dev'
    )
      throw new Error('Unexpected database identity');
    return client;
  } catch {
    await client.end();
    throw new Error('Local PostgreSQL identity verification failed');
  }
}

export function temporaryDatabaseUrl(
  runId: string,
  env: NodeJS.ProcessEnv = process.env,
): URL {
  if (!/^[a-f0-9]{32}$/.test(runId))
    throw new Error('Invalid test run identifier');
  const url = localDatabaseUrl(env);
  url.pathname = `/hostelfit_test_${runId}`;
  return url;
}

export async function verifyTestDatabase(): Promise<string> {
  const runId = process.env.HOSTELFIT_TEST_RUN_ID ?? '';
  const url = temporaryDatabaseUrl(runId);
  if (process.env.TEST_DATABASE_URL !== url.href)
    throw new Error('Test URL mismatch');
  const client = new Client({ connectionString: url.href });
  try {
    await client.connect();
    const result = await client.query<{ marker: string }>(
      "SELECT shobj_description(oid, 'pg_database') AS marker FROM pg_database WHERE datname = current_database()",
    );
    if (result.rows[0]?.marker !== `HostelFit temporary test ${runId}`)
      throw new Error('Test database marker mismatch');
    return url.href;
  } finally {
    await client.end();
  }
}
