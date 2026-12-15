import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ENVIRONMENT } from '../../config/environment.js';
import type { Environment } from '../../config/environment.js';
import { DatabaseService } from '../../database/database.service.js';
import { Prisma } from '../../generated/prisma/client.js';
import type {
  ContentArchiveQuery,
  ContentQuery,
  ContentScopeQuery,
  ContentTypeQuery,
  SearchQuery,
} from './public-content.dto.js';
import {
  detailSelect,
  projectDetail,
  projectSummary,
  summarySelect,
  publicVideo,
} from './public-content.projection.js';
import type { PublicMediaLocation } from './public-content.projection.js';
import {
  contentListFilter,
  newest,
  publicSnapshot,
  sqlPublicContent,
  sqlScope,
  visibility,
  searchSource,
} from './public-content.queries.js';
import { dateWindow, monthWindow, pageOf, paging } from './public-query.js';
import {
  readContentDocument,
  readSummaryMetadata,
  withSummaryMetadata,
} from './public-read-model.js';
import { record } from './public-sections.js';
import {
  eventSelect,
  projectEvent,
  sessionSelect,
} from '../public-events/public-events.projection.js';
import { eventVisibility } from '../public-events/public-events.queries.js';

@Injectable()
export class PublicContentService {
  private readonly media: PublicMediaLocation;
  private readonly usePublicProjection: boolean;
  private readonly summarySelection: Omit<
    typeof summarySelect,
    'publicMetadata'
  > & {
    publicMetadata: boolean;
  };
  private readonly detailSelection: Omit<
    typeof detailSelect,
    'body' | 'publicMetadata' | 'visualSections'
  > & {
    body: boolean;
    publicMetadata: boolean;
    visualSections: boolean;
  };

  constructor(
    private readonly database: DatabaseService,
    @Inject(ENVIRONMENT) environment: Environment,
  ) {
    this.media = {
      supabaseUrl: environment.supabaseUrl,
      bucket: environment.publicContentBucket,
    };
    this.usePublicProjection = environment.runtimeMode === 'public';
    const selectRaw = !this.usePublicProjection;
    this.summarySelection = { ...summarySelect, publicMetadata: selectRaw };
    this.detailSelection = {
      ...detailSelect,
      body: selectRaw,
      publicMetadata: selectRaw,
      visualSections: selectRaw,
    };
  }

  latest(query: ContentQuery) {
    if (query.sort && query.sort !== 'newest') throw new BadRequestException();
    return this.list(query);
  }

  list(query: ContentQuery, featured = false) {
    dateWindow(query.publishedFrom, query.publishedTo, query.tz, 366);
    const db = this.database.getClient();
    const now = new Date();
    return publicSnapshot(db, (tx) => this.readList(tx, query, now, featured));
  }

  async readList(
    db: Prisma.TransactionClient,
    query: ContentQuery,
    now: Date,
    featured = false,
  ) {
    const { where, orderBy } = contentListFilter(now, query, featured);
    const rows = await db.content.findMany({
      where,
      orderBy,
      ...paging(query),
      select: this.summarySelection,
    });
    const count =
      query.includeTotal === 'true'
        ? await db.content.count({ where })
        : undefined;
    const metadata = await readSummaryMetadata(
      db,
      rows,
      this.usePublicProjection,
    );
    return pageOf(
      rows.map((row) =>
        projectSummary(withSummaryMetadata(row, metadata), this.media),
      ),
      query,
      count,
    );
  }

  detail(slug: string) {
    const now = new Date();
    return publicSnapshot(this.database.getClient(), async (db) => {
      const visible = visibility(now);
      const selected = await db.content.findFirst({
        where: { ...visible, slug },
        select: this.detailSelection,
      });
      const publishedAt = selected?.publishedAt;
      if (!selected || !publishedAt) throw new NotFoundException();
      const row = await readContentDocument(
        db,
        selected,
        this.usePublicProjection,
      );
      const group = {
        ...visible,
        type: row.type,
        presentation: row.presentation,
      };
      const sameTopic = {
        ...visible,
        category: { isActive: true, slug: row.category.slug },
        id: { not: row.id },
      };
      const typedRelated =
        row.type === 'news' ||
        row.type === 'editorial' ||
        row.presentation === 'visual_story';
      const related = await db.content.findMany({
        where: {
          ...sameTopic,
          ...(typedRelated
            ? { type: row.type, presentation: row.presentation }
            : {}),
        },
        orderBy: newest,
        take: 4,
        select: this.summarySelection,
      });
      const previous = await db.content.findFirst({
        where: {
          ...group,
          OR: [
            { publishedAt: { gt: publishedAt, lte: now } },
            { publishedAt, id: { gt: row.id } },
          ],
        },
        orderBy: [{ publishedAt: 'asc' }, { id: 'asc' }],
        select: this.summarySelection,
      });
      const next = await db.content.findFirst({
        where: {
          ...group,
          OR: [
            { publishedAt: { lt: publishedAt } },
            { publishedAt, id: { lt: row.id } },
          ],
        },
        orderBy: newest,
        select: this.summarySelection,
      });
      const relatedEvents = await db.contentEventLink.findMany({
        where: { contentId: row.id, event: eventVisibility(now) },
        orderBy: [{ position: 'asc' }, { eventId: 'asc' }],
        take: 4,
        select: {
          event: {
            select: {
              ...eventSelect,
              sessions: {
                orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
                take: 1,
                select: sessionSelect,
              },
            },
          },
        },
      });
      const visualStories =
        row.type === 'news'
          ? await db.content.findMany({
              where: {
                ...sameTopic,
                type: 'heritage_story',
                presentation: 'visual_story',
              },
              orderBy: newest,
              take: 4,
              select: this.summarySelection,
            })
          : [];
      const metadata = await readSummaryMetadata(
        db,
        [
          ...related,
          ...visualStories,
          ...(previous ? [previous] : []),
          ...(next ? [next] : []),
        ],
        this.usePublicProjection,
      );
      const project = (item: (typeof related)[number]) =>
        projectSummary(withSummaryMetadata(item, metadata), this.media);
      return {
        ...projectDetail(
          row,
          related.map((item) => withSummaryMetadata(item, metadata)),
          this.media,
        ),
        adjacent: {
          previous: previous ? project(previous) : null,
          next: next ? project(next) : null,
        },
        relatedEvents: relatedEvents.map(({ event }) =>
          projectEvent(event, this.media, event.sessions[0]),
        ),
        relatedVisualStories: visualStories.map(project),
      };
    });
  }

  async categories(query: ContentScopeQuery) {
    const { skip, take } = paging(query);
    const scoped = query.type !== undefined || query.presentation !== undefined;
    const rows = await publicSnapshot(
      this.database.getClient(),
      (db) => db.$queryRaw<
        {
          slug: string;
          name: string;
          description: string | null;
          displayOrder: number;
          publishedCount: number;
        }[]
      >`
      WITH visible AS (
        SELECT c.id, c.category_id
        FROM heritej.content c
        JOIN heritej.content_categories primary_category ON primary_category.id = c.category_id AND primary_category.is_active
        WHERE c.status = 'published' AND c.published_at <= ${new Date()} ${sqlScope(query)}
      ), counts AS (
        SELECT category_id,count(*)::int AS "publishedCount" FROM (
          SELECT id, category_id FROM visible
          UNION
          SELECT visible.id, topic.category_id FROM visible
          JOIN heritej.content_category_links topic ON topic.content_id = visible.id
        ) membership GROUP BY category_id
      )
      SELECT category.slug, category.name, category.description, category.display_order AS "displayOrder",
        coalesce(counts."publishedCount", 0) AS "publishedCount"
      FROM heritej.content_categories category LEFT JOIN counts ON counts.category_id = category.id
      WHERE category.is_active ${scoped ? Prisma.sql`AND counts."publishedCount" > 0` : Prisma.empty}
      ORDER BY category.display_order, category.slug
      LIMIT ${take} OFFSET ${skip}
    `,
    );
    return pageOf(rows, query);
  }

  listByCategory(slug: string, query: ContentTypeQuery) {
    dateWindow(query.publishedFrom, query.publishedTo, query.tz, 366);
    const now = new Date();
    return publicSnapshot(this.database.getClient(), async (db) => {
      if (
        !(await db.contentCategory.findFirst({
          where: { slug, isActive: true },
          select: { id: true },
        }))
      )
        throw new NotFoundException();
      return this.readList(db, { ...query, category: slug }, now);
    });
  }

  search(query: SearchQuery) {
    const now = new Date();
    const { source, order } = searchSource(
      now,
      query,
      this.usePublicProjection,
    );
    const { skip, take } = paging(query);
    return publicSnapshot(this.database.getClient(), async (db) => {
      const ids = await db.$queryRaw<
        { id: string }[]
      >`SELECT c.id ${source} ORDER BY ${order} LIMIT ${take} OFFSET ${skip}`;
      const count =
        query.includeTotal === 'true'
          ? await db.$queryRaw<
              { total: number }[]
            >`SELECT count(*)::int AS total ${source}`
          : undefined;
      const rows = ids.length
        ? await db.content.findMany({
            where: { ...visibility(now), id: { in: ids.map(({ id }) => id) } },
            select: this.summarySelection,
          })
        : [];
      const byId = new Map(rows.map((row) => [row.id, row]));
      const metadata = await readSummaryMetadata(
        db,
        rows,
        this.usePublicProjection,
      );
      return pageOf(
        ids.flatMap(({ id }) => {
          const row = byId.get(id);
          return row
            ? [projectSummary(withSummaryMetadata(row, metadata), this.media)]
            : [];
        }),
        query,
        count?.[0]?.total,
      );
    });
  }

  async archive(query: ContentArchiveQuery) {
    const { days, month, timeZone, from, to } = monthWindow(
      query.month,
      query.tz,
    );
    const source = sqlPublicContent(
      new Date(),
      {
        type: query.type,
        category: query.category,
        presentation: query.presentation,
      },
      { from, to },
    );
    const rows = await publicSnapshot(
      this.database.getClient(),
      (db) => db.$queryRaw<{ date: string; count: number }[]>`
      SELECT ((c.published_at AT TIME ZONE ${timeZone})::date)::text AS date,count(*)::int AS count ${source}
      GROUP BY 1
    `,
    );
    const counts = new Map(rows.map(({ date, count }) => [date, count]));
    return {
      type: query.type,
      month,
      timeZone,
      days: days.map((date) => ({ date, count: counts.get(date) ?? 0 })),
      monthCount: rows.reduce((total, row) => total + row.count, 0),
    };
  }

  async homeHero(
    db: Prisma.TransactionClient,
    now: Date,
    slug: string | undefined,
  ) {
    if (!slug) return null;
    const selected = await db.content.findFirst({
      where: { ...visibility(now), slug },
      select: this.detailSelection,
    });
    if (!selected) return null;
    const story = await readContentDocument(
      db,
      selected,
      this.usePublicProjection,
    );
    const summary = projectSummary(story, this.media);
    const videoId = record(story.publicMetadata).homeHeroVideoMediaId;
    const asset =
      typeof videoId === 'string'
        ? story.media.find(
            ({ mediaId, role }) => role === 'inline' && mediaId === videoId,
          )?.asset
        : undefined;
    const video = publicVideo(asset ?? null, this.media);
    return summary.coverImage || video
      ? {
          title: summary.title,
          poster: summary.coverImage,
          video,
          cta: { label: 'Explore the story', href: summary.canonicalHref },
        }
      : null;
  }
}
