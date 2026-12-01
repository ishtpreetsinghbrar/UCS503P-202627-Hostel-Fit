import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';
export type { Prisma, PrismaClient } from './generated/prisma/client.js';

/** One client per API process; connect on startup and disconnect in its close hook. */
export function createDatabase(connectionString: string) {
  const url = URL.parse(connectionString);
  if (!url || !['postgresql:', 'postgres:'].includes(url.protocol))
    throw new Error('Invalid database protocol');
  const adapter = new PrismaPg({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 5000,
  });
  const client = new PrismaClient({ adapter, log: [] });
  return {
    client,
    connect: () => client.$connect(),
    disconnect: () => client.$disconnect(),
  };
}
