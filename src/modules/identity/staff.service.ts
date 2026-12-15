import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { PageQueryDto, UpdateProfileDto } from './identity.dto.js';
import {
  activeRole,
  IdentityService,
  mapProfile,
  profileSelect,
} from './identity.service.js';
import { assertPermissions, PERMISSIONS } from './permissions.js';
import type { Permission, RoleCode } from './permissions.js';

function page<T>(rows: T[], limit: number, key: (row: T) => string) {
  const items = rows.slice(0, limit);
  return {
    items,
    nextCursor: rows.length > limit ? key(items[items.length - 1]) : null,
  };
}

@Injectable()
export class StaffService {
  constructor(
    private readonly database: DatabaseService,
    private readonly identity: IdentityService,
  ) {}

  async listStaff({ cursor, limit }: PageQueryDto) {
    const rows = await this.database.getClient().appProfile.findMany({
      where: cursor ? { userId: { gt: cursor } } : {},
      orderBy: { userId: 'asc' },
      take: limit + 1,
      select: profileSelect,
    });
    return page(rows.map(mapProfile), limit, (row) => row.userId);
  }

  async getStaff(userId: string) {
    return this.findStaff(this.database.getClient(), userId);
  }

  async listAudit({ cursor, limit }: PageQueryDto) {
    const db = this.database.getClient();
    const anchor = cursor
      ? await db.auditEntry.findUnique({
          where: { id: cursor },
          select: { createdAt: true },
        })
      : null;
    if (cursor && !anchor) throw new BadRequestException();
    const rows = await db.auditEntry.findMany({
      where: anchor
        ? {
            OR: [
              { createdAt: { lt: anchor.createdAt } },
              { createdAt: anchor.createdAt, id: { lt: cursor } },
            ],
          }
        : {},
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    return page(rows, limit, (row) => row.id);
  }

  async updateStaff(
    actorId: string,
    userId: string,
    input: UpdateProfileDto,
    requestId: string,
  ) {
    if (input.displayName === undefined && input.isActive === undefined)
      throw new BadRequestException();
    return this.adminWrite(actorId, PERMISSIONS.updateStaff, async (tx) => {
      const profile = await this.findStaff(tx, userId);
      const statusChanged =
        input.isActive !== undefined && input.isActive !== profile.isActive;
      const nameChanged =
        input.displayName !== undefined &&
        input.displayName !== profile.displayName;
      if (!statusChanged && !nameChanged) return profile;

      if (statusChanged && input.isActive === false)
        await this.ensureAnotherAdmin(tx, profile);

      const row = await tx.appProfile.update({
        where: { userId },
        data: {
          ...(statusChanged ? { isActive: input.isActive } : {}),
          ...(nameChanged ? { displayName: input.displayName } : {}),
        },
        select: profileSelect,
      });
      await tx.auditEntry.create({
        data: {
          actorUserId: actorId,
          action: 'profile.updated',
          resourceType: 'app_profile',
          resourceId: userId,
          requestId,
          before: { isActive: profile.isActive },
          after: { isActive: row.isActive, displayNameChanged: nameChanged },
        },
      });
      return mapProfile(row);
    });
  }

  async grantRole(
    actorId: string,
    userId: string,
    roleCode: RoleCode,
    requestId: string,
  ) {
    return this.adminWrite(actorId, PERMISSIONS.manageRoles, async (tx) => {
      const profile = await this.findStaff(tx, userId);
      if (!profile.isActive) throw new ConflictException();
      if (profile.roles.includes(roleCode)) return profile;

      await tx.roleGrant.create({
        data: { userId, roleCode, grantedBy: actorId },
      });
      await tx.auditEntry.create({
        data: {
          actorUserId: actorId,
          action: 'role.granted',
          resourceType: 'app_profile',
          resourceId: userId,
          requestId,
          after: { roleCode },
        },
      });
      return this.findStaff(tx, userId);
    });
  }

  async revokeRole(
    actorId: string,
    userId: string,
    roleCode: RoleCode,
    requestId: string,
  ) {
    return this.adminWrite(actorId, PERMISSIONS.manageRoles, async (tx) => {
      const profile = await this.findStaff(tx, userId);
      if (!profile.roles.includes(roleCode)) return profile;
      if (roleCode === 'admin') await this.ensureAnotherAdmin(tx, profile);

      await tx.$executeRaw`UPDATE heritej.role_grants
        SET revoked_at = GREATEST(granted_at, clock_timestamp())
        WHERE user_id = ${userId}::uuid AND role_code = ${roleCode} AND revoked_at IS NULL`;
      await tx.auditEntry.create({
        data: {
          actorUserId: actorId,
          action: 'role.revoked',
          resourceType: 'app_profile',
          resourceId: userId,
          requestId,
          before: { roleCode },
        },
      });
      return this.findStaff(tx, userId);
    });
  }

  private async findStaff(db: Prisma.TransactionClient, userId: string) {
    const row = await db.appProfile.findUnique({
      where: { userId },
      select: profileSelect,
    });
    if (!row) throw new NotFoundException();
    return mapProfile(row);
  }

  private async ensureAnotherAdmin(
    tx: Prisma.TransactionClient,
    profile: { userId: string; isActive: boolean; roles: RoleCode[] },
  ) {
    if (!profile.isActive || !profile.roles.includes('admin')) return;
    const other = await tx.appProfile.findFirst({
      where: {
        userId: { not: profile.userId },
        isActive: true,
        roleGrants: { some: { roleCode: 'admin', ...activeRole } },
      },
      select: { userId: true },
    });
    if (!other) throw new ConflictException();
  }

  private async adminWrite<T>(
    actorId: string,
    permission: Permission,
    change: (tx: Prisma.TransactionClient) => Promise<T>,
  ) {
    return this.database.getClient().$transaction(
      async (tx) => {
        // Shared with the manual bootstrap. Transaction scope is compatible with Supavisor.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(291164, 2)`;
        assertPermissions(await this.identity.getActiveProfile(actorId, tx), [
          permission,
        ]);
        return change(tx);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
}
