import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { connectLocal } from './local-guard.js';

try {
  const args = process.argv.slice(2);
  const deploy = args.length === 1 && args[0] === 'deploy';
  const development =
    args.length === 2 &&
    args[0] === '--name' &&
    /^[a-z0-9_]+$/.test(args[1] ?? '');
  if (!deploy && !development)
    throw new Error('Use deploy or --name descriptive_name');
  const connection = await connectLocal();
  await connection.end();
  const require = createRequire(import.meta.url);
  const result = spawnSync(
    process.execPath,
    [
      join(dirname(require.resolve('prisma/package.json')), 'build/index.js'),
      'migrate',
      ...(deploy ? ['deploy'] : ['dev', ...args]),
    ],
    { stdio: 'inherit' },
  );
  process.exitCode = result.status ?? 1;
} catch {
  process.stderr.write(
    'Migration refused. Use the documented local development database, explicit write opt-in and supported arguments.\n',
  );
  process.exitCode = 1;
}
