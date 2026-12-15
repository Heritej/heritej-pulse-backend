import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import {
  ENVIRONMENT,
  validateEnvironment,
} from '../../src/config/environment.js';
import { configureApp } from '../../src/configure-app.js';

describe('public website input and access boundaries', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ENVIRONMENT)
      .useValue(
        validateEnvironment({
          NODE_ENV: 'test',
          FRONTEND_ORIGIN: 'https://website.example.test',
        }),
      )
      .compile();
    app = module.createNestApplication({ bodyParser: false, logger: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it.each([
    '/events?page=0',
    '/events?city=city',
    '/events?featured=true&featured=false',
    '/events?state=bad%20state',
    '/events?timeframe=future',
    '/events?tz=Europe%2FParis',
    '/events?from=2032-02-29',
    '/events?from=2032-02-30&to=2032-03-02',
    '/events?from=2032-03-02&to=2032-02-29',
    '/events?from=2032-01-01&to=2032-07-01',
    '/events/weaving-workshop?includePrivate=true',
    '/events/calendar',
    '/events/calendar?month=2032-13',
    '/events/calendar?month=2032-02&day=09',
    '/events/calendar?month=2032-02&city=city',
    '/events/metadata?category=crafts',
    '/content/archive?month=2032-02',
    '/content/archive?month=2032-02&type=invalid',
    '/content/archive?month=2032-02&type=news&page=1',
    '/content/archive?month=0001-02&type=news',
    '/content/latest?sort=oldest',
    '/content?includeTotal=true&includeTotal=true',
    '/content?publishedFrom=2031-02-29&publishedTo=2031-03-01',
    '/categories/crafts/content?publishedTo=2032-02-29',
    '/home?variant=compact',
  ])('validates request %s before attempting a database call', async (path) => {
    const response = await request(app.getHttpServer())
      .get('/api/v1' + path)
      .expect(400);
    expect(response.body.error).toMatchObject({
      code: 'BAD_REQUEST',
      requestId: response.headers['x-request-id'],
    });
  });

  it.each([
    '/events',
    '/events/metadata',
    '/events/calendar?month=2032-02',
    '/content/archive?month=2032-02&type=news',
    '/home',
  ])(
    'allows anonymous reads and returns a safe dependency error for %s',
    async (path) => {
      await request(app.getHttpServer())
        .get('/api/v1' + path)
        .expect(503)
        .expect(({ body }) => {
          expect(body.error).toMatchObject({
            code: 'SERVICE_UNAVAILABLE',
            message: 'A required dependency is unavailable.',
          });
        });
    },
  );

  it('registers no public write, footer or excluded route', async () => {
    const server = app.getHttpServer();
    await request(server)
      .post('/api/v1/events')
      .send({ title: 'test' })
      .expect(404);
    await request(server)
      .patch('/api/v1/home')
      .send({ hero: null })
      .expect(404);
    for (const path of [
      '/footer',
      '/contact',
      '/travel',
      '/books',
      '/podcasts',
      '/marketplace',
      '/games',
    ]) {
      await request(server)
        .get('/api/v1' + path)
        .expect(404);
    }
  });

  it('allows the configured web origin and withholds CORS permission elsewhere', async () => {
    const server = app.getHttpServer();
    const allowed = 'https://website.example.test';
    const denied = 'https://other.example.test';
    const preflight = await request(server)
      .options('/api/v1/home')
      .set('Origin', allowed)
      .set('Access-Control-Request-Method', 'GET')
      .expect(204);
    expect(preflight.headers['access-control-allow-origin']).toBe(allowed);
    expect(
      preflight.headers['access-control-allow-credentials'],
    ).toBeUndefined();
    const blocked = await request(server)
      .options('/api/v1/home')
      .set('Origin', denied)
      .set('Access-Control-Request-Method', 'GET')
      .expect(204);
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
    const sameClient = await request(server)
      .get('/api/v1/home')
      .set('Origin', denied)
      .expect(503);
    expect(sameClient.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('requires verified authentication on every staff method, even from an allowed origin', async () => {
    const server = request(app.getHttpServer());
    const user = 'a0000000-0000-4000-8000-000000000001';
    const methods = [
      server.get('/api/v1/ops/users'),
      server.get('/api/v1/ops/users/' + user),
      server.patch('/api/v1/ops/users/' + user),
      server.post('/api/v1/ops/users/' + user + '/roles'),
      server.delete('/api/v1/ops/users/' + user + '/roles/writer'),
      server.get('/api/v1/ops/audit'),
    ];
    for (const method of methods) {
      await method
        .set('Origin', 'https://website.example.test')
        .expect(401)
        .expect('WWW-Authenticate', 'Bearer');
    }
  });
});
