import { ApiProperty, IntersectionType } from '@nestjs/swagger';
import { IsString, Length, Matches } from 'class-validator';
import { EventAccess, EventLifecycle } from '../../generated/prisma/client.js';
import { PublicPageQuery } from '../public-content/public-content.dto.js';
import {
  DATE,
  MONTH,
  OptionalChoice,
  OptionalText,
  SLUG,
  TERM,
  ZONES,
} from '../public-content/public-query.js';
import type { PublicZone } from '../public-content/public-query.js';

export class EventMetadataQuery {
  @OptionalText(SLUG)
  state?: string;
}

// Queries with paging and bounded calendar queries share the same filter rules.
export class EventFilters extends EventMetadataQuery {
  @OptionalText(SLUG)
  category?: string;

  @OptionalText(SLUG)
  city?: string;

  @OptionalText(TERM, 2, 120, true)
  q?: string;

  @OptionalChoice(Object.values(EventAccess))
  access?: EventAccess;

  @OptionalChoice(['true', 'false'])
  featured?: 'true' | 'false';

  @OptionalChoice(ZONES)
  tz?: PublicZone;
}

export const EVENT_SORTS = [
  'schedule_asc',
  'schedule_desc',
  'recently_published',
] as const;
export const TIMEFRAMES = ['all', 'upcoming', 'past'] as const;

export class EventListQuery extends EventFilters {
  // Inherit pagination validation without giving metadata/calendar page fields.
  @OptionalChoice(Object.values(EventLifecycle))
  lifecycle?: EventLifecycle;

  @OptionalChoice(TIMEFRAMES)
  timeframe?: (typeof TIMEFRAMES)[number];

  @OptionalChoice(EVENT_SORTS)
  sort?: (typeof EVENT_SORTS)[number];

  @OptionalText(DATE, 10, 10)
  from?: string;

  @OptionalText(DATE, 10, 10)
  to?: string;
}

// Nest Swagger and the global validation pipe follow class metadata inheritance.
// The intersection preserves DTO metadata and defaults for both parts.
export class PagedEventQuery extends IntersectionType(
  EventListQuery,
  PublicPageQuery,
) {}

export class EventCalendarQuery extends EventFilters {
  @ApiProperty({ example: '2026-12' })
  @IsString()
  @Length(7, 7)
  @Matches(MONTH)
  month!: string;
}
