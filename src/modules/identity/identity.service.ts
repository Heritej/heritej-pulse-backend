import { ForbiddenException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import { Prisma } from '../../generated/prisma/client.js';
import { effectivePermissions, ROLE_CODES } from './permissions.js';
import type { RoleCode } from './permissions.js';

export const activeRole = {
  revokedAt: null,
} satisfies Prisma.RoleGrantWhereInput;
export const profileSelect = {
  userId: true,
  displayName: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  roleGrants: {
    where: activeRole,
    select: { roleCode: true },
    orderBy: { roleCode: 'asc' },
  },
} satisfies Prisma.AppProfileSelect;

type ProfileRow = Prisma.AppProfileGetPayload<{ select: typeof profileSelect }>;

export function mapProfile({ roleGrants, ...profile }: ProfileRow) {
  const roles = roleGrants
    .map(({ roleCode }) => roleCode)
    .filter((role): role is RoleCode =>
      ROLE_CODES.some((code) => code === role),
    );
  return {
    ...profile,
    roles,
    permissions: profile.isActive ? effectivePermissions(roles) : [],
  };
}

@Injectable()
export class IdentityService {
  constructor(private readonly database: DatabaseService) {}

  async getActiveProfile(
    userId: string,
    db: Prisma.TransactionClient = this.database.getClient(),
  ) {
    const row = await db.appProfile.findUnique({
      where: { userId },
      select: profileSelect,
    });
    if (!row?.isActive) throw new ForbiddenException();
    return mapProfile(row);
  }

  async provisionProfile(userId: string, displayName: string) {
    try {
      return await this.database.getClient().$transaction(async (tx) => {
        await tx.appProfile.createMany({
          data: { userId, displayName },
          skipDuplicates: true,
        });
        return this.getActiveProfile(userId, tx);
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new ForbiddenException();
      }
      throw error;
    }
  }
}
