import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { validateEnvironment } from '../../src/config/environment.js';
import { DatabaseService } from '../../src/database/database.service.js';
import { IdentityService } from '../../src/modules/identity/identity.service.js';
import { StaffService } from '../../src/modules/identity/staff.service.js';

const first = 'a0000000-0000-4000-8000-000000000001';
const second = 'b0000000-0000-4000-8000-000000000002';
const writer = 'c0000000-0000-4000-8000-000000000003';
const noProfile = 'd0000000-0000-4000-8000-000000000004';
const failedAudit = 'f0000000-0000-4000-8000-000000000001';

function testEnvironment() {
  const configured = process.env.PHASE2_TEST_DATABASE_URL;
  if (
    !configured ||
    !/^postgresql:\/\/heritej_phase2_local_test@127\.0\.0\.1:\d+\/heritej_phase2_test$/.test(
      configured,
    )
  ) {
    throw new Error(
      'The PostgreSQL test project requires a dedicated loopback fixture database.',
    );
  }
  return validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: configured });
}

describe('Phase 2 with disposable PostgreSQL', () => {
  let primary: DatabaseService;
  let secondary: DatabaseService;
  let identity: IdentityService;
  let staff: StaffService;
  let other: StaffService;

  beforeAll(() => {
    const env = testEnvironment();
    primary = new DatabaseService(env);
    secondary = new DatabaseService({
      ...env,
      databaseUrl: env.databaseUrl?.replace(
        '://heritej_phase2_local_test@',
        '://heritej_phase2_runtime_fixture@',
      ),
    });
    identity = new IdentityService(secondary);
    staff = new StaffService(primary, identity);
    other = new StaffService(secondary, new IdentityService(secondary));
  });

  afterAll(async () => {
    await Promise.all([
      primary?.onApplicationShutdown(),
      secondary?.onApplicationShutdown(),
    ]);
  });

  it('recognizes the manually bootstrapped admin; provisions only an existing Auth user and never grants roles', async () => {
    await expect(identity.getActiveProfile(first)).resolves.toMatchObject({
      roles: ['admin'],
    });
    await expect(identity.getActiveProfile(noProfile)).rejects.toHaveProperty(
      'status',
      403,
    );
    await expect(
      identity.provisionProfile(randomUUID(), 'Absent'),
    ).rejects.toHaveProperty('status', 403);
    await expect(
      identity.provisionProfile(writer, 'Verified Writer'),
    ).resolves.toMatchObject({ roles: [], displayName: 'Verified Writer' });
    await expect(
      identity.provisionProfile(writer, 'Ignored on retry'),
    ).resolves.toMatchObject({ displayName: 'Verified Writer', roles: [] });
    await expect(
      staff.grantRole(writer, writer, 'admin', randomUUID()),
    ).rejects.toHaveProperty('status', 403);
    await expect(
      primary.getClient()
        .$executeRaw`DELETE FROM auth.users WHERE id = ${first}::uuid`,
    ).rejects.toThrow();
  });

  it('blocks authenticated Data API roles', async () => {
    const db = primary.getClient();
    const result = await db.$queryRaw<
      { schema_ok: boolean; table_ok: boolean; rls: boolean }[]
    >`
      SELECT has_schema_privilege('authenticated', 'heritej', 'USAGE') AS schema_ok,
        has_table_privilege('authenticated', 'heritej.app_profiles', 'SELECT') AS table_ok,
        relrowsecurity AS rls FROM pg_class WHERE oid = 'heritej.app_profiles'::regclass`;
    expect(result).toEqual([{ schema_ok: false, table_ok: false, rls: true }]);
    await expect(
      db.$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL ROLE authenticated`;
        await tx.$queryRaw`SELECT user_id FROM heritej.app_profiles`;
      }),
    ).rejects.toThrow();
  });

  it('deduplicates cross-instance grants, enforces the unique index, and retains revocation history', async () => {
    const db = primary.getClient();
    await Promise.all([
      staff.grantRole(first, writer, 'writer', randomUUID()),
      other.grantRole(first, writer, 'writer', randomUUID()),
    ]);
    const current = { userId: writer, roleCode: 'writer', revokedAt: null };
    await expect(db.roleGrant.count({ where: current })).resolves.toBe(1);
    await expect(
      db.auditEntry.count({
        where: { action: 'role.granted', resourceId: writer },
      }),
    ).resolves.toBe(1);
    await expect(
      db.roleGrant.create({ data: { userId: writer, roleCode: 'writer' } }),
    ).rejects.toHaveProperty('code', 'P2002');
    await staff.revokeRole(first, writer, 'writer', randomUUID());
    await expect(identity.getActiveProfile(writer)).resolves.toMatchObject({
      roles: [],
    });
    await staff.grantRole(first, writer, 'editor', randomUUID());
    await staff.grantRole(first, writer, 'writer', randomUUID());
    await expect(identity.getActiveProfile(writer)).resolves.toMatchObject({
      roles: ['editor', 'writer'],
    });
    await expect(
      db.roleGrant.count({ where: { userId: writer, roleCode: 'writer' } }),
    ).resolves.toBe(2);
  });

  it('rolls back a role or status change when the audit write fails', async () => {
    const db = primary.getClient();
    await db.$executeRaw`ALTER TABLE heritej.audit_entries ADD CONSTRAINT phase2_fixture_fail CHECK (request_id <> 'f0000000-0000-4000-8000-000000000001')`;
    try {
      await expect(
        staff.grantRole(first, writer, 'publisher', failedAudit),
      ).rejects.toThrow();
      await expect(
        staff.updateStaff(first, writer, { isActive: false }, failedAudit),
      ).rejects.toThrow();
      await expect(identity.getActiveProfile(writer)).resolves.toMatchObject({
        isActive: true,
        roles: ['editor', 'writer'],
      });
      await expect(
        db.auditEntry.count({ where: { requestId: failedAudit } }),
      ).resolves.toBe(0);
    } finally {
      await db.$executeRaw`ALTER TABLE heritej.audit_entries DROP CONSTRAINT phase2_fixture_fail`;
    }
  });

  it('protects the final active admin across independent concurrent requests', async () => {
    await expect(
      staff.revokeRole(first, first, 'admin', randomUUID()),
    ).rejects.toHaveProperty('status', 409);
    await expect(
      staff.updateStaff(first, first, { isActive: false }, randomUUID()),
    ).rejects.toHaveProperty('status', 409);
    await identity.provisionProfile(second, 'Second Administrator');
    await staff.grantRole(first, second, 'admin', randomUUID());
    const results = await Promise.allSettled([
      staff.revokeRole(first, first, 'admin', randomUUID()),
      other.updateStaff(second, second, { isActive: false }, randomUUID()),
    ]);
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      results.find((result) => result.status === 'rejected'),
    ).toMatchObject({ reason: { status: 409 } });
    const admin = await primary.getClient().appProfile.findMany({
      where: {
        isActive: true,
        roleGrants: { some: { roleCode: 'admin', revokedAt: null } },
      },
    });
    expect(admin).toHaveLength(1);
    const actor = admin[0].userId;
    const inactive = await staff.updateStaff(
      actor,
      writer,
      { displayName: 'Private fixture label', isActive: false },
      randomUUID(),
    );
    expect(inactive.permissions).toEqual([]);
    await expect(identity.getActiveProfile(writer)).rejects.toHaveProperty(
      'status',
      403,
    );
    await expect(
      identity.provisionProfile(writer, 'Cannot reactivate'),
    ).rejects.toHaveProperty('status', 403);
    const audit = await staff.listAudit({ limit: 1 });
    expect(audit.nextCursor).toEqual(audit.items[0].id);
    expect(JSON.stringify(audit.items)).not.toContain('Private fixture label');
    const older = await staff.listAudit({
      limit: 2,
      cursor: audit.nextCursor!,
    });
    expect(older.items.every((entry) => entry.id !== audit.items[0].id)).toBe(
      true,
    );

    const profiles = await staff.listStaff({ limit: 1 });
    const rest = await staff.listStaff({
      limit: 10,
      cursor: profiles.nextCursor!,
    });
    expect(profiles.items).toHaveLength(1);
    expect(
      rest.items.every((item) => item.userId !== profiles.items[0].userId),
    ).toBe(true);
  });
});
