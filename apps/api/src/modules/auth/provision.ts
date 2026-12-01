import type { PrismaClient } from '@hostelfit/db';
import { emailSchema, passwordSchema } from '@hostelfit/contracts';
import { hashPassword } from './passwords.js';

/** Trusted CLI only. Creation-only: never silently promotes or activates an existing account. */
export async function provisionAdmin(
  db: PrismaClient,
  email: string,
  password: string,
): Promise<void> {
  const parsedEmail = emailSchema.parse(email);
  const passwordHash = await hashPassword(passwordSchema.parse(password));
  await db.user.create({
    data: {
      email: parsedEmail,
      normalizedEmail: parsedEmail.toLowerCase(),
      passwordHash,
      role: 'ADMIN',
      status: 'ACTIVE',
    },
  });
}
