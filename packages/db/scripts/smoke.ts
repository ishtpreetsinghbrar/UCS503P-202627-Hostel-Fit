import { createDatabase } from '../src/index.js';

async function smoke(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');
  const database = createDatabase(url);
  try {
    await database.connect();
    await database.client.$queryRaw`SELECT 1`;
    process.stdout.write('Database connection check passed.\n');
  } finally {
    await database.disconnect();
  }
}

void smoke().catch(() => {
  process.stderr.write(
    'Database connection check failed. Check local configuration and PostgreSQL.\n',
  );
  process.exitCode = 1;
});
