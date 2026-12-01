import { join, relative, isAbsolute, resolve } from 'node:path';
import { homedir } from 'node:os';
import { createDatabase } from '@hostelfit/db';
import { fileURLToPath } from 'node:url';
import {
  connectLocal,
  localDatabaseUrl,
} from '../../../packages/db/scripts/local-guard.js';
import { dataset, writeDataset } from './preference-dataset.js';
async function main() {
  const hex = process.env.HOSTELFIT_RESEARCH_KEY;
  if (
    process.argv.slice(2).join(' ') !== '--participant-derived' ||
    process.env.NODE_ENV !== 'development' ||
    !hex ||
    !/^[a-f0-9]{64}$/i.test(hex)
  )
    throw Error();
  const root = resolve(
    process.env.LOCALAPPDATA ?? join(homedir(), '.local', 'share'),
    'HostelFit',
    'research-exports',
  );
  const rel = relative(
    fileURLToPath(new URL('../../../', import.meta.url)),
    root,
  );
  if (
    !rel.startsWith('..' + (process.platform === 'win32' ? '\\' : '/')) &&
    !isAbsolute(rel)
  )
    throw Error();
  const check = await connectLocal();
  await check.end();
  const db = createDatabase(localDatabaseUrl().href);
  try {
    await db.client.$transaction(
      async (tx) => {
        const result = await dataset(
          tx,
          Buffer.from(hex, 'hex'),
          'PARTICIPANT_DERIVED',
          new Date(),
        );
        await writeDataset(root, result);
      },
      { timeout: 30000 },
    );
    console.log(
      'Versioned dataset and manifest written to the local research-exports directory.',
    );
  } finally {
    await db.disconnect();
  }
}
main().catch(() => {
  console.error(
    'Export refused or incomplete. Check local authorization, key and output directory.',
  );
  process.exitCode = 1;
});
