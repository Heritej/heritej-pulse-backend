import type {
  EventSessionKind,
  Prisma,
} from '../../generated/prisma/client.js';
import {
  categorySelect,
  mediaSelect,
  publicImage,
  publicVideo,
} from '../public-content/public-content.projection.js';
import type { PublicMediaLocation } from '../public-content/public-content.projection.js';
import { httpsUrl, plainText } from '../public-content/public-query.js';
import { records } from '../public-content/public-sections.js';

export const sessionSelect = {
  kind: true,
  title: true,
  startsAt: true,
  endsAt: true,
  timeZone: true,
} satisfies Prisma.EventSessionSelect;

export const eventSelect = {
  slug: true,
  title: true,
  summary: true,
  category: { select: categorySelect },
  featured: true,
  publishedAt: true,
  lifecycle: true,
  mode: true,
  venueName: true,
  stateSlug: true,
  stateName: true,
  citySlug: true,
  cityName: true,
  publicAddress: true,
  mapUrl: true,
  access: true,
  cover: { select: mediaSelect },
} satisfies Prisma.EventSelect;

export const eventDetailSelect = {
  ...eventSelect,
  id: true,
  organizerName: true,
  organizerWebsite: true,
  publicDetails: true,
  media: {
    where: { asset: { isPublic: true } },
    orderBy: { position: 'asc' },
    select: { asset: { select: mediaSelect } },
  },
  sessions: {
    orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    select: sessionSelect,
  },
} satisfies Prisma.EventSelect;

type EventRow = Prisma.EventGetPayload<{ select: typeof eventSelect }>;
type EventDetailRow = Prisma.EventGetPayload<{
  select: typeof eventDetailSelect;
}>;
export type SessionRow = {
  kind: EventSessionKind;
  title: string | null;
  startsAt: Date;
  endsAt: Date | null;
  timeZone: string;
};

function localDate(time: Date, timeZone: string) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(time);
}

export function projectSchedule(session?: SessionRow) {
  if (!session) return { kind: 'tbd' } as const;
  const { kind, startsAt, endsAt, timeZone } = session;
  if (kind === 'all_day' && endsAt)
    return {
      kind,
      startDate: localDate(startsAt, timeZone),
      endDateExclusive: localDate(endsAt, timeZone),
      timeZone,
    };
  return {
    kind: 'timed' as const,
    startsAt: startsAt.toISOString(),
    endsAt: endsAt?.toISOString() ?? null,
    timeZone,
  };
}

export function projectEvent(
  row: EventRow,
  location: PublicMediaLocation,
  session?: SessionRow,
) {
  if (!row.publishedAt)
    throw new Error('Public event is missing its publication timestamp');
  return {
    slug: row.slug,
    canonicalHref: '/event/' + row.slug,
    title: row.title,
    summary: row.summary,
    category: row.category,
    featured: row.featured,
    publishedAt: row.publishedAt.toISOString(),
    lifecycle: row.lifecycle,
    access: row.access,
    schedule: projectSchedule(session),
    location: {
      mode: row.mode,
      venueName: row.venueName,
      state:
        row.stateSlug && row.stateName
          ? { slug: row.stateSlug, name: row.stateName }
          : null,
      city:
        row.citySlug && row.cityName
          ? { slug: row.citySlug, name: row.cityName }
          : null,
      publicAddress: row.publicAddress,
      mapUrl: httpsUrl(row.mapUrl),
    },
    coverImage: publicImage(row.cover, location),
  };
}

type EventBlock =
  | { type: 'heading' | 'paragraph'; text: string }
  | { type: 'faq'; question: string; answer: string }
  | { type: 'schedule_note'; title: string; text: string };

function publicDetails(value: Prisma.JsonValue): EventBlock[] {
  const result: EventBlock[] = [];
  for (const block of records(value, 80)) {
    const text = plainText(block.text, 4000);
    if ((block.type === 'heading' || block.type === 'paragraph') && text)
      result.push({ type: block.type, text });
    if (block.type === 'faq') {
      const question = plainText(block.question, 240);
      const answer = plainText(block.answer, 4000);
      if (question && answer)
        result.push({ type: block.type, question, answer });
    }
    if (block.type === 'schedule_note') {
      const title = plainText(block.title, 160);
      if (title && text) result.push({ type: block.type, title, text });
    }
  }
  return result;
}

export function projectEventDetail(
  row: EventDetailRow,
  location: PublicMediaLocation,
  now: Date,
) {
  const next = row.sessions.find((session) =>
    session.endsAt ? session.endsAt > now : session.startsAt >= now,
  );
  return {
    ...projectEvent(row, location, next ?? row.sessions.at(-1)),
    organizer: row.organizerName
      ? {
          displayName: row.organizerName,
          websiteUrl: httpsUrl(row.organizerWebsite),
        }
      : null,
    sessions: row.sessions.map((session) => ({
      title: session.title,
      schedule: projectSchedule(session),
    })),
    publicDetails: publicDetails(row.publicDetails),
    videos: row.media.flatMap(({ asset }) => {
      const video = publicVideo(asset, location);
      return video ? [video] : [];
    }),
    gallery: row.media.flatMap(({ asset }) => {
      const image = publicImage(asset, location);
      return image ? [image] : [];
    }),
  };
}
