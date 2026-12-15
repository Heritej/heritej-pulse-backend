import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ENVIRONMENT } from '../../config/environment.js';
import type { Environment } from '../../config/environment.js';
import { DatabaseService } from '../../database/database.service.js';
import { Prisma } from '../../generated/prisma/client.js';
import {
  projectSummary,
  summarySelect,
} from '../public-content/public-content.projection.js';
import type { PublicMediaLocation } from '../public-content/public-content.projection.js';
import {
  publicSnapshot,
  visibility,
} from '../public-content/public-content.queries.js';
import { monthWindow, pageOf, paging } from '../public-content/public-query.js';
import {
  readEventDocument,
  readSummaryMetadata,
  withSummaryMetadata,
} from '../public-content/public-read-model.js';
import type {
  EventCalendarQuery,
  EventMetadataQuery,
  PagedEventQuery,
} from './public-events.dto.js';
import {
  eventDetailSelect,
  eventSelect,
  projectEvent,
  projectEventDetail,
  sessionSelect,
} from './public-events.projection.js';
import {
  eventListSource,
  eventSource,
  eventVisibility,
  validateEventLocation,
} from './public-events.queries.js';

type EventRef = { id: string; sessionId: string | null };
const access = [
  { value: 'free', label: 'Free' },
  { value: 'paid', label: 'Paid' },
  { value: 'unknown', label: 'Unspecified' },
];
const PREVIEWS = 8;
const FACET_LIMIT = 1000;

@Injectable()
export class PublicEventsService {
  private readonly media: PublicMediaLocation;
  private readonly usePublicProjection: boolean;

  constructor(
    private readonly database: DatabaseService,
    @Inject(ENVIRONMENT) environment: Environment,
  ) {
    this.media = {
      supabaseUrl: environment.supabaseUrl,
      bucket: environment.publicContentBucket,
    };
    this.usePublicProjection = environment.runtimeMode === 'public';
  }

  list(query: PagedEventQuery) {
    const now = new Date();
    const source = eventListSource(now, query);
    return publicSnapshot(this.database.getClient(), (db) =>
      this.readPage(db, query, source),
    );
  }

  async homeEvents(db: Prisma.TransactionClient, now: Date) {
    const query = { page: 1, limit: 7, timeframe: 'upcoming' } as const;
    const featured = { ...query, featured: 'true' } as const;
    const primary = await this.readPage(
      db,
      featured,
      eventListSource(now, featured),
    );
    if (primary.items.length === query.limit) return primary.items;
    const upcoming = await this.readPage(
      db,
      query,
      eventListSource(now, query),
    );
    const seen = new Set(primary.items.map(({ slug }) => slug));
    return [
      ...primary.items,
      ...upcoming.items.filter(({ slug }) => !seen.has(slug)),
    ].slice(0, query.limit);
  }

  private async readPage(
    db: Prisma.TransactionClient,
    query: PagedEventQuery,
    source: ReturnType<typeof eventListSource>,
  ) {
    const { skip, take } = paging(query);
    const refs = await db.$queryRaw<EventRef[]>`
      WITH eligible AS (${source.eligible})
      SELECT e.id,slot.id AS "sessionId" FROM eligible e ${source.slot}
      ORDER BY ${source.order} LIMIT ${take} OFFSET ${skip}
    `;
    const project = await this.projectRefs(db, refs);
    return pageOf(refs.map(project), query);
  }

  private async projectRefs(db: Prisma.TransactionClient, refs: EventRef[]) {
    const ids = [...new Set(refs.map(({ id }) => id))];
    const sessionIds = [
      ...new Set(
        refs.flatMap(({ sessionId }) => (sessionId ? [sessionId] : [])),
      ),
    ];
    const events = ids.length
      ? await db.event.findMany({
          where: { id: { in: ids } },
          select: { ...eventSelect, id: true },
        })
      : [];
    const sessions = sessionIds.length
      ? await db.eventSession.findMany({
          where: { id: { in: sessionIds } },
          select: { ...sessionSelect, id: true },
        })
      : [];
    const byId = new Map(events.map((event) => [event.id, event]));
    const bySession = new Map(sessions.map((session) => [session.id, session]));
    return ({ id, sessionId }: EventRef) => {
      const event = byId.get(id);
      if (!event) throw new Error('Public event vanished within a snapshot');
      return projectEvent(
        event,
        this.media,
        sessionId ? bySession.get(sessionId) : undefined,
      );
    };
  }

  detail(slug: string) {
    const now = new Date();
    return publicSnapshot(this.database.getClient(), async (db) => {
      const selected = await db.event.findFirst({
        where: { ...eventVisibility(now), slug },
        select: {
          ...eventDetailSelect,
          publicDetails: !this.usePublicProjection,
        },
      });
      if (!selected) throw new NotFoundException();
      const row = await readEventDocument(
        db,
        selected,
        this.usePublicProjection,
      );
      const related = await db.contentEventLink.findMany({
        where: { eventId: row.id, content: visibility(now) },
        take: 4,
        orderBy: [{ position: 'asc' }, { contentId: 'asc' }],
        select: {
          content: {
            select: {
              ...summarySelect,
              publicMetadata: !this.usePublicProjection,
            },
          },
        },
      });
      const metadata = await readSummaryMetadata(
        db,
        related.map(({ content }) => content),
        this.usePublicProjection,
      );
      return {
        ...projectEventDetail(row, this.media, now),
        relatedContent: related.map(({ content }) =>
          projectSummary(withSummaryMetadata(content, metadata), this.media),
        ),
      };
    });
  }

  metadata(query: EventMetadataQuery) {
    const now = new Date();
    const visible = eventVisibility(now);
    return publicSnapshot(this.database.getClient(), async (db) => {
      const categories = await db.contentCategory.findMany({
        where: { isActive: true, events: { some: visible } },
        select: { slug: true, name: true },
        orderBy: [{ displayOrder: 'asc' }, { slug: 'asc' }],
        take: FACET_LIMIT,
      });
      const states = await db.$queryRaw<{ slug: string; name: string }[]>`
          SELECT e.state_slug AS slug,min(e.state_name) AS name ${eventSource(now, {})}
          AND e.state_slug IS NOT NULL GROUP BY e.state_slug ORDER BY name,slug LIMIT ${FACET_LIMIT}
        `;
      const cities = await db.$queryRaw<
        { slug: string; name: string; stateSlug: string }[]
      >`
          SELECT e.city_slug AS slug,min(e.city_name) AS name,e.state_slug AS "stateSlug"
          ${eventSource(now, { state: query.state })}
          AND e.city_slug IS NOT NULL GROUP BY e.city_slug,e.state_slug
          ORDER BY name,slug,"stateSlug" LIMIT ${FACET_LIMIT}
        `;
      return { categories, states, cities, access };
    });
  }

  calendar(query: EventCalendarQuery) {
    validateEventLocation(query);
    const { month, timeZone, days, from, to } = monthWindow(
      query.month,
      query.tz,
    );
    const now = new Date();
    return publicSnapshot(this.database.getClient(), async (db) => {
      const matches = await db.$queryRaw<
        (EventRef & { date: string; count: number; eventCount: number })[]
      >`
        WITH eligible AS (
          SELECT e.id ${eventSource(now, query)} AND e.lifecycle = 'confirmed'
        ), month_sessions AS MATERIALIZED (
          SELECT s.id,s.event_id,s.starts_at,s.ends_at
          FROM heritej.event_sessions s JOIN eligible e ON e.id = s.event_id
          WHERE s.starts_at < ${to} AND
            (s.ends_at > ${from} OR (s.ends_at IS NULL AND s.starts_at >= ${from}))
        ), day_bounds AS (
          SELECT local_day AS date,
            local_day::date::timestamp AT TIME ZONE ${timeZone} AS lo,
            (local_day::date + 1)::timestamp AT TIME ZONE ${timeZone} AS hi
          FROM unnest(ARRAY[${Prisma.join(days)}]::text[]) AS local_day
        ), hits AS (
          SELECT DISTINCT ON (d.date,s.event_id) d.date,s.event_id AS id,s.id AS "sessionId",s.starts_at
          FROM day_bounds d
          JOIN month_sessions s ON s.starts_at < d.hi
            AND (s.ends_at > d.lo OR (s.ends_at IS NULL AND s.starts_at >= d.lo))
          ORDER BY d.date,s.event_id,s.starts_at,s.id
        ), ranked AS (
          SELECT *,count(*) OVER (PARTITION BY date)::int AS count,
            row_number() OVER (PARTITION BY date ORDER BY starts_at,id) AS rank
          FROM hits
        )
        SELECT date,id,"sessionId",count,(SELECT count(DISTINCT id)::int FROM hits) AS "eventCount"
        FROM ranked WHERE rank <= ${PREVIEWS} ORDER BY date,rank
      `;
      const project = await this.projectRefs(db, matches);
      const groups = new Map<
        string,
        {
          date: string;
          count: number;
          items: ReturnType<typeof projectEvent>[];
          hasMore: boolean;
        }
      >();
      for (const match of matches) {
        const group = groups.get(match.date) ?? {
          date: match.date,
          count: match.count,
          items: [],
          hasMore: match.count > PREVIEWS,
        };
        group.items.push(project(match));
        groups.set(match.date, group);
      }
      return {
        month,
        timeZone,
        dayBuckets: [...groups.values()],
        eventCount: matches[0]?.eventCount ?? 0,
      };
    });
  }
}
