import { connectLocal, localDatabaseUrl } from './local-guard.js';
import { createDatabase } from '../src/index.js';
import { seedDevelopment } from './seed-data.js';

try {
  const connection = await connectLocal();
  await connection.end();
  const db = createDatabase(localDatabaseUrl().href);
  try {
    await seedDevelopment(db.client);
    process.stdout.write(
      'Development synthetic seed complete. Both identities are disabled without login credentials.\n',
    );
  } finally {
    await db.disconnect();
  }
} catch {
  process.stderr.write(
    'Seed failed or local database guard refused. No credentials are printed.\n',
  );
  process.exitCode = 1;
}
