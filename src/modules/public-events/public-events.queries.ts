import { BadRequestException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { dateWindow } from '../public-content/public-query.js';
import type { EventFilters, PagedEventQuery } from './public-events.dto.js';

export function eventVisibility(now: Date): Prisma.EventWhereInput {
  return {
    status: 'published',
    publishedAt: { not: null, lte: now },
    restricted: false,
    category: { isActive: true },
  };
}

export function validateEventLocation(query: EventFilters) {
  if (query.city && !query.state) throw new BadRequestException();
}

export function eventSource(now: Date, query: EventFilters) {
  return Prisma.sql`
    FROM heritej.events e JOIN heritej.content_categories category ON category.id = e.category_id
    WHERE e.status = 'published' AND e.published_at <= ${now} AND NOT e.restricted AND category.is_active
    ${query.category ? Prisma.sql`AND category.slug = ${query.category}` : Prisma.empty}
    ${query.state ? Prisma.sql`AND e.state_slug = ${query.state}` : Prisma.empty}
    ${query.city ? Prisma.sql`AND e.city_slug = ${query.city}` : Prisma.empty}
    ${query.access ? Prisma.sql`AND e.access = ${query.access}::heritej.event_access` : Prisma.empty}
    ${query.featured ? Prisma.sql`AND e.featured = ${query.featured === 'true'}` : Prisma.empty}
    ${query.q ? Prisma.sql`AND strpos(lower(concat_ws(' ',e.title,e.venue_name,e.city_name,category.name)),lower(${query.q})) > 0` : Prisma.empty}
  `;
}

function overlap(from: Date, to: Date) {
  return Prisma.sql`
    AND s.starts_at < ${to} AND
      (s.ends_at > ${from} OR (s.ends_at IS NULL AND s.starts_at >= ${from}))
  `;
}

export function eventListSource(now: Date, query: PagedEventQuery) {
  validateEventLocation(query);
  const range = dateWindow(query.from, query.to, query.tz, 93);
  const sort =
    query.sort ??
    (query.timeframe === 'past' ? 'schedule_desc' : 'schedule_asc');
  const direction =
    sort === 'schedule_desc' ? Prisma.sql`DESC` : Prisma.sql`ASC`;
  const startsLater = Prisma.sql`(s.ends_at > ${now} OR (s.ends_at IS NULL AND s.starts_at >= ${now}))`;
  const later =
    query.timeframe === 'upcoming'
      ? Prisma.sql`AND ${startsLater}`
      : Prisma.empty;
  const needsConfirmed =
    query.timeframe === 'upcoming' || query.featured === 'true';
  const requested = query.lifecycle
    ? Prisma.sql`AND e.lifecycle = ${query.lifecycle}::heritej.event_lifecycle`
    : Prisma.empty;
  const confirmed = needsConfirmed
    ? Prisma.sql`AND e.lifecycle = 'confirmed'`
    : Prisma.empty;
  const hasMatchingSession =
    range || query.timeframe === 'upcoming' || query.timeframe === 'past'
      ? Prisma.sql`AND slot.id IS NOT NULL`
      : Prisma.empty;
  const past =
    query.timeframe === 'past'
      ? Prisma.sql`AND NOT EXISTS (
    SELECT FROM heritej.event_sessions s WHERE s.event_id = e.id AND ${startsLater}
  )`
      : Prisma.empty;

  return {
    eligible: Prisma.sql`SELECT e.id,e.published_at ${eventSource(now, query)} ${requested} ${confirmed}`,
    slot: Prisma.sql`
      LEFT JOIN LATERAL (
        SELECT s.id,s.starts_at FROM heritej.event_sessions s
        WHERE s.event_id = e.id ${range ? overlap(range.from, range.to) : Prisma.empty} ${later}
        ORDER BY s.starts_at ${direction}, s.id ${direction} LIMIT 1
      ) slot ON true
      WHERE true ${hasMatchingSession} ${past}
    `,
    order:
      sort === 'recently_published'
        ? Prisma.sql`e.published_at DESC,e.id DESC`
        : Prisma.sql`slot.starts_at ${direction} NULLS LAST,e.id ${direction}`,
  };
}
