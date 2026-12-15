import { withStatementDeadline } from '../../database/database.service.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaClient } from '../../generated/prisma/client.js';
import type { ContentQuery, ContentScopeQuery } from './public-content.dto.js';
import { dateWindow } from './public-query.js';

export const newest = [
  { publishedAt: 'desc' },
  { id: 'desc' },
] satisfies Prisma.ContentOrderByWithRelationInput[];

const orders = {
  newest,
  oldest: [{ publishedAt: 'asc' }, { id: 'asc' }],
  readtime_desc: [
    { readTimeMinutes: { sort: 'desc', nulls: 'last' } },
    ...newest,
  ],
  title_asc: [{ title: 'asc' }, { id: 'asc' }],
} satisfies Record<
  NonNullable<ContentQuery['sort']>,
  Prisma.ContentOrderByWithRelationInput[]
>;

const sqlOrders = {
  newest: Prisma.sql`c.published_at DESC, c.id DESC`,
  oldest: Prisma.sql`c.published_at ASC, c.id ASC`,
  readtime_desc: Prisma.sql`c.read_time_minutes DESC NULLS LAST, c.published_at DESC, c.id DESC`,
  title_asc: Prisma.sql`c.title ASC, c.id ASC`,
};

export function visibility(now: Date): Prisma.ContentWhereInput {
  return {
    status: 'published',
    publishedAt: { not: null, lte: now },
    category: { isActive: true },
  };
}

function taxonomy(slug: string): Prisma.ContentWhereInput {
  return {
    OR: [
      { category: { slug, isActive: true } },
      { topics: { some: { category: { slug, isActive: true } } } },
    ],
  };
}

export function contentListFilter(
  now: Date,
  query: ContentQuery,
  featured: boolean,
) {
  const range = dateWindow(
    query.publishedFrom,
    query.publishedTo,
    query.tz,
    366,
  );
  const where: Prisma.ContentWhereInput = {
    ...visibility(now),
    ...(range
      ? { publishedAt: { gte: range.from, lt: range.to, lte: now } }
      : {}),
    type: query.type,
    presentation: query.presentation,
    regionSlug: query.regionSlug,
    featured: featured ? true : undefined,
    AND: [query.category, query.topic].flatMap((slug) =>
      slug ? [taxonomy(slug)] : [],
    ),
  };
  return { where, orderBy: orders[query.sort ?? 'newest'] };
}

export function sqlScope(
  query: Pick<ContentScopeQuery, 'type' | 'presentation'>,
) {
  return Prisma.sql`
    ${query.type ? Prisma.sql`AND c.type = ${query.type}::heritej.content_type` : Prisma.empty}
    ${query.presentation ? Prisma.sql`AND c.presentation = ${query.presentation}::heritej.content_presentation` : Prisma.empty}
  `;
}

// The active primary category is always required, even when a topic is matched.
export function sqlPublicContent(
  now: Date,
  query: Omit<ContentQuery, 'page' | 'limit'>,
  range = dateWindow(query.publishedFrom, query.publishedTo, query.tz, 366),
) {
  const terms = [query.category, query.topic].flatMap((slug) =>
    slug
      ? [
          Prisma.sql`
    AND (category.slug = ${slug} OR EXISTS (
      SELECT FROM heritej.content_category_links link
      JOIN heritej.content_categories term ON term.id = link.category_id AND term.is_active
      WHERE link.content_id = c.id AND term.slug = ${slug}
    ))`,
        ]
      : [],
  );
  return Prisma.sql`
    FROM heritej.content c
    JOIN heritej.content_categories category ON category.id = c.category_id AND category.is_active
    WHERE c.status = 'published' AND c.published_at <= ${now}
    ${sqlScope(query)} ${Prisma.join(terms.length ? terms : [Prisma.empty], ' ')}
    ${query.regionSlug ? Prisma.sql`AND c.region_slug = ${query.regionSlug}` : Prisma.empty}
    ${range ? Prisma.sql`AND c.published_at >= ${range.from} AND c.published_at < ${range.to}` : Prisma.empty}
  `;
}

export function searchSource(
  now: Date,
  query: ContentQuery & { q: string },
  usePublicProjection: boolean,
) {
  const vector = usePublicProjection
    ? Prisma.sql`c.public_search_vector_v1`
    : Prisma.sql`c.search_vector`;
  return {
    source: Prisma.sql`${sqlPublicContent(now, query)}
      AND ${vector}
      @@ plainto_tsquery('pg_catalog.simple'::regconfig, ${query.q})`,
    order: sqlOrders[query.sort ?? 'newest'],
  };
}

export function publicSnapshot<T>(
  database: PrismaClient,
  read: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  return withStatementDeadline(
    database,
    async (tx) => {
      // Prisma can bind Date as a timestamp without offset. Set the transaction zone
      // explicitly so PostgreSQL interprets UTC inputs consistently through the pooler.
      await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
      return read(tx);
    },
    Prisma.TransactionIsolationLevel.RepeatableRead,
  );
}
