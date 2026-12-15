import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { ForbiddenException } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import {
  ENVIRONMENT,
  validateEnvironment,
} from '../../src/config/environment.js';
import { configureApp } from '../../src/configure-app.js';
import { SupabaseTokenVerifier } from '../../src/modules/auth/supabase-token-verifier.js';
import { IdentityService } from '../../src/modules/identity/identity.service.js';
import { effectivePermissions } from '../../src/modules/identity/permissions.js';
import type { RoleCode } from '../../src/modules/identity/permissions.js';
import { StaffService } from '../../src/modules/identity/staff.service.js';

const admin = 'a0000000-0000-4000-8000-000000000001';
const writer = 'b0000000-0000-4000-8000-000000000002';
function profile(userId: string, roles: RoleCode[]) {
  return {
    userId,
    roles,
    permissions: effectivePermissions(roles),
    displayName: 'Local fixture',
    isActive: true,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  };
}

describe('identity and staff HTTP security', () => {
  let app: INestApplication;
  const getActive = jest.fn<IdentityService['getActiveProfile']>();
  const provision = jest
    .fn<IdentityService['provisionProfile']>()
    .mockResolvedValue(profile(writer, []));
  const list = jest
    .fn<StaffService['listStaff']>()
    .mockResolvedValue({ items: [], nextCursor: null });
  const grant = jest
    .fn<StaffService['grantRole']>()
    .mockResolvedValue(profile(writer, ['writer']));
  const revoke = jest
    .fn<StaffService['revokeRole']>()
    .mockResolvedValue(profile(writer, []));
  const update = jest
    .fn<StaffService['updateStaff']>()
    .mockResolvedValue(profile(writer, []));
  const verify = jest
    .fn<SupabaseTokenVerifier['verify']>()
    .mockResolvedValue({ userId: writer });
  const headers = { Authorization: 'Bearer aaa.bbb.ccc' };

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ENVIRONMENT)
      .useValue(validateEnvironment({ NODE_ENV: 'test' }))
      .overrideProvider(SupabaseTokenVerifier)
      .useValue({ verify })
      .overrideProvider(IdentityService)
      .useValue({ getActiveProfile: getActive, provisionProfile: provision })
      .overrideProvider(StaffService)
      .useValue({
        listStaff: list,
        grantRole: grant,
        revokeRole: revoke,
        updateStaff: update,
      })
      .compile();
    app = module.createNestApplication({ logger: false, bodyParser: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('rejects missing and malformed credentials before profile lookup', async () => {
    await request(app.getHttpServer()).get('/api/v1/me').expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Authorization', 'Bearer invalid')
      .expect(401);
    expect(getActive).not.toHaveBeenCalled();
  });

  it.each(['missing', 'inactive'])(
    'rejects an authenticated %s profile',
    async () => {
      getActive.mockRejectedValueOnce(
        new ForbiddenException('private backend detail'),
      );
      const denied = await request(app.getHttpServer())
        .get('/api/v1/me')
        .set(headers)
        .expect(403);
      expect(denied.body.error.code).toBe('FORBIDDEN');
      expect(denied.text).not.toContain('private backend detail');
    },
  );

  it('returns own profile and takes provisioning identity only from the token', async () => {
    getActive.mockResolvedValueOnce(profile(writer, ['writer']));
    await request(app.getHttpServer())
      .get('/api/v1/me')
      .set(headers)
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/me/profile')
      .set(headers)
      .send({ displayName: '  Name  ' })
      .expect(200);
    expect(provision).toHaveBeenCalledWith(writer, 'Name');
    await request(app.getHttpServer())
      .post('/api/v1/me/profile')
      .set(headers)
      .send({ displayName: 'Name', userId: admin, roleCode: 'admin' })
      .expect(400);
    expect(provision).toHaveBeenCalledTimes(1);
  });

  it.each<RoleCode>(['editor', 'writer', 'publisher'])(
    'denies staff administration to %s',
    async (role) => {
      getActive.mockResolvedValueOnce(profile(writer, [role]));
      await request(app.getHttpServer())
        .get('/api/v1/ops/users')
        .set(headers)
        .expect(403);
    },
  );

  it('rechecks effective permissions on every request using the same token', async () => {
    getActive.mockResolvedValueOnce(profile(writer, ['admin']));
    await request(app.getHttpServer())
      .get('/api/v1/ops/users')
      .set(headers)
      .expect(200);
    getActive.mockResolvedValueOnce(profile(writer, []));
    await request(app.getHttpServer())
      .get('/api/v1/ops/users')
      .set(headers)
      .expect(403);
  });

  it('enforces cursor, pagination, UUID and body limits for admins', async () => {
    getActive.mockResolvedValue(profile(admin, ['admin']));
    const server = app.getHttpServer();
    await request(server)
      .get('/api/v1/ops/users?limit=101')
      .set(headers)
      .expect(400);
    await request(server)
      .get('/api/v1/ops/audit?cursor=invalid')
      .set(headers)
      .expect(400);
    await request(server)
      .get('/api/v1/ops/users/not-uuid')
      .set(headers)
      .expect(400);
    await request(server)
      .patch('/api/v1/ops/users/' + writer)
      .set(headers)
      .send({ isActive: 'false' })
      .expect(400);
    await request(server)
      .patch('/api/v1/ops/users/' + writer)
      .set(headers)
      .send({ isActive: null })
      .expect(400);
    await request(server)
      .patch('/api/v1/ops/users/' + writer)
      .set(headers)
      .send({ roles: ['admin'] })
      .expect(400);
    await request(server)
      .post('/api/v1/ops/users/' + writer + '/roles')
      .set(headers)
      .send({ roleCode: 'owner' })
      .expect(400);
    await request(server)
      .delete('/api/v1/ops/users/' + writer + '/roles/owner')
      .set(headers)
      .expect(400);
    await request(server)
      .get('/api/v1/ops/users?limit=10&cursor=' + writer)
      .set(headers)
      .expect(200);
    expect(list).toHaveBeenLastCalledWith(
      expect.objectContaining({ limit: 10, cursor: writer }),
    );
    expect(grant).not.toHaveBeenCalled();
    expect(revoke).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('passes the verified actor and server request ID into role writes', async () => {
    verify.mockResolvedValueOnce({ userId: admin });
    const response = await request(app.getHttpServer())
      .post('/api/v1/ops/users/' + writer + '/roles')
      .set(headers)
      .set('X-Request-Id', writer)
      .send({ roleCode: 'writer' })
      .expect(200);
    expect(grant).toHaveBeenLastCalledWith(
      admin,
      writer,
      'writer',
      response.headers['x-request-id'],
    );
    expect(response.headers['x-request-id']).not.toBe(writer);
  });
});
