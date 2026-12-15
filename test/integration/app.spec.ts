import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IsString } from 'class-validator';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import type { AuthenticatedRequest } from '../../src/common/http/request-context.js';
import {
  ENVIRONMENT,
  validateEnvironment,
} from '../../src/config/environment.js';
import { configureApp } from '../../src/configure-app.js';
import { DatabaseService } from '../../src/database/database.service.js';
import { AuthModule } from '../../src/modules/auth/auth.module.js';
import { SupabaseAuthGuard } from '../../src/modules/auth/supabase-auth.guard.js';
import { SupabaseTokenVerifier } from '../../src/modules/auth/supabase-token-verifier.js';

class FixtureBody {
  @IsString()
  label!: string;
}

@Controller('test-fixture')
class FixtureController {
  @Post('validate')
  @HttpCode(200)
  validate(@Body() body: FixtureBody) {
    return { label: body.label };
  }

  @Get('guarded')
  @UseGuards(SupabaseAuthGuard)
  guarded(@Req() req: AuthenticatedRequest) {
    return req.auth;
  }

  @Get('error')
  fail() {
    throw new Error('internal test detail');
  }
}

async function boot(options: { docs?: boolean; fixtures?: boolean } = {}) {
  const probe = jest
    .fn<DatabaseService['probe']>()
    .mockResolvedValue('unconfigured');
  const verify = jest.fn<SupabaseTokenVerifier['verify']>();
  const module = await Test.createTestingModule({
    imports: options.fixtures ? [AppModule, AuthModule] : [AppModule],
    controllers: options.fixtures ? [FixtureController] : [],
  })
    .overrideProvider(ENVIRONMENT)
    .useValue(
      validateEnvironment({
        NODE_ENV: 'test',
        ENABLE_API_DOCS: String(options.docs ?? false),
        FRONTEND_ORIGIN: 'http://localhost:5173',
      }),
    )
    .overrideProvider(DatabaseService)
    .useValue({ probe })
    .overrideProvider(SupabaseTokenVerifier)
    .useValue({ verify })
    .compile();
  const app = module.createNestApplication({
    bodyParser: false,
    logger: false,
  });
  configureApp(app);
  return { app: await app.init(), probe, verify };
}

describe('HTTP application', () => {
  let app: INestApplication;
  let fixtures: Awaited<ReturnType<typeof boot>>;

  beforeAll(async () => {
    fixtures = await boot({ fixtures: true });
    app = fixtures.app;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('serves liveness with a request ID and security headers', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .expect(200);
    expect(response.body).toEqual({ data: { status: 'ok' } });
    expect(response.headers['x-request-id']).toMatch(/^[\da-f-]{36}$/i);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(fixtures.probe).not.toHaveBeenCalled();
  });

  it.each(['unconfigured', 'unreachable'] as const)(
    'returns 503 when the database is %s',
    async (status) => {
      fixtures.probe.mockResolvedValueOnce(status);
      const response = await request(app.getHttpServer())
        .get('/api/v1/health/ready')
        .expect(503);
      expect(response.body.error).toEqual({
        code: 'SERVICE_UNAVAILABLE',
        message: 'A required dependency is unavailable.',
        requestId: response.headers['x-request-id'],
      });
    },
  );

  it('reports readiness only after a passing probe', async () => {
    fixtures.probe.mockResolvedValueOnce('ready');
    const response = await request(app.getHttpServer())
      .get('/api/v1/health/ready')
      .expect(200);
    expect(response.body).toEqual({
      data: { status: 'ready', database: 'ready' },
    });
  });

  it('supports only configured origins', async () => {
    const allowed = await request(app.getHttpServer())
      .options('/api/v1/health/live')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'GET');
    const unlisted = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set('Origin', 'https://other.example.test');
    expect(allowed.headers['access-control-allow-origin']).toBe(
      'http://localhost:5173',
    );
    expect(unlisted.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('validates typed DTOs and rejects undeclared input', async () => {
    const route = '/api/v1/test-fixture/validate';
    await request(app.getHttpServer())
      .post(route)
      .send({ label: 'ok' })
      .expect(200, { data: { label: 'ok' } });
    for (const payload of [{ label: 9 }, { label: 'ok', role: 'admin' }]) {
      const response = await request(app.getHttpServer())
        .post(route)
        .send(payload)
        .expect(400);
      expect(response.body.error.code).toBe('BAD_REQUEST');
    }
  });

  it('bounds request bodies and reports invalid JSON consistently', async () => {
    const route = '/api/v1/test-fixture/validate';
    const tooLarge = await request(app.getHttpServer())
      .post(route)
      .send({ label: 'x'.repeat(103_000) })
      .expect(413);
    expect(tooLarge.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    const invalid = await request(app.getHttpServer())
      .post(route)
      .type('json')
      .send('{"label":')
      .expect(400);
    expect(invalid.body.error.code).toBe('BAD_REQUEST');
  });

  it('normalizes unexpected errors and unregistered routes', async () => {
    const error = await request(app.getHttpServer())
      .get('/api/v1/test-fixture/error')
      .expect(500);
    expect(error.body.error.code).toBe('INTERNAL_ERROR');
    expect(error.text).not.toContain('internal test detail');
    const missing = await request(app.getHttpServer())
      .get('/api/v1/articles')
      .expect(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
  });

  it('rejects absent or malformed Authorization before verification', async () => {
    fixtures.verify.mockClear();
    const route = '/api/v1/test-fixture/guarded';
    await request(app.getHttpServer())
      .get(route)
      .expect(401)
      .expect('WWW-Authenticate', 'Bearer');
    await request(app.getHttpServer())
      .get(route)
      .set('Authorization', 'Bearer malformed')
      .expect(401);
    expect(fixtures.verify).not.toHaveBeenCalled();
  });

  it('attaches verified identity and rejects a failed verification', async () => {
    const route = '/api/v1/test-fixture/guarded';
    fixtures.verify.mockResolvedValueOnce({ userId: 'verified-user' });
    await request(app.getHttpServer())
      .get(route)
      .set('Authorization', 'Bearer aaa.bbb.ccc')
      .expect(200, { data: { userId: 'verified-user' } });
    fixtures.verify.mockRejectedValueOnce(
      new Error('private verification detail'),
    );
    const invalid = await request(app.getHttpServer())
      .get(route)
      .set('Authorization', 'Bearer aaa.bbb.ccc')
      .expect(401);
    expect(invalid.body.error.code).toBe('UNAUTHORIZED');
    expect(invalid.text).not.toContain('private verification detail');
  });

  it('disables Swagger unless enabled and lists only implemented production routes', async () => {
    await request(app.getHttpServer()).get('/api/docs').expect(404);
    const docs = await boot({ docs: true });
    try {
      await request(docs.app.getHttpServer()).get('/api/docs').expect(200);
      const schema = await request(docs.app.getHttpServer())
        .get('/api/docs/openapi.json')
        .expect(200);
      expect(Object.keys(schema.body.paths).sort()).toEqual([
        '/api/v1/categories',
        '/api/v1/categories/{slug}/content',
        '/api/v1/content',
        '/api/v1/content/archive',
        '/api/v1/content/featured',
        '/api/v1/content/latest',
        '/api/v1/content/{slug}',
        '/api/v1/events',
        '/api/v1/events/calendar',
        '/api/v1/events/metadata',
        '/api/v1/events/{slug}',
        '/api/v1/health/live',
        '/api/v1/health/ready',
        '/api/v1/home',
        '/api/v1/me',
        '/api/v1/me/profile',
        '/api/v1/ops/audit',
        '/api/v1/ops/users',
        '/api/v1/ops/users/{id}',
        '/api/v1/ops/users/{id}/roles',
        '/api/v1/ops/users/{id}/roles/{roleCode}',
        '/api/v1/search',
      ]);
    } finally {
      await docs.app.close();
    }
  });
});
