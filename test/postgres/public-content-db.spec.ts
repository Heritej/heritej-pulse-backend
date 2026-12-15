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
import { DatabaseService } from '../../src/database/database.service.js';
import type { Prisma } from '../../src/generated/prisma/client.js';
import { PublicContentService } from '../../src/modules/public-content/public-content.service.js';

import { PublicEventsService } from '../../src/modules/public-events/public-events.service.js';

const published = new Date('2026-01-01T10:00:00Z');
const future = new Date('2099-01-01T10:00:00Z');
const hidden = [
  'draft-only',
  'review-only',
  'scheduled-only',
  'published-too-early',
  'archived-only',
  'unpublished-only',
  'inactive-category',
];

describe('public content through a disposable PostgreSQL runtime role', () => {
  let app: INestApplication;
  let owner: DatabaseService;
  let ownerService: PublicContentService;
  let runtime: DatabaseService;

  beforeAll(async () => {
    const local = process.env.PHASE2_TEST_DATABASE_URL;
    if (
      !local ||
      !/^postgresql:\/\/heritej_phase2_local_test@127\.0\.0\.1:\d+\/heritej_phase2_test$/.test(
        local,
      )
    ) {
      throw new Error(
        'Public content database tests require the isolated loopback fixture database.',
      );
    }
    const environment = validateEnvironment({
      NODE_ENV: 'test',
      DATABASE_URL: local.replace(
        '://heritej_phase2_local_test@',
        '://heritej_phase2_runtime_fixture@',
      ),
      SUPABASE_URL: 'https://content.example.test',
      PUBLIC_CONTENT_BUCKET: 'published-media',
    });
    owner = new DatabaseService({ ...environment, databaseUrl: local });
    ownerService = new PublicContentService(owner, environment);
    await owner.getClient().$transaction(
      async (db) => {
        await db.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;

        const architecture = await db.contentCategory.create({
          data: { name: 'Architecture', slug: 'architecture', displayOrder: 2 },
        });
        const crafts = await db.contentCategory.create({
          data: { name: 'Crafts', slug: 'crafts', displayOrder: 1 },
        });
        const inactive = await db.contentCategory.create({
          data: { name: 'Inactive', slug: 'private-category', isActive: false },
        });
        const image = await db.contentMediaAsset.create({
          data: {
            bucket: 'published-media',
            objectPath: 'heritage/stone arch.webp',
            mimeType: 'image/webp',
            isPublic: true,
            altText: 'Stone arch',
            caption: 'A carved arch',
            credit: 'Fixture credit',
            width: 720,
            height: 480,
          },
        });
        const privateAsset = await db.contentMediaAsset.create({
          data: {
            bucket: 'published-media',
            objectPath: 'private-draft.webp',
            mimeType: 'image/webp',
            altText: 'SECRET_PRIVATE',
          },
        });
        const otherBucket = await db.contentMediaAsset.create({
          data: {
            bucket: 'quarantine',
            objectPath: 'wrong-bucket.webp',
            mimeType: 'image/webp',
            isPublic: true,
          },
        });
        const gallery = await db.contentMediaAsset.create({
          data: {
            bucket: 'published-media',
            objectPath: 'gallery-first.webp',
            mimeType: 'image/webp',
            isPublic: true,
          },
        });
        const body: Prisma.InputJsonArray = [
          {
            type: 'heading',
            level: 2,
            text: 'Stone carvings',
            internalNote: 'PRIVATE_INDEX_TERM',
          },
          { type: 'paragraph', text: 'The arch has rare epigraphy.' },
          { type: 'editor-note', text: 'SENSITIVEEDITORIAL' },
          {
            type: 'image',
            mediaId: privateAsset.id,
            url: 'https://private.example.test/draft',
          },
          { type: 'image', mediaId: otherBucket.id },
          { type: 'image', mediaId: image.id },
        ];
        await db.content.create({
          data: {
            id: '00000000-0000-4000-8000-000000000003',
            slug: 'stone-arch',
            title: 'Heritage stone arch',
            type: 'heritage_story',
            categoryId: architecture.id,
            summary: 'Visit the conserved arch',
            authorName: 'Archaeology Desk',
            status: 'published',
            publishedAt: published,
            featured: true,
            coverMediaId: image.id,
            body,
            media: {
              createMany: {
                data: [
                  { role: 'inline', position: 0, mediaId: image.id },
                  { role: 'inline', position: 1, mediaId: privateAsset.id },
                  { role: 'inline', position: 2, mediaId: otherBucket.id },
                  { role: 'gallery', position: 2, mediaId: image.id },
                  { role: 'gallery', position: 1, mediaId: gallery.id },
                  { role: 'gallery', position: 3, mediaId: privateAsset.id },
                ],
              },
            },
            seoTitle: 'Stone arch guide',
          },
        });
        await db.content.createMany({
          data: [
            {
              id: '00000000-0000-4000-8000-000000000002',
              slug: 'stone-news',
              title: 'Heritage news',
              type: 'news',
              categoryId: architecture.id,
              summary: 'A stone discovery',
              status: 'published',
              publishedAt: published,
              coverMediaId: privateAsset.id,
            },
            {
              id: '00000000-0000-4000-8000-000000000001',
              slug: 'craft-editorial',
              title: 'Heritage craft',
              type: 'editorial',
              categoryId: crafts.id,
              summary: 'Editorial on makers',
              status: 'published',
              publishedAt: published,
              featured: true,
            },
            {
              slug: 'craft-article',
              title: 'Craft techniques',
              type: 'article',
              categoryId: crafts.id,
              summary: 'Craft traditions',
              status: 'published',
              publishedAt: new Date('2025-12-31T23:00:00Z'),
            },
            ...(
              [
                ['draft-only', 'draft', published],
                ['review-only', 'review', published],
                ['scheduled-only', 'scheduled', published],
                ['published-too-early', 'published', future],
                ['archived-only', 'archived', published],
                ['unpublished-only', 'unpublished', published],
                ['inactive-category', 'published', published],
              ] as const
            ).map(([slug, status, publishedAt]) => ({
              slug,
              status,
              publishedAt,
              title: 'Hiddenneedle stone heritage',
              summary: 'Do not expose',
              type: 'news' as const,
              featured: true,
              categoryId:
                slug === 'inactive-category' ? inactive.id : architecture.id,
            })),
          ],
        });
      },
      { timeout: 15000 },
    );

    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ENVIRONMENT)
      .useValue(environment)
      .compile();
    app = module.createNestApplication({ logger: false, bodyParser: false });
    configureApp(app);
    await app.init();
    runtime = app.get(DatabaseService);
  }, 15000);

  afterAll(async () => {
    await Promise.all([app?.close(), owner?.onApplicationShutdown()]);
  });

  it('shows only published rows, applies filters, and breaks equal-date ties consistently', async () => {
    const server = app.getHttpServer();
    const all = await request(server)
      .get('/api/v1/content?limit=2')
      .expect(200);
    expect(all.body.data).toMatchObject({
      page: 1,
      limit: 2,
      hasMore: true,
      items: [{ slug: 'stone-arch' }, { slug: 'stone-news', coverImage: null }],
    });
    const page2 = await request(server)
      .get('/api/v1/content?limit=2&page=2')
      .expect(200);
    expect(page2.body.data).toMatchObject({
      hasMore: false,
      items: [{ slug: 'craft-editorial' }, { slug: 'craft-article' }],
    });
    const filter = await request(server)
      .get('/api/v1/content?type=news&category=architecture')
      .expect(200);
    expect(
      filter.body.data.items.map((item: { slug: string }) => item.slug),
    ).toEqual(['stone-news']);
    const latest = await request(server)
      .get('/api/v1/content/latest?limit=1')
      .expect(200);
    expect(latest.body.data.items).toMatchObject([{ slug: 'stone-arch' }]);
    const featured = await request(server)
      .get('/api/v1/content/featured')
      .expect(200);
    expect(
      featured.body.data.items.map((item: { slug: string }) => item.slug),
    ).toEqual(['stone-arch', 'craft-editorial']);
    const ownerList = await ownerService.list({ limit: 20, page: 1 });
    expect(ownerList.items.map((item) => item.slug)).toEqual([
      'stone-arch',
      'stone-news',
      'craft-editorial',
      'craft-article',
    ]);
  });

  it('projects detail and same-category related items without private media or internal fields', async () => {
    const server = app.getHttpServer();
    const { body, text } = await request(server)
      .get('/api/v1/content/stone-arch')
      .expect(200);
    expect(body.data).toMatchObject({
      slug: 'stone-arch',
      authorName: 'Archaeology Desk',
      canonicalHref: '/story/stone-arch',
      publishedAt: published.toISOString(),
      seoTitle: 'Stone arch guide',
      coverImage: { width: 720, height: 480, credit: 'Fixture credit' },
      related: [{ slug: 'stone-news', coverImage: null }],
    });
    expect(body.data.body.map((block: { type: string }) => block.type)).toEqual(
      ['heading', 'paragraph', 'image'],
    );
    expect(
      body.data.gallery.map((entry: { url: string }) =>
        entry.url.split('/').at(-1),
      ),
    ).toEqual(['gallery-first.webp', 'stone%20arch.webp']);
    expect(body.data).not.toHaveProperty('id');
    expect(body.data).not.toHaveProperty('status');
    expect(text).not.toMatch(
      /PRIVATE_INDEX_TERM|SENSITIVEEDITORIAL|SECRET_PRIVATE|wrong-bucket|private-draft|private\.example|mediaId|objectPath/,
    );
    for (const slug of [...hidden, 'missing'])
      await request(server)
        .get('/api/v1/content/' + slug)
        .expect(404);
  });

  it('counts only publicly visible category items and keeps category lists scoped', async () => {
    const server = app.getHttpServer();
    const result = await request(server).get('/api/v1/categories').expect(200);
    expect(result.body.data.items).toMatchObject([
      { slug: 'crafts', publishedCount: 2 },
      { slug: 'architecture', publishedCount: 2 },
    ]);
    const category = await request(server)
      .get('/api/v1/categories/architecture/content?type=news')
      .expect(200);
    expect(category.body.data.items).toMatchObject([{ slug: 'stone-news' }]);
    await request(server)
      .get('/api/v1/categories/private-category/content')
      .expect(404);
  });

  it('searches public title, summary and text with the same filters and pagination', async () => {
    const server = app.getHttpServer();
    const result = await request(server)
      .get('/api/v1/search?q=stone&category=architecture&type=news')
      .expect(200);
    expect(result.body.data.items).toMatchObject([{ slug: 'stone-news' }]);
    const bodyWord = await request(server)
      .get('/api/v1/search?q=epigraphy')
      .expect(200);
    expect(bodyWord.body.data.items).toMatchObject([{ slug: 'stone-arch' }]);
    const page2 = await request(server)
      .get('/api/v1/search?q=heritage&page=2&limit=1')
      .expect(200);
    expect(page2.body.data).toMatchObject({
      hasMore: true,
      items: [{ slug: 'stone-news' }],
    });
    for (const q of [
      'hiddenneedle',
      'PRIVATE_INDEX_TERM',
      'SENSITIVEEDITORIAL',
      "heritage' OR 1=1",
      'zzzzmissing',
    ]) {
      const empty = await request(server)
        .get('/api/v1/search')
        .query({ q })
        .expect(200);
      expect(empty.body.data).toMatchObject({ items: [], hasMore: false });
    }
  });

  it('enforces the publication checks and grants the runtime role read-only content access', async () => {
    const db = owner.getClient();
    const category = await db.contentCategory.findUniqueOrThrow({
      where: { slug: 'architecture' },
    });
    const required = {
      title: 'DB constraint fixture',
      summary: 'Fixture',
      type: 'article' as const,
      categoryId: category.id,
    };
    await expect(
      db.content.create({
        data: { ...required, slug: 'null-published-at', status: 'published' },
      }),
    ).rejects.toThrow();
    await expect(
      db.content.create({ data: { ...required, slug: 'featured' } }),
    ).rejects.toThrow();
    await expect(
      runtime.getClient().content.findUnique({ where: { slug: 'draft-only' } }),
    ).resolves.toBeNull();
    await expect(
      runtime.getClient().content.update({
        where: { slug: 'stone-arch' },
        data: { featured: false },
      }),
    ).rejects.toThrow();
    const indexes = await db.$queryRaw<
      { index_exists: boolean; anon_select: boolean }[]
    >`
      SELECT to_regclass('heritej.content_public_search_idx') IS NOT NULL AS index_exists,
        has_table_privilege('anon', 'heritej.content', 'SELECT') AS anon_select
    `;
    expect(indexes).toEqual([{ index_exists: true, anon_select: false }]);
  });
  describe('Phase 4B public website', () => {
    const api = '/api/v1';
    const eventMonth = '2032-02';
    const firstSession = '2032-02-10T17:45:00.000Z';
    const secondSession = '2032-02-20T04:30:00.000Z';

    beforeAll(async () => {
      await owner.getClient().$transaction(
        async (db) => {
          await db.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
          const active = await db.contentCategory.findUniqueOrThrow({
            where: { slug: 'crafts' },
          });
          const inactive = await db.contentCategory.findUniqueOrThrow({
            where: { slug: 'private-category' },
          });
          const textile = await db.contentCategory.create({
            data: { name: 'Textiles', slug: 'textiles' },
          });
          const cover = await db.contentMediaAsset.create({
            data: {
              bucket: 'published-media',
              objectPath: 'phase4/event.webp',
              mimeType: 'image/webp',
              isPublic: true,
              altText: 'Workshop',
              caption: 'Weaving',
              credit: 'Public collection',
            },
          });
          const privateAsset = await db.contentMediaAsset.create({
            data: {
              bucket: 'published-media',
              objectPath: 'phase4/restricted.webp',
              mimeType: 'image/webp',
            },
          });
          const video = await db.contentMediaAsset.create({
            data: {
              bucket: 'published-media',
              objectPath: 'phase4/hero.mp4',
              mimeType: 'video/mp4',
              isPublic: true,
            },
          });
          const eventData = {
            summary: 'Public workshop',
            title: 'Weaving workshop',
            categoryId: active.id,
            coverMediaId: cover.id,
            mode: 'in_person' as const,
            status: 'published' as const,
            publishedAt: published,
            stateSlug: 'telangana',
            stateName: 'Telangana',
            citySlug: 'hyderabad',
            cityName: 'Hyderabad',
            venueName: 'Craft Hall',
          };
          const session = {
            kind: 'timed' as const,
            startsAt: new Date(firstSession),
            timeZone: 'Asia/Kolkata',
          };
          const event = await db.event.create({
            data: {
              ...eventData,
              slug: 'weaving-workshop',
              featured: true,
              access: 'free',
              organizerName: 'Craft archive',
              organizerWebsite: 'https://organizer.example.test/about',
              mapUrl: 'javascript:unsafe',
              publicDetails: [
                {
                  type: 'paragraph',
                  text: 'Join the guided workshop.',
                  staffNote: 'internal-fixture',
                },
                { type: 'html', text: '<script>fixture</script>' },
              ],
              sessions: {
                create: [
                  {
                    ...session,
                    title: 'Evening workshop',
                    endsAt: new Date('2032-02-10T19:30:00Z'),
                  },
                  {
                    ...session,
                    title: 'Morning workshop',
                    startsAt: new Date(secondSession),
                  },
                  {
                    ...session,
                    title: 'Morning demo',
                    startsAt: new Date('2032-02-20T05:30:00Z'),
                  },
                ],
              },
              media: {
                create: [
                  { mediaId: privateAsset.id, position: 0 },
                  { mediaId: cover.id, position: 1 },
                ],
              },
            },
          });
          await db.event.create({
            data: {
              ...eventData,
              slug: 'all-day-exhibition',
              stateSlug: 'goa',
              stateName: 'Goa',
              sessions: {
                create: {
                  kind: 'all_day',
                  timeZone: 'Asia/Kolkata',
                  startsAt: new Date('2032-02-28T18:30:00Z'),
                  endsAt: new Date('2032-02-29T18:30:00Z'),
                },
              },
            },
          });
          await db.event.create({
            data: {
              ...eventData,
              slug: 'past-exhibition',
              sessions: {
                create: {
                  ...session,
                  startsAt: new Date('2001-01-01T00:00:00Z'),
                },
              },
            },
          });
          await db.event.create({ data: { ...eventData, slug: 'date-tbd' } });
          for (const [slug, override] of [
            ['cancelled-workshop', { lifecycle: 'cancelled', featured: true }],
            ['postponed-workshop', { lifecycle: 'postponed' }],
            ['restricted-workshop', { restricted: true }],
            ['draft-workshop', { status: 'draft' }],
            ['future-workshop', { publishedAt: future }],
            ['inactive-workshop', { categoryId: inactive.id }],
          ] satisfies [string, Partial<Prisma.EventUncheckedCreateInput>][]) {
            await db.event.create({
              data: {
                ...eventData,
                ...override,
                slug,
                sessions: { create: session },
              },
            });
          }
          // Nine additional events for the overflow day. The workshop counts once despite two sessions.
          for (let i = 0; i < 9; i++) {
            await db.event.create({
              data: {
                ...eventData,
                slug: 'overflow-' + i,
                sessions: {
                  create: {
                    ...session,
                    startsAt: new Date('2032-02-20T06:00:00Z'),
                  },
                },
              },
            });
          }
          const news = await db.content.create({
            data: {
              slug: 'textile-update',
              title: 'Textile update',
              summary: 'News about a workshop',
              type: 'news',
              status: 'published',
              publishedAt: new Date('2026-01-02T19:15:00Z'),
              featured: true,
              categoryId: active.id,
              authorName: 'Editorial display',
              subtitle: 'Warpthread',
              readTimeMinutes: 8,
              regionSlug: 'telangana',
              seoTitle: 'Textile update official',
              publicMetadata: {
                source: {
                  label: 'Museum Dispatch',
                  url: 'https://publisher.example.test/story',
                },
                author: { bio: 'Public bio', portraitMediaId: cover.id },
                tags: ['Weaving'],
                privateNotes: 'unindexedcipher',
              },
              topics: {
                create: [{ categoryId: textile.id }, { categoryId: active.id }],
              },
              eventLinks: { create: { eventId: event.id, position: 0 } },
              media: {
                create: { role: 'inline', position: 0, mediaId: cover.id },
              },
            },
          });
          await db.content.create({
            data: {
              slug: 'loom-editorial',
              title: 'Loom editorial',
              summary: 'A public editorial',
              type: 'editorial',
              status: 'published',
              publishedAt: news.publishedAt,
              categoryId: active.id,
              authorName: 'Guest writer',
              publicMetadata: {
                issue: { label: 'Winter issue', month: '2026-01' },
                takeaways: ['Public takeaway'],
              },
              body: [
                { type: 'heading', id: 'the-loom', level: 2, text: 'The loom' },
              ],
            },
          });
          await db.content.create({
            data: {
              slug: 'loom-visual',
              title: 'Loom visual',
              summary: 'An image-led story',
              type: 'heritage_story',
              presentation: 'visual_story',
              status: 'published',
              publishedAt: news.publishedAt,
              categoryId: active.id,
              coverMediaId: cover.id,
              featured: true,
              publicMetadata: {
                locationLabel: 'Hyderabad',
                homeHeroVideoMediaId: video.id,
              },
              media: {
                create: [
                  { role: 'inline', position: 0, mediaId: cover.id },
                  { role: 'inline', position: 1, mediaId: privateAsset.id },
                  { role: 'inline', position: 2, mediaId: video.id },
                  { role: 'card', position: 0, mediaId: cover.id },
                ],
              },
              visualSections: [
                {
                  id: 'two',
                  type: 'gallery',
                  entries: [
                    { id: 'hidden', mediaId: privateAsset.id },
                    { id: 'image', mediaId: cover.id },
                  ],
                },
                {
                  id: 'one',
                  type: 'text',
                  text: 'An approved introduction',
                  staffNote: 'private section note',
                },
                {
                  id: 'unsupported',
                  type: 'html',
                  text: '<script>raw</script>',
                },
              ],
            },
          });
        },
        { timeout: 15000 },
      );
    }, 20000);

    it('filters and paginates events by lifecycle, location, search and real session times', async () => {
      const server = app.getHttpServer();
      const upcoming = await request(server)
        .get(api + '/events')
        .query({
          timeframe: 'upcoming',
          state: 'telangana',
          city: 'hyderabad',
          access: 'free',
          q: 'Craft Hall',
          limit: 1,
        })
        .expect(200)
        .expect('Cache-Control', 'no-store');
      expect(upcoming.body.data).toMatchObject({
        hasMore: false,
        items: [
          {
            slug: 'weaving-workshop',
            canonicalHref: '/event/weaving-workshop',
            schedule: { startsAt: firstSession, timeZone: 'Asia/Kolkata' },
          },
        ],
      });
      const past = await request(server)
        .get(api + '/events?timeframe=past')
        .expect(200);
      expect(
        past.body.data.items.map((item: { slug: string }) => item.slug),
      ).toEqual(['past-exhibition']);
      const back = await request(server)
        .get(api + '/events?limit=2&page=2&sort=schedule_desc')
        .expect(200);
      expect(back.body.data).toMatchObject({
        page: 2,
        limit: 2,
        hasMore: true,
      });
      const bounded = await request(server)
        .get(api + '/events')
        .query({
          from: '2032-02-20',
          to: '2032-02-20',
          q: 'Craft Hall',
          access: 'free',
        })
        .expect(200);
      expect(bounded.body.data.items).toMatchObject([
        { slug: 'weaving-workshop', schedule: { startsAt: secondSession } },
      ]);
      const empty = await request(server)
        .get(api + '/events?state=unknown-state')
        .expect(200);
      expect(empty.body.data).toEqual({
        items: [],
        page: 1,
        limit: 20,
        hasMore: false,
      });
    });

    it('returns detail, ordered sessions, filtered media and eligible cross-links', async () => {
      const server = app.getHttpServer();
      const res = await request(server)
        .get(api + '/events/weaving-workshop')
        .expect(200);
      expect(res.body.data).toMatchObject({
        organizer: {
          displayName: 'Craft archive',
          websiteUrl: 'https://organizer.example.test/about',
        },
        location: { mapUrl: null },
        sessions: [
          { title: 'Evening workshop', schedule: { startsAt: firstSession } },
          { title: 'Morning workshop', schedule: { startsAt: secondSession } },
          { title: 'Morning demo' },
        ],
        publicDetails: [
          { type: 'paragraph', text: 'Join the guided workshop.' },
        ],
        gallery: [
          {
            altText: 'Workshop',
            caption: 'Weaving',
            credit: 'Public collection',
          },
        ],
        relatedContent: [{ slug: 'textile-update' }],
      });
      expect(res.text).not.toMatch(
        /restricted\.webp|internal-fixture|mediaId|categoryId/,
      );
      for (const slug of [
        'does-not-exist',
        'restricted-workshop',
        'draft-workshop',
        'future-workshop',
        'inactive-workshop',
      ])
        await request(server)
          .get(api + '/events/' + slug)
          .expect(404);
      const ownerEvents = new PublicEventsService(
        owner,
        validateEnvironment({ NODE_ENV: 'test' }),
      );
      await expect(
        ownerEvents.detail('restricted-workshop'),
      ).rejects.toHaveProperty('status', 404);
      const cancelled = await request(server)
        .get(api + '/events/cancelled-workshop')
        .expect(200);
      expect(cancelled.body.data.lifecycle).toBe('cancelled');
      const undated = await request(server)
        .get(api + '/events/date-tbd')
        .expect(200);
      expect(undated.body.data).toMatchObject({
        schedule: { kind: 'tbd' },
        sessions: [],
      });
      const allDay = await request(server)
        .get(api + '/events/all-day-exhibition')
        .expect(200);
      expect(allDay.body.data.schedule).toEqual({
        kind: 'all_day',
        startDate: '2032-02-29',
        endDateExclusive: '2032-03-01',
        timeZone: 'Asia/Kolkata',
      });
    });

    it('returns scoped metadata and bounded calendar previews with exact distinct counts', async () => {
      const server = app.getHttpServer();
      const { body: metadata } = await request(server)
        .get(api + '/events/metadata?state=telangana')
        .expect(200);
      expect(metadata.data).toMatchObject({
        categories: [{ slug: 'crafts' }],
        cities: [{ slug: 'hyderabad', stateSlug: 'telangana' }],
      });
      const { body } = await request(server)
        .get(api + '/events/calendar')
        .query({ month: eventMonth, state: 'telangana' })
        .expect(200);
      expect(body.data.eventCount).toBe(10);
      expect(body.data.dayBuckets).toMatchObject([
        { date: '2032-02-10', count: 1, hasMore: false },
        { date: '2032-02-11', count: 1, hasMore: false },
        { date: '2032-02-20', count: 10, hasMore: true },
      ]);
      expect(body.data.dayBuckets[2].items).toHaveLength(8);
      const { body: overflow } = await request(server)
        .get(api + '/events')
        .query({
          from: '2032-02-20',
          to: '2032-02-20',
          state: 'telangana',
          lifecycle: 'confirmed',
        })
        .expect(200);
      expect(overflow.data.items).toHaveLength(10);
      const { body: leap } = await request(server)
        .get(api + '/events/calendar')
        .query({ month: eventMonth, state: 'goa' })
        .expect(200);
      expect(leap.data.dayBuckets).toMatchObject([
        {
          date: '2032-02-29',
          count: 1,
          items: [{ slug: 'all-day-exhibition' }],
        },
      ]);
      const { body: empty } = await request(server)
        .get(api + '/events/calendar?month=2002-03')
        .expect(200);
      expect(empty.data).toMatchObject({ dayBuckets: [], eventCount: 0 });
    });

    it('scopes news and editorial, aggregates archive dates and preserves search compatibility', async () => {
      const server = app.getHttpServer();
      const list = await request(server)
        .get(api + '/content')
        .query({
          type: 'news',
          topic: 'textiles',
          publishedFrom: '2026-01-03',
          publishedTo: '2026-01-03',
          sort: 'readtime_desc',
          includeTotal: 'true',
          limit: 1,
        })
        .expect(200);
      expect(list.body.data).toMatchObject({
        totalCount: 1,
        items: [{ slug: 'textile-update', readTimeMinutes: 8 }],
      });
      const later = await request(server)
        .get(
          api +
            '/content?type=news&category=textiles&page=2&limit=1&includeTotal=true',
        )
        .expect(200);
      expect(later.body.data).toMatchObject({
        totalCount: 1,
        items: [],
        hasMore: false,
      });
      const archive = await request(server)
        .get(api + '/content/archive?type=news&month=2026-01&category=textiles')
        .expect(200);
      expect(archive.body.data).toMatchObject({
        monthCount: 1,
        days: expect.arrayContaining([{ date: '2026-01-03', count: 1 }]),
      });
      expect(archive.body.data.days).toHaveLength(31);
      const utc = await request(server)
        .get(
          api +
            '/content/archive?type=news&month=2026-01&category=textiles&tz=UTC',
        )
        .expect(200);
      expect(utc.body.data.days[1]).toEqual({ date: '2026-01-02', count: 1 });
      const tags = await request(server)
        .get(api + '/categories?type=news')
        .expect(200);
      expect(tags.body.data.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ slug: 'crafts', publishedCount: 1 }),
          expect.objectContaining({ slug: 'textiles', publishedCount: 1 }),
        ]),
      );
      const editorial = await request(server)
        .get(api + '/content?type=editorial&sort=title_asc')
        .expect(200);
      expect(editorial.body.data.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ slug: 'loom-editorial' }),
        ]),
      );
      const detail = await request(server)
        .get(api + '/content/loom-editorial')
        .expect(200);
      expect(detail.body.data).toMatchObject({
        canonicalHref: '/featured/loom-editorial',
        authorDisplay: { name: 'Guest writer' },
        issue: { label: 'Winter issue' },
        takeaways: ['Public takeaway'],
        body: [{ type: 'heading', id: 'the-loom' }],
      });
      const news = await request(server)
        .get(api + '/content/textile-update')
        .expect(200);
      expect(news.body.data).toMatchObject({
        seoTitle: 'Textile update official',
        authorDisplay: {
          name: 'Editorial display',
          portrait: { altText: 'Workshop' },
        },
        source: { label: 'Museum Dispatch' },
        relatedEvents: [
          { slug: 'weaving-workshop', schedule: { kind: 'timed' } },
        ],
        adjacent: { previous: null, next: { slug: 'stone-news' } },
        relatedVisualStories: [{ slug: 'loom-visual' }],
      });
      expect(news.text).not.toContain('unindexedcipher');
      for (const q of ['Warpthread', 'Museum Dispatch', 'Editorial display']) {
        const result = await request(server)
          .get(api + '/search')
          .query({
            q,
            includeTotal: 'true',
            type: 'news',
            category: 'textiles',
          })
          .expect(200);
        expect(result.body.data).toMatchObject({
          items: [{ slug: 'textile-update' }],
          totalCount: 1,
        });
      }
      const privateSearch = await request(server)
        .get(api + '/search?q=unindexedcipher')
        .expect(200);
      expect(privateSearch.body.data.items).toEqual([]);
    });

    it('returns ordered visual sections and a stable eligible homepage snapshot', async () => {
      const server = app.getHttpServer();
      const visual = await request(server)
        .get(
          api +
            '/content/featured?type=heritage_story&presentation=visual_story&category=crafts',
        )
        .expect(200);
      expect(visual.body.data.items).toMatchObject([
        { slug: 'loom-visual', canonicalHref: '/visual-stories/loom-visual' },
      ]);
      const detail = await request(server)
        .get(api + '/content/loom-visual')
        .expect(200);
      expect(detail.body.data.visualStory).toMatchObject({
        version: 1,
        locationLabel: 'Hyderabad',
        sections: [
          {
            id: 'two',
            type: 'gallery',
            entries: [
              {
                id: 'image',
                image: {
                  altText: 'Workshop',
                  caption: 'Weaving',
                  credit: 'Public collection',
                },
              },
            ],
          },
          { id: 'one', type: 'text', text: 'An approved introduction' },
        ],
      });
      expect(detail.text).not.toMatch(
        /private section note|restricted\.webp|<script>/,
      );
      const { body } = await request(server)
        .get(api + '/home')
        .expect(200)
        .expect('Cache-Control', 'no-store');
      expect(body.data).toMatchObject({
        hero: {
          title: 'Loom visual',
          poster: { altText: 'Workshop' },
          video: { mimeType: 'video/mp4' },
          cta: { href: '/visual-stories/loom-visual' },
        },
        sections: [
          { key: 'editorial', current: { slug: 'loom-editorial' } },
          {
            key: 'heritageNews',
            breakingNews: expect.arrayContaining([
              expect.objectContaining({ slug: 'textile-update' }),
            ]),
            moreNews: [],
          },
          {
            key: 'topEvents',
            items: expect.arrayContaining([
              expect.objectContaining({ slug: 'weaving-workshop' }),
            ]),
          },
          { key: 'visualStories', items: [{ slug: 'loom-visual' }] },
        ],
      });
      expect(body.data.sections[2].items).toHaveLength(7);
      expect(JSON.stringify(body.data)).not.toMatch(
        /cancelled-workshop|restricted-workshop|future-workshop|draft-only/,
      );
      const db = owner.getClient();
      await db.content.update({
        where: { slug: 'loom-visual' },
        data: { status: 'unpublished' },
      });
      try {
        const withdrawn = await request(server)
          .get(api + '/home')
          .expect(200);
        expect(withdrawn.body.data).toMatchObject({
          hero: null,
          sections: expect.arrayContaining([
            { key: 'visualStories', heading: 'Visual Stories', items: [] },
          ]),
        });
        await request(server)
          .get(api + '/content/loom-visual')
          .expect(404);
      } finally {
        await db.content.update({
          where: { slug: 'loom-visual' },
          data: { status: 'published' },
        });
      }
    });

    it('enforces constraints, restricted-role reads and browser role denial', async () => {
      const db = owner.getClient();
      const event = await db.event.findUniqueOrThrow({
        where: { slug: 'weaving-workshop' },
      });
      await expect(
        db.eventSession.create({
          data: {
            eventId: event.id,
            kind: 'all_day',
            startsAt: new Date(firstSession),
            endsAt: new Date(secondSession),
            timeZone: 'Asia/Kolkata',
          },
        }),
      ).rejects.toThrow();
      await expect(
        runtime
          .getClient()
          .event.update({ where: { id: event.id }, data: { featured: false } }),
      ).rejects.toThrow();
      await expect(
        runtime
          .getClient()
          .event.findUnique({ where: { slug: 'restricted-workshop' } }),
      ).resolves.toBeNull();
      const grants = await db.$queryRaw<
        { browser: boolean; writes: boolean; read: boolean }[]
      >`
        SELECT has_table_privilege('anon','heritej.event_sessions','SELECT') AS browser,
          has_table_privilege('heritej_phase2_runtime_fixture','heritej.events','UPDATE') AS writes,
          has_table_privilege('heritej_phase2_runtime_fixture','heritej.events','SELECT') AS read
      `;
      expect(grants).toEqual([{ browser: false, writes: false, read: true }]);
    });
  });
});
