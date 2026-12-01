import { createHash, randomBytes } from 'node:crypto';
import type { PrismaClient, Prisma } from '@hostelfit/db';
import type { AuthIdentity } from '@hostelfit/contracts';
import { AuthError } from './errors.js';
import { hashPassword, verifyPassword } from './passwords.js';

export const digestCredential = (raw: string): string =>
  createHash('sha256').update(raw).digest('hex');
export type AuthContext = {
  userId: string;
  role: AuthIdentity['role'];
  sessionId: string;
};
const safeUser = (user: AuthIdentity): AuthIdentity => ({
  id: user.id,
  email: user.email,
  role: user.role,
});
type Tx = Prisma.TransactionClient;

export class AuthService {
  constructor(
    private readonly db: PrismaClient,
    private readonly ttl: number,
    private readonly now = () => new Date(),
  ) {}
  async register(email: string, password: string): Promise<AuthIdentity> {
    const passwordHash = await hashPassword(password);
    try {
      return safeUser(
        await this.db.user.create({
          data: {
            email,
            normalizedEmail: email.toLowerCase(),
            passwordHash,
            role: 'STUDENT',
            status: 'ACTIVE',
          },
        }),
      );
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2002'
      )
        throw new AuthError('REGISTRATION_REJECTED');
      throw error;
    }
  }
  private async lockUser(tx: Tx, userId: string): Promise<void> {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
  }
  async login(email: string, password: string) {
    const candidate = await this.db.user.findUnique({
      where: { normalizedEmail: email.toLowerCase() },
    });
    const valid = await verifyPassword(
      candidate?.passwordHash ?? null,
      password,
    );
    if (!candidate || !valid || candidate.status !== 'ACTIVE')
      throw new AuthError('INVALID_CREDENTIALS');
    return this.db.$transaction(async (tx) => {
      await this.lockUser(tx, candidate.id);
      const current = await tx.user.findUnique({ where: { id: candidate.id } });
      if (
        !current ||
        current.status !== 'ACTIVE' ||
        current.passwordHash !== candidate.passwordHash
      )
        throw new AuthError('INVALID_CREDENTIALS');
      const raw = randomBytes(32).toString('base64url');
      const maxAge =
        current.role === 'ADMIN' ? Math.min(this.ttl, 28800) : this.ttl;
      const createdAt = this.now();
      await tx.authSession.create({
        data: {
          userId: current.id,
          credentialHash: digestCredential(raw),
          createdAt,
          expiresAt: new Date(createdAt.getTime() + maxAge * 1000),
        },
      });
      return { raw, maxAge, user: safeUser(current) };
    });
  }
  async authenticate(raw: string | undefined): Promise<AuthContext> {
    if (!raw || !/^[A-Za-z0-9_-]{43}$/.test(raw))
      throw new AuthError('UNAUTHENTICATED');
    const session = await this.db.authSession.findUnique({
      where: { credentialHash: digestCredential(raw) },
      select: {
        id: true,
        userId: true,
        expiresAt: true,
        revokedAt: true,
        user: { select: { role: true, status: true } },
      },
    });
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= this.now() ||
      session.user.status !== 'ACTIVE'
    )
      throw new AuthError('UNAUTHENTICATED');
    return {
      userId: session.userId,
      role: session.user.role,
      sessionId: session.id,
    };
  }
  async identity(context: AuthContext): Promise<AuthIdentity> {
    const user = await this.db.user.findUnique({
      where: { id: context.userId },
      select: { id: true, email: true, role: true, status: true },
    });
    if (!user || user.status !== 'ACTIVE')
      throw new AuthError('UNAUTHENTICATED');
    return safeUser(user);
  }
  private async validateLocked(tx: Tx, context: AuthContext): Promise<void> {
    await this.lockUser(tx, context.userId);
    const session = await tx.authSession.findFirst({
      where: {
        id: context.sessionId,
        userId: context.userId,
        revokedAt: null,
        expiresAt: { gt: this.now() },
        user: { status: 'ACTIVE' },
      },
    });
    if (!session) throw new AuthError('UNAUTHENTICATED');
  }
  async logout(context: AuthContext): Promise<void> {
    await this.db.$transaction(async (tx) => {
      await this.lockUser(tx, context.userId);
      await tx.authSession.updateMany({
        where: {
          id: context.sessionId,
          userId: context.userId,
          revokedAt: null,
        },
        data: { revokedAt: this.now() },
      });
    });
  }
  async logoutAll(context: AuthContext): Promise<void> {
    await this.db.$transaction(async (tx) => {
      await this.validateLocked(tx, context);
      await tx.authSession.updateMany({
        where: { userId: context.userId, revokedAt: null },
        data: { revokedAt: this.now() },
      });
    });
  }
  async changePassword(
    context: AuthContext,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const candidate = await this.db.user.findUnique({
      where: { id: context.userId },
    });
    if (
      !(await verifyPassword(
        candidate?.passwordHash ?? null,
        currentPassword,
      )) ||
      !candidate
    )
      throw new AuthError('INVALID_CREDENTIALS');
    const passwordHash = await hashPassword(newPassword);
    await this.db.$transaction(async (tx) => {
      await this.validateLocked(tx, context);
      const current = await tx.user.findUnique({
        where: { id: context.userId },
      });
      if (!current || current.passwordHash !== candidate.passwordHash)
        throw new AuthError('INVALID_CREDENTIALS');
      // PostgreSQL trigger atomically revokes every session with the password update.
      await tx.user.update({
        where: { id: context.userId },
        data: { passwordHash },
      });
    });
  }
}
