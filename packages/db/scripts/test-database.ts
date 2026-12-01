import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { connectLocal, temporaryDatabaseUrl } from './local-guard.js';
import { createDatabase } from '../src/index.js';
import { seedDevelopment } from './seed-data.js';

const require = createRequire(import.meta.url);
const packageRoot = fileURLToPath(new URL('../', import.meta.url));
const workspaceRoot = fileURLToPath(new URL('../../../', import.meta.url));
async function runDatabase(
  suite:
    | 'baseline'
    | 'menu'
    | 'meals'
    | 'workouts'
    | 'student-browser'
    | 'admin-browser',
): Promise<void> {
  const runId = randomUUID().replaceAll('-', '');
  const name = `hostelfit_test_${runId}`;
  let created = false;
  const admin = await connectLocal();
  try {
    const url = temporaryDatabaseUrl(runId);
    // name and marker derive ONLY from the internal random UUID, never user input.
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    await admin.query(
      `COMMENT ON DATABASE "${name}" IS 'HostelFit temporary test ${runId}'`,
    );
    const migration = spawnSync(
      process.execPath,
      [
        join(dirname(require.resolve('prisma/package.json')), 'build/index.js'),
        'migrate',
        'deploy',
      ],
      {
        cwd: packageRoot,
        stdio: 'inherit',
        env: { ...process.env, DATABASE_URL: url.href },
      },
    );
    if (migration.status !== 0)
      throw new Error('Fresh database migration failed');
    const db = createDatabase(url.href);
    try {
      await seedDevelopment(db.client);
      await seedDevelopment(db.client);
      if (
        (await db.client.menuItem.count()) !== 48 ||
        (await db.client.user.count()) !== 2
      )
        throw new Error('Seed reconstruction or idempotency failed');
      process.stdout.write(
        'Fresh PostgreSQL reconstruction and repeated seed passed.\n',
      );
    } finally {
      await db.disconnect();
    }
    const tests = spawnSync(
      process.execPath,
      [
        join(dirname(require.resolve('vitest/package.json')), 'vitest.mjs'),
        'run',
        '--config',
        'vitest.db.config.ts',
        ...(suite === 'baseline'
          ? [
              '--exclude',
              'apps/api/test/student-browser.db.test.ts',
              '--exclude',
              'apps/api/test/admin-browser.db.test.ts',
              '--exclude',
              'apps/api/test/menu.db.test.ts',
              '--exclude',
              'apps/api/test/meals.db.test.ts',
              '--exclude',
              'apps/api/test/workouts.db.test.ts',
            ]
          : ['apps/api/test/' + suite + '.db.test.ts']),
      ],
      {
        cwd: workspaceRoot,
        stdio: 'inherit',
        env: {
          ...process.env,
          TEST_DATABASE_URL: url.href,
          HOSTELFIT_TEST_RUN_ID: runId,
        },
      },
    );
    if (tests.status !== 0) process.exitCode = tests.status ?? 1;
  } catch {
    process.stderr.write(
      'PostgreSQL reconstruction/test run failed. No database URL is logged.\n',
    );
    process.exitCode = 1;
  } finally {
    try {
      if (created) {
        const result = await admin.query<{ marker: string }>(
          "SELECT shobj_description(oid, 'pg_database') AS marker FROM pg_database WHERE datname = $1",
          [name],
        );
        if (result.rows[0]?.marker !== `HostelFit temporary test ${runId}`) {
          process.stderr.write('Cleanup refused: database marker mismatch.\n');
          process.exitCode = 1;
        } else {
          await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
          process.stdout.write(
            'Only this run’s temporary PostgreSQL database was removed.\n',
          );
        }
      }
    } finally {
      await admin.end();
    }
  }
}
// Immutable admin audit fixtures cannot be safely deleted between suites. Give
// Phase 5 its own marked database rather than weakening triggers or prior tests.
if (process.argv[2] === 'admin-browser') {
  await runDatabase('admin-browser');
} else if (process.argv[2] === 'student-browser') {
  await runDatabase('student-browser');
} else {
  await runDatabase('baseline');
  await runDatabase('menu');
  await runDatabase('meals');

  await runDatabase('workouts');
}
