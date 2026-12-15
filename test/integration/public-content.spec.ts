import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import {
  ENVIRONMENT,
  validateEnvironment,
} from '../../src/config/environment.js';
import { configureApp } from '../../src/configure-app.js';
import { PublicContentService } from '../../src/modules/public-content/public-content.service.js';

describe('public content HTTP contract', () => {
  let app: INestApplication;
  const empty = { items: [], page: 1, limit: 20, hasMore: false };
  const list = jest.fn().mockReturnValue(empty);
  const detail = jest.fn().mockReturnValue({ slug: 'stepwell-restoration' });
  const search = jest.fn().mockReturnValue(empty);
  const categories = jest.fn().mockReturnValue(empty);
  const listByCategory = jest.fn().mockReturnValue(empty);

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ENVIRONMENT)
      .useValue(validateEnvironment({ NODE_ENV: 'test' }))
      .overrideProvider(PublicContentService)
      .useValue({
        list,
        latest: list,
        detail,
        search,
        categories,
        listByCategory,
      })
      .compile();
    app = module.createNestApplication({ bodyParser: false, logger: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('allows anonymous reads and routes featured and latest before slug detail', async () => {
    const server = app.getHttpServer();
    await request(server)
      .get('/api/v1/content/featured')
      .expect(200, { data: empty });
    expect(list).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1, limit: 20 }),
      true,
    );
    await request(server)
      .get('/api/v1/content/latest')
      .expect(200, { data: empty });
    expect(list).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1, limit: 20 }),
    );
    expect(detail).not.toHaveBeenCalled();
    await request(server)
      .get('/api/v1/content/stepwell-restoration')
      .expect(200);
    expect(detail).toHaveBeenCalledWith('stepwell-restoration');
  });

  it('passes normalized filters and search terms with bounded pagination', async () => {
    const server = app.getHttpServer();
    await request(server)
      .get('/api/v1/content?page=2&limit=5&type=news&category=architecture')
      .expect(200)
      .expect('Cache-Control', 'no-store');
    expect(list).toHaveBeenLastCalledWith(
      expect.objectContaining({
        page: 2,
        limit: 5,
        type: 'news',
        category: 'architecture',
      }),
    );
    await request(server)
      .get('/api/v1/search')
      .query({ q: '  stone stepwell  ', type: 'heritage_story' })
      .expect(200);
    expect(search).toHaveBeenLastCalledWith(
      expect.objectContaining({ q: 'stone stepwell', type: 'heritage_story' }),
    );
    await request(server).get('/api/v1/categories').expect(200);
    await request(server)
      .get('/api/v1/categories/architecture/content?type=editorial')
      .expect(200);
    expect(listByCategory).toHaveBeenLastCalledWith(
      'architecture',
      expect.objectContaining({ type: 'editorial' }),
    );
  });

  it.each([
    '/content?limit=0',
    '/content?limit=51',
    '/content?page=1001',
    '/content?page=1e2',
    '/content?page=1&page=2',
    '/content?type=draft',
    '/content?category=bad%20slug',
    '/content?status=draft',
    '/content/invalid%20slug',
    '/categories?limit=0',
    '/categories/architecture/content?category=other',
    '/search',
    '/search?q=%20',
    '/search?q=!',
    '/search?q=' + 'a'.repeat(121),
    '/search?q=stone&q=stepwell',
  ])('rejects invalid query input for %s', async (path) => {
    const response = await request(app.getHttpServer())
      .get('/api/v1' + path)
      .expect(400);
    expect(response.body.error.code).toBe('BAD_REQUEST');
    expect(response.body.error.requestId).toBe(
      response.headers['x-request-id'],
    );
  });

  it('does not register content write routes', async () => {
    const server = app.getHttpServer();
    await request(server)
      .post('/api/v1/content')
      .send({ title: 'fixture' })
      .expect(404);
    await request(server)
      .patch('/api/v1/content/stepwell-restoration')
      .send({ featured: true })
      .expect(404);
    await request(server)
      .put('/api/v1/categories/architecture/content')
      .send({})
      .expect(404);
    await request(server)
      .delete('/api/v1/content/stepwell-restoration')
      .expect(404);
  });
});
