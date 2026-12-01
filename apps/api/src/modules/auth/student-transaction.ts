import type { Prisma, PrismaClient } from '@hostelfit/db';
import type { AuthContext } from '../auth/service.js';
import { AuthError } from '../auth/errors.js';

export function studentTransaction<T>(
  db: PrismaClient,
  context: AuthContext,
  clock: () => Date,
  write: boolean,
  work: (tx: Prisma.TransactionClient, now: Date) => Promise<T>,
) {
  if (context.role !== 'STUDENT') throw new AuthError('FORBIDDEN');
  return db.$transaction(
    async (tx) => {
      const id = context.userId;
      if (write)
        await tx.$queryRaw`SELECT id FROM "User" WHERE id=${id}::uuid FOR UPDATE`;
      else
        await tx.$queryRaw`SELECT id FROM "User" WHERE id=${id}::uuid FOR SHARE`;
      const now = clock();
      const session = await tx.authSession.findFirst({
        where: {
          id: context.sessionId,
          userId: id,
          revokedAt: null,
          expiresAt: { gt: now },
          user: { role: 'STUDENT', status: 'ACTIVE' },
        },
        select: { id: true },
      });
      if (!session) throw new AuthError('UNAUTHENTICATED');
      return work(tx, now);
    },
    { timeout: 10000 },
  );
}
