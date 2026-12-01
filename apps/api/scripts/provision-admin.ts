import { createInterface, emitKeypressEvents } from 'node:readline';
import { createDatabase } from '@hostelfit/db';
import { emailSchema, passwordSchema } from '@hostelfit/contracts';
import {
  connectLocal,
  localDatabaseUrl,
} from '../../../packages/db/scripts/local-guard.js';
import { provisionAdmin } from '../src/modules/auth/provision.js';

async function hiddenPassword(): Promise<string> {
  if (!process.stdin.isTTY || !process.stdout.isTTY)
    throw new Error('Interactive terminal required');
  process.stdout.write('Password (hidden, 15–128 characters): ');
  emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  return new Promise((resolve, reject) => {
    let value = '';
    const finish = () => {
      process.stdin.removeListener('keypress', onKey);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write('\n');
    };
    const onKey = (
      text: string | undefined,
      key: { name?: string; ctrl?: boolean },
    ) => {
      if (key.ctrl && key.name === 'c') {
        finish();
        reject(new Error('Cancelled'));
      } else if (key.name === 'return') {
        finish();
        resolve(value);
      } else if (key.name === 'backspace')
        value = Array.from(value).slice(0, -1).join('');
      else if (text && !key.ctrl && !text.includes('\u001b')) {
        value += text;
        if (value.length > 256) {
          finish();
          reject(new Error('Password too long'));
        }
      }
    };
    process.stdin.on('keypress', onKey);
  });
}

try {
  if (process.argv.length !== 2 || !process.stdin.isTTY)
    throw new Error('Use an interactive terminal without password arguments');
  const connection = await connectLocal();
  await connection.end();
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const email = await new Promise<string>((resolve) =>
    rl.question('New administrator email: ', resolve),
  );
  rl.close();
  const parsedEmail = emailSchema.parse(email);
  const password = passwordSchema.parse(await hiddenPassword());
  process.stdout.write('Confirm password.\n');
  if (password !== (await hiddenPassword()))
    throw new Error('Passwords differ');
  const db = createDatabase(localDatabaseUrl().href);
  try {
    await provisionAdmin(db.client, parsedEmail, password);
    process.stdout.write(
      'Administrator created. No existing identity was changed.\n',
    );
  } finally {
    await db.disconnect();
  }
} catch {
  process.stderr.write(
    'Provisioning refused or failed. Use the approved local database and an interactive terminal, valid email, matching policy-compliant passwords and a new identity.\n',
  );
  process.exitCode = 1;
}
