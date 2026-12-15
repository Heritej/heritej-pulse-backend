import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { Client, Pool } from 'pg';
import request from 'supertest';
import { PublicAppModule } from '../../src/public-app.module.js';
import {
  ENVIRONMENT,
  validateEnvironment,
} from '../../src/config/environment.js';
import { configureApp } from '../../src/configure-app.js';
import { DatabaseService } from '../../src/database/database.service.js';
import { publicSnapshot } from '../../src/modules/public-content/public-content.queries.js';

const actor = 'a0000000-0000-4000-8000-000000000001';
const port = process.env.PHASE6B_TEST_PORT;
const password = process.env.PHASE6B_TEST_PASSWORD;
const database = 'heritej_phase6b_test';
const publishedAt = new Date('2026-01-01T00:00:00Z');
const future = new Date('2099-01-01T00:00:00Z');
const eventDate = new Date('2032-02-10T12:00:00Z');
const publicSourceUrl =
  'https://www.pib.gov.in/PressReleasePage.aspx?reg=3&PRID=2288292&lang=1#references';
const sourceUrlCases = JSON.parse(
  readFileSync(
    new URL('./public-source-url-v2.fixture.json', import.meta.url),
    'utf8',
  ),
) as { description: string; input: unknown; expected: string | null }[];

const fixture = port || password ? describe : describe.skip;
fixture('Phase 6B public runtime with isolated PostgreSQL', () => {
  let app: INestApplication;
  let owner: DatabaseService;
  let publicPool: Pool;
  let draftId: string;
  let visibleMedia: string;
  let orphanMedia: string;

  beforeAll(async () => {
    if (
      !port ||
      !/^\d{1,5}$/.test(port) ||
      +port < 1024 ||
      +port > 65535 ||
      !password ||
      !/^[0-9a-f]{64}$/.test(password)
    ) {
      throw new Error(
        'Expected the dedicated loopback fixture port and synthetic credential',
      );
    }
    const ownerUrl = new URL(
      'postgresql://heritej_phase2_local_test@127.0.0.1/' + database,
    );
    ownerUrl.port = port;
    owner = new DatabaseService(
      validateEnvironment({
        NODE_ENV: 'test',
        DATABASE_URL: ownerUrl.href,
      }),
    );
    const db = owner.getClient();

    const category = await db.contentCategory.create({
      data: { slug: 'craft', name: 'Craft' },
    });
    const inactive = await db.contentCategory.create({
      data: {
        slug: 'hidden-category',
        name: 'Hidden category',
        isActive: false,
      },
    });
    const asset = (
      objectPath: string,
      isPublic = true,
      bucket = 'published-media',
    ) =>
      db.contentMediaAsset.create({
        data: { bucket, objectPath, mimeType: 'image/webp', isPublic },
      });
    const cover = await asset('public-cover.webp');
    const eventGallery = await asset('public-event-gallery.webp');
    const privateAsset = await asset('private.webp', false);
    const draftAsset = await asset('draft-only.webp');
    const orphan = await asset('orphan.webp');
    const otherBucket = await asset('other-bucket.webp', true, 'other-media');
    const restrictedAsset = await asset('restricted-cover.webp');
    visibleMedia = cover.id;
    orphanMedia = orphan.id;
    const content = {
      title: 'Public needle',
      summary: 'Fixture summary',
      categoryId: category.id,
      type: 'news' as const,
      status: 'published' as const,
      publishedAt,
    };
    const news = await db.content.create({
      data: {
        ...content,
        slug: 'public-news',
        coverMediaId: cover.id,
        featured: true,
        body: [
          {
            type: 'paragraph',
            text: 'Public body wording',
            privateNote: 'fixture-body-private',
          },
          { type: 'draft', text: 'fixture-hidden-draft-block' },
          {
            type: 'paragraph',
            text: { confidential: 'fixture-malformed-text' },
          },
          { type: 'image', mediaId: 'fixture-malformed-media' },
        ],
        publicMetadata: {
          locationLabel: 'Public location',
          author: {
            bio: 'Public biography',
            internalId: 'fixture-author-internal',
          },
          source: {
            label: 'Public source',
            url: 'HTTPS://WWW.PIB.GOV.IN:443/PressReleasePage.aspx?reg=3&PRID=2288292&lang=1#references',
          },
          privateNote: 'fixture-metadata-private',
          issue: [{ label: 'fixture-malformed-issue' }],
          takeaways: ['fixture-other-content-type'],
        },
        topics: {
          create: [{ categoryId: category.id }, { categoryId: inactive.id }],
        },
        media: {
          create: [
            { mediaId: cover.id, role: 'inline', position: 0 },
            { mediaId: privateAsset.id, role: 'gallery', position: 1 },
            { mediaId: otherBucket.id, role: 'gallery', position: 2 },
          ],
        },
      },
    });
    const draft = await db.content.create({
      data: {
        ...content,
        slug: 'hidden-draft',
        status: 'draft',
        coverMediaId: draftAsset.id,
        media: {
          create: [{ mediaId: draftAsset.id, role: 'gallery', position: 0 }],
        },
      },
    });
    draftId = draft.id;
    await db.content.createMany({
      data: [
        {
          ...content,
          slug: 'public-editorial',
          type: 'editorial',
          publicMetadata: {
            takeaways: [
              'Public takeaway',
              { note: 'fixture-malformed-takeaway' },
            ],
          },
        },
        {
          ...content,
          slug: 'public-story',
          type: 'heritage_story',
          presentation: 'visual_story',
          publicMetadata: {
            source: {
              label: 'Museum archive',
              url: 'https://www.pib.gov.in/PressReleasePage.aspx?PRID=2288292&token=fixture-secret',
            },
          },
          visualSections: [
            {
              id: 'public-fact',
              type: 'fact',
              text: 'Public visual fact',
              privateNote: 'fixture-visual-private',
            },
            {
              id: 'invalid-faq',
              type: 'faq',
              entries: [
                {
                  id: 'malformed',
                  question: ['fixture-malformed-question'],
                  answer: 'Malformed entry',
                },
              ],
            },
          ],
        },
        {
          ...content,
          slug: 'hidden-scheduled',
          status: 'scheduled',
          publishedAt: future,
        },
        { ...content, slug: 'hidden-future', publishedAt: future },
        { ...content, slug: 'hidden-inactive', categoryId: inactive.id },
      ],
    });
    const event = {
      title: 'Public workshop',
      summary: 'Fixture workshop',
      mode: 'in_person' as const,
      featured: true,
      categoryId: category.id,
      status: 'published' as const,
      publishedAt,
    };
    const slot = {
      kind: 'timed' as const,
      startsAt: eventDate,
      timeZone: 'UTC',
    };
    const publicEvent = await db.event.create({
      data: {
        ...event,
        slug: 'public-workshop',
        publicDetails: [
          {
            type: 'paragraph',
            text: 'Public event wording',
            privateNote: 'fixture-event-private',
          },
          {
            type: 'faq',
            question: { note: 'fixture-malformed-event' },
            answer: 'Invalid',
          },
        ],
        coverMediaId: cover.id,
        sessions: { create: { ...slot, title: 'Public session' } },
        media: {
          create: [
            { mediaId: eventGallery.id, position: 0 },
            { mediaId: privateAsset.id, position: 1 },
          ],
        },
      },
    });
    const restricted = await db.event.create({
      data: {
        ...event,
        slug: 'hidden-workshop',
        coverMediaId: restrictedAsset.id,
        restricted: true,
        sessions: { create: { ...slot, title: 'Hidden session' } },
        media: { create: [{ mediaId: restrictedAsset.id, position: 0 }] },
      },
    });
    await db.contentEventLink.createMany({
      data: [
        { contentId: news.id, eventId: publicEvent.id, position: 0 },
        { contentId: news.id, eventId: restricted.id, position: 1 },
        { contentId: draft.id, eventId: publicEvent.id, position: 1 },
      ],
    });
    await db.appProfile.create({
      data: { userId: actor, displayName: 'Fixture staff' },
    });
    await db.roleGrant.create({ data: { userId: actor, roleCode: 'admin' } });

    const publicUrl = new URL(ownerUrl);
    publicUrl.username = 'heritej_public_api';
    publicUrl.password = password;
    publicPool = new Pool({ connectionString: publicUrl.href, max: 1 });
    const environment = validateEnvironment({
      NODE_ENV: 'test',
      APP_RUNTIME_MODE: 'public',
      DATABASE_URL: publicUrl.href,
      SUPABASE_URL: 'https://fixture.example.test',
      PUBLIC_CONTENT_BUCKET: 'published-media',
    });
    const module = await Test.createTestingModule({
      imports: [PublicAppModule],
    })
      .overrideProvider(ENVIRONMENT)
      .useValue(environment)
      .compile();
    app = module.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
  }, 30_000);

  afterAll(async () => {
    await Promise.all([
      app?.close(),
      owner?.onApplicationShutdown(),
      publicPool?.end(),
    ]);
  });

  it('connects as the login with no elevated role attributes', async () => {
    const { rows } = await publicPool.query(`
      SELECT current_user AS role, rolcanlogin AS login,
        (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR rolinherit) AS elevated
      FROM pg_roles WHERE rolname = current_user
    `);
    expect(rows).toEqual([
      { role: 'heritej_public_api', login: true, elevated: false },
    ]);
  });

  it('cancels a public statement on PostgreSQL and reuses the connection after rollback', async () => {
    const database = app.get(DatabaseService).getClient();
    const session = () => database.$queryRaw<
      { pid: number; deadline: string; role: string }[]
    >`SELECT pg_backend_pid() AS pid, current_setting('statement_timeout') AS deadline,
             current_user::text AS role`;
    const [before] = await session();
    expect(before.role).toBe('heritej_public_api');
    await expect(
      publicSnapshot(database, async (tx) => {
        const [inside] = await tx.$queryRaw<
          { deadline: string }[]
        >`SELECT current_setting('statement_timeout') AS deadline`;
        expect(inside.deadline).toBe('1500ms');
        await tx.$queryRaw`SELECT 1 FROM pg_sleep(15) /* phase7a2-timeout */`;
      }),
    ).rejects.toMatchObject({
      code: 'P2010',
      meta: { driverAdapterError: { cause: { originalCode: '57014' } } },
    });

    const activity = await publicPool.query(
      `SELECT state FROM pg_stat_activity
       WHERE pid = $1 AND state = 'active' AND query LIKE '%phase7a2-timeout%'`,
      [before.pid],
    );
    expect(activity.rowCount).toBe(0);
    expect(await session()).toEqual([before]);
    await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);
  }, 12_000);

  it('sanitizes a lock timeout and serves readiness while the external lock is still held', async () => {
    const blocker = new Client({
      host: '127.0.0.1',
      port: Number(port),
      database,
      user: 'heritej_phase2_local_test',
      connectionTimeoutMillis: 2_000,
      query_timeout: 2_000,
    });
    await blocker.connect();
    try {
      await blocker.query('BEGIN');
      await blocker.query('LOCK TABLE heritej.events IN ACCESS EXCLUSIVE MODE');
      const server = app.getHttpServer();
      const failure = await request(server)
        .get('/api/v1/events')
        .timeout({ deadline: 6_000 })
        .expect(500);
      expect(failure.headers['x-request-id']).toMatch(/^[a-f0-9-]{36}$/);
      expect(failure.body).toEqual({
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected error occurred.',
          requestId: failure.headers['x-request-id'],
        },
      });
      await request(server)
        .get('/api/v1/health/ready')
        .timeout({ deadline: 4_000 })
        .expect(200, { data: { status: 'ready', database: 'ready' } });
    } finally {
      await blocker.end();
    }
    await request(app.getHttpServer()).get('/api/v1/events').expect(200);
  }, 15_000);

  it.each([
    'CREATE SCHEMA forbidden_schema',
    'CREATE TABLE heritej.forbidden_table (id int)',
    'CREATE TEMP TABLE forbidden_temp (id int)',
    'SELECT * FROM heritej._prisma_migrations',
    'SELECT * FROM heritej.app_profiles',
    'SELECT * FROM heritej.roles',
    'SELECT * FROM heritej.role_grants',
    'SELECT * FROM heritej.audit_entries',
    'SELECT * FROM auth.users',
    'SELECT * FROM auth.instances',
    "INSERT INTO heritej.content (slug) VALUES ('forbidden')",
    'UPDATE heritej.content SET title = title',
    'DELETE FROM heritej.content',
    'TRUNCATE heritej.content',
    'SET ROLE heritej_public_media_reader',
    'SELECT * FROM heritej.content',
    'SELECT body FROM heritej.content',
    'SELECT public_metadata FROM heritej.content',
    'SELECT visual_sections FROM heritej.content',
    'SELECT search_vector FROM heritej.content',
    'SELECT public_details FROM heritej.events',
    "SELECT heritej_projection.body_v1('[]'::jsonb)",
    "SELECT heritej.public_content_search('a', 'b', '[]'::jsonb)",
    "SELECT heritej.public_content_search('a', 'b', '[]'::jsonb, 'c', 'd', '{}'::jsonb)",
  ])('rejects %s', async (sql) => {
    await expect(publicPool.query(sql)).rejects.toHaveProperty('code', '42501');
  });

  it('enforces visibility for SQL callers without the NestJS predicates', async () => {
    const content = await publicPool.query(
      'SELECT slug FROM heritej.content ORDER BY slug',
    );
    expect(content.rows.map((row) => row.slug)).toEqual([
      'public-editorial',
      'public-news',
      'public-story',
    ]);
    const events = await publicPool.query('SELECT slug FROM heritej.events');
    expect(events.rows).toEqual([{ slug: 'public-workshop' }]);
    const sessions = await publicPool.query(
      'SELECT title FROM heritej.event_sessions',
    );
    expect(sessions.rows).toEqual([{ title: 'Public session' }]);
    const paths = await publicPool.query(
      'SELECT object_path FROM heritej.content_media_assets ORDER BY object_path',
    );
    expect(paths.rows.map((row) => row.object_path)).toEqual([
      'public-cover.webp',
      'public-event-gallery.webp',
    ]);
    const names = await publicPool.query(
      'SELECT slug FROM heritej.content_categories',
    );
    expect(names.rows).toEqual([{ slug: 'craft' }]);
    for (const table of [
      'content_category_links',
      'content_event_links',
      'content_media',
      'event_media',
    ]) {
      const result = await publicPool.query(
        'SELECT count(*)::int AS links FROM heritej.' + table,
      );
      expect(result.rows).toEqual([{ links: 1 }]);
    }
    const helper = await publicPool.query(
      'SELECT heritej.public_asset_visible($1) AS visible, heritej.public_asset_visible($2) AS orphan',
      [visibleMedia, orphanMedia],
    );
    expect(helper.rows).toEqual([{ visible: true, orphan: false }]);
  });

  it('keeps published-only access when pooled clients reuse a connection', async () => {
    const client = await publicPool.connect();
    let pid: number;
    let timeZone: string;
    try {
      const result = await client.query(
        "SELECT pg_backend_pid() AS pid, current_setting('TimeZone') AS zone",
      );
      pid = result.rows[0].pid;
      timeZone = result.rows[0].zone;
      await client.query('BEGIN');
      await client.query("SELECT set_config('TimeZone', $1, true)", [
        timeZone === 'UTC' ? 'Asia/Kolkata' : 'UTC',
      ]);
      await client.query(
        "SELECT set_config('request.jwt.claim.sub', $1, true)",
        [actor],
      );
      await client.query(
        "SELECT set_config('request.jwt.claim.role', 'service_role', true)",
      );
      const rows = await client.query(
        'SELECT id FROM heritej.content WHERE id = $1',
        [draftId],
      );
      expect(rows.rowCount).toBe(0);
      await client.query('ROLLBACK');
      await client.query('BEGIN');
      await client.query('SET LOCAL row_security = off');
      await expect(
        client.query('SELECT id FROM heritej.content'),
      ).rejects.toHaveProperty('code', '42501');
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
    const reused = await publicPool.query(`
      SELECT pg_backend_pid() AS pid, current_user AS role,
             nullif(current_setting('request.jwt.claim.sub', true), '') AS identity,
             nullif(current_setting('request.jwt.claim.role', true), '') AS request_role,
             current_setting('row_security') AS rls,
             current_setting('TimeZone') AS zone
    `);
    expect(reused.rows).toEqual([
      {
        pid,
        role: 'heritej_public_api',
        identity: null,
        request_role: null,
        rls: 'on',
        zone: timeZone,
      },
    ]);
  });

  it.each([
    ['/content?type=news', 'public-news'],
    ['/content?type=editorial', 'public-editorial'],
    ['/content?presentation=visual_story', 'public-story'],
    ['/content/latest', 'public-news'],
    ['/content/featured', 'public-news'],
    ['/content/public-news', 'public-cover.webp'],
    ['/content/archive?type=news&month=2026-01&tz=UTC', 'monthCount'],
    ['/categories', 'Craft'],
    ['/categories/craft/content', 'public-news'],
    ['/search?q=needle&includeTotal=true', 'public-news'],
    ['/events', 'public-workshop'],
    ['/events/public-workshop', 'public-event-gallery.webp'],
    ['/events/calendar?month=2032-02&tz=UTC', 'public-workshop'],
    ['/events/metadata', 'Craft'],
    ['/home', 'public-editorial'],
    ['/health/live', 'ok'],
    ['/health/ready', 'ready'],
  ])('serves %s using the restricted adapter', async (route, visible) => {
    const result = await request(app.getHttpServer()).get('/api/v1' + route);
    expect(result.status).toBe(200);
    expect(result.text).toContain(visible);
    expect(result.text).not.toMatch(
      /hidden-|private\.webp|orphan\.webp|other-bucket\.webp/,
    );
  });

  it('rejects the real privileged fixture connection in the database startup check', async () => {
    await expect(owner.verifyPublicRuntime()).rejects.toThrow(
      'Public database role verification failed.',
    );
  });

  it.each([
    [
      'TEMP through PUBLIC',
      'GRANT TEMP ON DATABASE heritej_phase6b_test TO PUBLIC',
      'REVOKE TEMP ON DATABASE heritej_phase6b_test FROM PUBLIC',
    ],
    [
      'a staff column grant',
      'GRANT SELECT (user_id) ON heritej.app_profiles TO heritej_public_api',
      'REVOKE SELECT (user_id) ON heritej.app_profiles FROM heritej_public_api',
    ],
    [
      'a legacy raw editorial grant',
      'GRANT SELECT (body) ON heritej.content TO heritej_public_api',
      'REVOKE SELECT (body) ON heritej.content FROM heritej_public_api',
    ],
    [
      'an unexpected API column on an approved relation',
      'GRANT SELECT (updated_at) ON heritej.content TO heritej_public_api',
      'REVOKE SELECT (updated_at) ON heritej.content FROM heritej_public_api',
    ],
    [
      'an unexpected media reader column on an approved relation',
      'GRANT SELECT (title) ON heritej.content TO heritej_public_media_reader',
      'REVOKE SELECT (title) ON heritej.content FROM heritej_public_media_reader',
    ],
    [
      'a missing media reader column grant',
      'REVOKE SELECT (bucket) ON heritej.content_media_assets FROM heritej_public_media_reader',
      'GRANT SELECT (bucket) ON heritej.content_media_assets TO heritej_public_media_reader',
    ],
    [
      'table SELECT inherited through PUBLIC',
      'GRANT SELECT ON heritej.content TO PUBLIC',
      'REVOKE SELECT ON heritej.content FROM PUBLIC',
    ],
    [
      'projection schema USAGE',
      'GRANT USAGE ON SCHEMA heritej_projection TO heritej_public_media_reader',
      'REVOKE USAGE ON SCHEMA heritej_projection FROM heritej_public_media_reader',
    ],
    [
      'database CREATE',
      'GRANT CREATE ON DATABASE heritej_phase6b_test TO heritej_public_media_reader',
      'REVOKE CREATE ON DATABASE heritej_phase6b_test FROM heritej_public_media_reader',
    ],
  ])('rejects the named login with %s', async (_, grant, revoke) => {
    const db = owner.getClient();
    const publicUrl = new URL(
      'postgresql://heritej_public_api@127.0.0.1/' + database,
    );
    publicUrl.port = port!;
    publicUrl.password = password!;
    const databaseService = new DatabaseService(
      validateEnvironment({
        NODE_ENV: 'test',
        APP_RUNTIME_MODE: 'public',
        DATABASE_URL: publicUrl.href,
        SUPABASE_URL: 'https://fixture.example.test',
        PUBLIC_CONTENT_BUCKET: 'published-media',
      }),
    );
    await db.$executeRawUnsafe(grant);
    try {
      await expect(databaseService.verifyPublicRuntime()).rejects.toThrow(
        'Public database role verification failed.',
      );
    } finally {
      await db.$executeRawUnsafe(revoke);
      await databaseService.onApplicationShutdown();
    }
  });

  it('returns 404 for hidden details', async () => {
    const server = app.getHttpServer();
    await request(server).get('/api/v1/content/hidden-draft').expect(404);
    await request(server).get('/api/v1/events/hidden-workshop').expect(404);
  });

  it('keeps staff and identity routes absent even with a bearer header', async () => {
    const server = app.getHttpServer();
    const staff = '/api/v1/ops/users/' + actor;
    const routes = [
      request(server).get('/api/v1/me'),
      request(server).post('/api/v1/me/profile'),
      request(server).get('/api/v1/ops/users'),
      request(server).get(staff),
      request(server).patch(staff),
      request(server).post(staff + '/roles'),
      request(server).delete(staff + '/roles/admin'),
      request(server).get('/api/v1/ops/audit'),
    ];
    for (const route of routes) {
      await route.set('Authorization', 'Bearer test.jwt.signature').expect(404);
    }
    await request(server).get('/api/docs').expect(404);
  });

  it('exposes only the allowlisted projection to direct SQL readers', async () => {
    const content = await publicPool.query(
      "SELECT public_document_v1 AS document FROM heritej.content WHERE slug='public-news'",
    );
    const story = await publicPool.query(
      "SELECT public_document_v1 AS document FROM heritej.content WHERE slug='public-story'",
    );
    const event = await publicPool.query(
      "SELECT public_details_v1 AS details FROM heritej.events WHERE slug='public-workshop'",
    );
    expect(content.rows).toEqual([
      {
        document: {
          body: [{ type: 'paragraph', text: 'Public body wording' }],
          metadata: {
            locationLabel: 'Public location',
            source: {
              label: 'Public source',
              url: publicSourceUrl,
            },
            author: { bio: 'Public biography' },
            tags: [],
          },
          visualSections: [],
        },
      },
    ]);
    expect(story.rows).toMatchObject([
      {
        document: {
          metadata: { source: { label: 'Museum archive' } },
          visualSections: [
            { id: 'public-fact', type: 'fact', text: 'Public visual fact' },
          ],
        },
      },
    ]);
    expect(event.rows).toEqual([
      {
        details: [{ type: 'paragraph', text: 'Public event wording' }],
      },
    ]);
    expect(JSON.stringify([content.rows, story.rows, event.rows])).not.toMatch(
      /fixture-(body|metadata|visual|event|malformed|hidden|author|secret|other-content)/,
    );
    const hidden = await publicPool.query(
      "SELECT public_document_v1 FROM heritej.content WHERE slug IN ('hidden-draft','hidden-scheduled','hidden-future')",
    );
    expect(hidden.rows).toEqual([]);
    const raw = await owner.getClient().content.findUniqueOrThrow({
      where: { slug: 'public-news' },
      select: { publicMetadata: true },
    });
    expect(raw.publicMetadata).toMatchObject({
      privateNote: 'fixture-metadata-private',
    });
  });

  it('shapes the same JSON inputs into the public HTTP contract', async () => {
    const server = app.getHttpServer();
    const content = await request(server)
      .get('/api/v1/content/public-news')
      .expect(200);
    expect(content.body.data.body).toEqual([
      { type: 'paragraph', text: 'Public body wording' },
    ]);
    expect(content.body.data).toMatchObject({
      locationLabel: 'Public location',
      source: { label: 'Public source', url: publicSourceUrl },
    });
    const story = await request(server)
      .get('/api/v1/content/public-story')
      .expect(200);
    expect(story.body.data.visualStory.sections).toEqual([
      {
        id: 'public-fact',
        type: 'fact',
        text: 'Public visual fact',
        title: null,
      },
    ]);
    expect(story.body.data.source).toEqual({
      label: 'Museum archive',
      url: null,
    });
    const editorial = await request(server)
      .get('/api/v1/content/public-editorial')
      .expect(200);
    expect(editorial.body.data.takeaways).toEqual(['Public takeaway']);
    const event = await request(server)
      .get('/api/v1/events/public-workshop')
      .expect(200);
    expect(event.body.data.publicDetails).toEqual([
      { type: 'paragraph', text: 'Public event wording' },
    ]);
    for (const response of [content, editorial, story, event])
      expect(response.text).not.toMatch(
        /fixture-.*private|fixture-author-internal|fixture-hidden-draft-block|fixture-malformed|fixture-secret/,
      );
  });

  it.each(sourceUrlCases)(
    'validates source URLs in SQL: $description',
    async ({ input, expected }) => {
      const [result] = await owner.getClient().$queryRaw<
        { url: string | null }[]
      >`
      SELECT heritej_projection.url_v2(${JSON.stringify(input)}::jsonb) AS url
    `;
      expect(result.url).toBe(expected);
    },
  );

  it('searches the projected body and source while excluding rejected fields and draft text', async () => {
    const server = app.getHttpServer();
    for (const query of ['body wording', 'public source']) {
      const result = await request(server)
        .get('/api/v1/search')
        .query({ q: query })
        .expect(200);
      expect(result.body.data.items).toEqual([
        expect.objectContaining({ slug: 'public-news' }),
      ]);
    }
    for (const query of [
      'fixture-body-private',
      'fixture-hidden-draft-block',
      'fixture-author-internal',
      'fixture-malformed-text',
      'fixture-secret',
    ]) {
      const result = await request(server)
        .get('/api/v1/search')
        .query({ q: query })
        .expect(200);
      expect(result.body.data.items).toEqual([]);
    }
  });

  it('preserves nested Visual Story, homepage media, and event detail response formats', async () => {
    const db = owner.getClient();
    const video = await db.contentMediaAsset.create({
      data: {
        bucket: 'published-media',
        objectPath: 'public-hero.mp4',
        mimeType: 'video/mp4',
        isPublic: true,
      },
    });
    await db.content.update({
      where: { slug: 'public-story' },
      data: {
        featured: true,
        coverMediaId: visibleMedia,
        publicMetadata: { homeHeroVideoMediaId: video.id },
        body: [
          {
            type: 'image',
            mediaId: visibleMedia,
            editorialNote: 'omit-body-note',
          },
        ],
        visualSections: [
          {
            id: 'public-gallery',
            type: 'gallery',
            entries: [
              {
                id: 'image',
                mediaId: visibleMedia,
                privateNote: 'omit-gallery-note',
              },
            ],
          },
          {
            id: 'public-hotspots',
            type: 'hotspots',
            mediaId: visibleMedia,
            entries: [
              { id: 'valid', title: 'Public marker', x: 25, y: 60 },
              { id: 'invalid', title: 'omit-invalid-marker', x: 101, y: 60 },
            ],
          },
          {
            id: 'public-timeline',
            type: 'timeline',
            entries: [{ id: 'date', era: '1900', title: 'Public date' }],
          },
        ],
        media: {
          create: [
            { mediaId: visibleMedia, role: 'inline', position: 0 },
            { mediaId: video.id, role: 'inline', position: 1 },
          ],
        },
      },
    });
    await db.event.update({
      where: { slug: 'public-workshop' },
      data: {
        publicDetails: [
          {
            type: 'faq',
            question: 'When?',
            answer: 'This evening.',
            extra: 'omit-event-note',
          },
          { type: 'schedule_note', title: 'Doors', text: 'Open early.' },
        ],
      },
    });
    const server = app.getHttpServer();
    const story = await request(server)
      .get('/api/v1/content/public-story')
      .expect(200);
    expect(story.body.data.body).toEqual([
      {
        type: 'image',
        image: expect.objectContaining({
          url: expect.stringContaining('public-cover.webp'),
        }),
      },
    ]);
    expect(story.body.data.visualStory.sections).toMatchObject([
      { type: 'gallery', entries: [{ id: 'image' }] },
      { type: 'hotspots', entries: [{ id: 'valid', x: 25, y: 60 }] },
      {
        type: 'timeline',
        entries: [{ id: 'date', era: '1900', title: 'Public date' }],
      },
    ]);
    const home = await request(server).get('/api/v1/home').expect(200);
    expect(home.body.data.hero.video).toMatchObject({
      mimeType: 'video/mp4',
      url: expect.stringContaining('/public-hero.mp4'),
    });
    const event = await request(server)
      .get('/api/v1/events/public-workshop')
      .expect(200);
    expect(event.body.data.publicDetails).toEqual([
      { type: 'faq', question: 'When?', answer: 'This evening.' },
      { type: 'schedule_note', title: 'Doors', text: 'Open early.' },
    ]);
    for (const response of [story, home, event]) {
      expect(response.text).not.toMatch(
        /omit-|privateNote|editorialNote|mediaId/,
      );
    }
  });

  it('hides projections, search rows, taxonomy and relations after category deactivation', async () => {
    const db = owner.getClient();
    const server = app.getHttpServer();
    await db.contentCategory.update({
      where: { slug: 'craft' },
      data: { isActive: false },
    });
    try {
      await request(server).get('/api/v1/content/public-news').expect(404);
      await request(server).get('/api/v1/events/public-workshop').expect(404);
      await request(server).get('/api/v1/categories/craft/content').expect(404);
      const search = await request(server)
        .get('/api/v1/search')
        .query({ q: 'needle' })
        .expect(200);
      expect(search.body.data.items).toEqual([]);
      const calendar = await request(server)
        .get('/api/v1/events/calendar?month=2032-02&tz=UTC')
        .expect(200);
      expect(calendar.body.data.eventCount).toBe(0);
      for (const sql of [
        'SELECT public_document_v1 FROM heritej.content',
        'SELECT public_details_v1 FROM heritej.events',
        'SELECT content_id FROM heritej.content_event_links',
        'SELECT object_path FROM heritej.content_media_assets',
      ]) {
        expect((await publicPool.query(sql)).rowCount).toBe(0);
      }
    } finally {
      await db.contentCategory.update({
        where: { slug: 'craft' },
        data: { isActive: true },
      });
    }
  });

  it('updates projected content and search transactionally and rolls back a discarded edit', async () => {
    const db = owner.getClient();
    const server = app.getHttpServer();
    await expect(
      db.$transaction(async (tx) => {
        await tx.content.update({
          where: { slug: 'public-news' },
          data: { body: [{ type: 'paragraph', text: 'rollbackword' }] },
        });
        throw new Error('discarded edit');
      }),
    ).rejects.toThrow('discarded edit');
    const discarded = await request(server)
      .get('/api/v1/search')
      .query({ q: 'rollbackword' })
      .expect(200);
    expect(discarded.body.data.items).toEqual([]);
    await db.$transaction(async (tx) => {
      await tx.content.update({
        where: { slug: 'public-news' },
        data: {
          body: [
            {
              type: 'paragraph',
              text: 'committedword',
              privateNote: 'newlyprivate',
            },
          ],
        },
      });
      await tx.event.update({
        where: { slug: 'public-workshop' },
        data: { publicDetails: [{ type: 'heading', text: 'New agenda' }] },
      });
    });
    const updated = await request(server)
      .get('/api/v1/content/public-news')
      .expect(200);
    expect(updated.body.data.body).toEqual([
      { type: 'paragraph', text: 'committedword' },
    ]);
    const agenda = await request(server)
      .get('/api/v1/events/public-workshop')
      .expect(200);
    expect(agenda.body.data.publicDetails).toEqual([
      { type: 'heading', text: 'New agenda' },
    ]);
    const found = await request(server)
      .get('/api/v1/search')
      .query({ q: 'committedword' })
      .expect(200);
    expect(found.body.data.items).toEqual([
      expect.objectContaining({ slug: 'public-news' }),
    ]);
    for (const query of ['body wording', 'newlyprivate']) {
      const gone = await request(server)
        .get('/api/v1/search')
        .query({ q: query })
        .expect(200);
      expect(gone.body.data.items).toEqual([]);
    }
  });

  it('publishes and takes down content, assets, events and cross-links on the next read', async () => {
    const db = owner.getClient();
    const server = app.getHttpServer();
    await db.content.update({
      where: { id: draftId },
      data: {
        status: 'published',
        body: [{ type: 'quote', text: 'publishedseed' }],
      },
    });
    await request(server).get('/api/v1/content/hidden-draft').expect(200);
    expect(
      (
        await publicPool.query(
          "SELECT object_path FROM heritej.content_media_assets WHERE object_path='draft-only.webp'",
        )
      ).rowCount,
    ).toBe(1);
    const published = await request(server)
      .get('/api/v1/search')
      .query({ q: 'publishedseed' })
      .expect(200);
    expect(published.body.data.items).toEqual([
      expect.objectContaining({ slug: 'hidden-draft' }),
    ]);

    await db.$transaction(async (tx) => {
      await tx.content.update({
        where: { id: draftId },
        data: { status: 'unpublished' },
      });
      await tx.event.update({
        where: { slug: 'public-workshop' },
        data: { restricted: true },
      });
    });
    await request(server).get('/api/v1/content/hidden-draft').expect(404);
    await request(server).get('/api/v1/events/public-workshop').expect(404);
    const removed = await request(server)
      .get('/api/v1/search')
      .query({ q: 'publishedseed' })
      .expect(200);
    expect(removed.body.data.items).toEqual([]);
    for (const query of [
      "SELECT object_path FROM heritej.content_media_assets WHERE object_path IN ('draft-only.webp','public-event-gallery.webp')",
      'SELECT starts_at FROM heritej.event_sessions',
      'SELECT content_id FROM heritej.content_event_links',
      'SELECT media_id FROM heritej.event_media',
    ]) {
      expect((await publicPool.query(query)).rowCount).toBe(0);
    }
  });

  it('counts distinct restricted-runtime calendar hits and honors lifecycle and local day boundaries', async () => {
    const db = owner.getClient();
    const category = await db.contentCategory.create({
      data: { slug: 'calendar-proof', name: 'Calendar proof' },
    });
    const event = {
      categoryId: category.id,
      title: 'Calendar event',
      summary: 'Calendar fixture',
      mode: 'in_person' as const,
      status: 'published' as const,
      publishedAt,
    };
    const timed = {
      kind: 'timed' as const,
      startsAt: new Date('2035-03-31T06:00:00Z'),
      timeZone: 'UTC',
    };
    const server = app.getHttpServer();
    const calendar = (month: string, tz = 'Asia/Kolkata') =>
      request(server)
        .get('/api/v1/events/calendar')
        .query({ category: category.slug, month, tz })
        .expect(200);
    try {
      await db.$transaction(
        async (tx) => {
          await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
          for (let index = 0; index < 9; index++) {
            await tx.event.create({
              data: {
                ...event,
                slug: `calendar-timed-${index}`,
                sessions: {
                  create:
                    index === 0
                      ? [
                          timed,
                          {
                            ...timed,
                            startsAt: new Date('2035-03-31T07:00:00Z'),
                          },
                        ]
                      : [timed],
                },
              },
            });
          }
          await tx.event.create({
            data: {
              ...event,
              slug: 'calendar-all-day',
              sessions: {
                create: {
                  kind: 'all_day',
                  startsAt: new Date('2035-03-30T18:30:00Z'),
                  endsAt: new Date('2035-04-01T18:30:00Z'),
                  timeZone: 'Asia/Kolkata',
                },
              },
            },
          });
          for (const hidden of [
            { slug: 'calendar-unpublished', status: 'unpublished' },
            {
              slug: 'calendar-scheduled',
              status: 'scheduled',
              publishedAt: future,
            },
            { slug: 'calendar-future', publishedAt: future },
            { slug: 'calendar-restricted', restricted: true },
            { slug: 'calendar-cancelled', lifecycle: 'cancelled' },
            { slug: 'calendar-postponed', lifecycle: 'postponed' },
          ] as const) {
            await tx.event.create({
              data: { ...event, ...hidden, sessions: { create: timed } },
            });
          }
        },
        { timeout: 15_000 },
      );
      const march = (await calendar('2035-03')).body.data;
      expect(march).toMatchObject({
        month: '2035-03',
        timeZone: 'Asia/Kolkata',
        eventCount: 10,
        dayBuckets: [{ date: '2035-03-31', count: 10, hasMore: true }],
      });
      const previews = march.dayBuckets[0].items as { slug: string }[];
      expect(previews).toHaveLength(8);
      expect(new Set(previews.map(({ slug }) => slug)).size).toBe(8);
      expect(
        previews.every(({ slug }) =>
          /^calendar-(all-day|timed-\d)$/.test(slug),
        ),
      ).toBe(true);
      const overflow = await request(server)
        .get('/api/v1/events')
        .query({
          category: category.slug,
          tz: 'Asia/Kolkata',
          from: '2035-03-31',
          to: '2035-03-31',
          lifecycle: 'confirmed',
        })
        .expect(200);
      expect(overflow.body.data.items).toHaveLength(10);

      const april = (await calendar('2035-04')).body.data;
      expect(april).toMatchObject({
        eventCount: 1,
        dayBuckets: [
          {
            date: '2035-04-01',
            count: 1,
            hasMore: false,
            items: [
              {
                slug: 'calendar-all-day',
                schedule: {
                  kind: 'all_day',
                  startDate: '2035-03-31',
                  endDateExclusive: '2035-04-02',
                  timeZone: 'Asia/Kolkata',
                },
              },
            ],
          },
        ],
      });
      const utc = (await calendar('2035-03', 'UTC')).body.data;
      expect(utc.dayBuckets.map(({ date }: { date: string }) => date)).toEqual([
        '2035-03-30',
        '2035-03-31',
      ]);
      await calendar('2035-05').then(({ body }) =>
        expect(body.data).toEqual({
          month: '2035-05',
          timeZone: 'Asia/Kolkata',
          eventCount: 0,
          dayBuckets: [],
        }),
      );

      await db.event.update({
        where: { slug: 'calendar-timed-0' },
        data: { lifecycle: 'postponed' },
      });
      expect((await calendar('2035-03')).body.data.eventCount).toBe(9);
      await request(server)
        .get('/api/v1/events/calendar-timed-0')
        .expect(200)
        .expect(({ body }) => expect(body.data.lifecycle).toBe('postponed'));
      for (const slug of [
        'calendar-unpublished',
        'calendar-scheduled',
        'calendar-future',
        'calendar-restricted',
      ]) {
        await request(server).get(`/api/v1/events/${slug}`).expect(404);
      }
    } finally {
      await db.event.deleteMany({ where: { categoryId: category.id } });
      await db.contentCategory.delete({ where: { id: category.id } });
    }
  }, 25_000);

  it('retains earliest related sessions and ongoing, upcoming and completed event semantics', async () => {
    const db = owner.getClient();
    const category = await db.contentCategory.create({
      data: { slug: 'session-proof', name: 'Session proof' },
    });
    const server = app.getHttpServer();
    const now = Date.now();
    const day = 86_400_000;
    const session = (start: number, end: number) => ({
      kind: 'timed' as const,
      timeZone: 'UTC',
      startsAt: new Date(now + start * day),
      endsAt: new Date(now + end * day),
    });
    const finished = session(-4, -3);
    const laterFinished = session(-2, -1);
    const ongoing = session(-1, 1);
    const upcoming = session(2, 3);
    try {
      await db.$transaction(
        async (tx) => {
          await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
          for (const [slug, sessions] of [
            ['session-ongoing', [finished, ongoing, upcoming]],
            ['session-completed', [finished, laterFinished]],
            ['session-upcoming', [upcoming]],
          ] as const) {
            await tx.event.create({
              data: {
                categoryId: category.id,
                slug,
                title: 'Session fixture',
                summary: 'Session fixture',
                mode: 'in_person',
                status: 'published',
                publishedAt,
                sessions: { create: [...sessions] },
              },
            });
          }
        },
        { timeout: 15_000 },
      );
      const content = await db.content.findUniqueOrThrow({
        where: { slug: 'public-news' },
      });
      const linked = await db.event.findUniqueOrThrow({
        where: { slug: 'session-ongoing' },
      });
      await db.contentEventLink.create({
        data: { contentId: content.id, eventId: linked.id, position: 2 },
      });
      for (const [timeframe, slugs] of [
        ['upcoming', ['session-ongoing', 'session-upcoming']],
        ['past', ['session-completed']],
      ] as const) {
        const response = await request(server)
          .get('/api/v1/events')
          .query({ category: category.slug, timeframe })
          .expect(200);
        expect(
          response.body.data.items.map(({ slug }: { slug: string }) => slug),
        ).toEqual(slugs);
      }
      const article = await request(server)
        .get('/api/v1/content/public-news')
        .expect(200);
      expect(article.body.data.relatedEvents).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            slug: 'session-ongoing',
            schedule: expect.objectContaining({
              startsAt: finished.startsAt.toISOString(),
            }),
          }),
        ]),
      );
      for (const [slug, slot] of [
        ['session-ongoing', ongoing],
        ['session-completed', laterFinished],
        ['session-upcoming', upcoming],
      ] as const) {
        const response = await request(server)
          .get(`/api/v1/events/${slug}`)
          .expect(200);
        expect(response.body.data.schedule.startsAt).toBe(
          slot.startsAt.toISOString(),
        );
      }
    } finally {
      await db.event.deleteMany({ where: { categoryId: category.id } });
      await db.contentCategory.delete({ where: { id: category.id } });
    }
  }, 20_000);
});
