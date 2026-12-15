import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsString,
  Length,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ContentPresentation,
  ContentType,
} from '../../generated/prisma/client.js';
import {
  DATE,
  MONTH,
  OptionalChoice,
  OptionalText,
  SLUG,
  TERM,
  ZONES,
} from './public-query.js';
import type { PublicZone } from './public-query.js';

function decimal({ value }: { value: unknown }) {
  return typeof value === 'string' && /^[1-9]\d*$/.test(value)
    ? Number(value)
    : value;
}

export class PublicPageQuery {
  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 1000 })
  @Transform(decimal)
  @IsInt()
  @Min(1)
  @Max(1000)
  page = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 50 })
  @Transform(decimal)
  @IsInt()
  @Min(1)
  @Max(50)
  limit = 20;
}

export class ContentScopeQuery extends PublicPageQuery {
  @OptionalChoice(Object.values(ContentType))
  type?: ContentType;

  @OptionalChoice(Object.values(ContentPresentation))
  presentation?: ContentPresentation;
}

export const CONTENT_SORTS = [
  'newest',
  'oldest',
  'readtime_desc',
  'title_asc',
] as const;

export class ContentTypeQuery extends ContentScopeQuery {
  @OptionalText(SLUG)
  regionSlug?: string;

  @OptionalText(SLUG)
  topic?: string;

  @OptionalText(DATE, 10, 10)
  publishedFrom?: string;

  @OptionalText(DATE, 10, 10)
  publishedTo?: string;

  @OptionalChoice(ZONES)
  tz?: PublicZone;

  @OptionalChoice(['true', 'false'])
  includeTotal?: 'true' | 'false';

  @OptionalChoice(CONTENT_SORTS)
  sort?: (typeof CONTENT_SORTS)[number];
}

export class ContentQuery extends ContentTypeQuery {
  @OptionalText(SLUG)
  category?: string;
}

export class SearchQuery extends ContentQuery {
  @ApiProperty({ minLength: 2, maxLength: 120, example: 'stone stepwell' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(2, 120)
  @Matches(TERM)
  q!: string;
}

export class ContentArchiveQuery {
  @ApiProperty({ enum: ContentType })
  @IsEnum(ContentType)
  type!: ContentType;

  @ApiProperty({ example: '2026-12' })
  @IsString()
  @Length(7, 7)
  @Matches(MONTH)
  month!: string;

  @OptionalText(SLUG)
  category?: string;

  @OptionalChoice(Object.values(ContentPresentation))
  presentation?: ContentPresentation;

  @OptionalChoice(ZONES)
  tz?: PublicZone;
}

export class PublicSlugParams {
  @ApiProperty({ maxLength: 120, example: 'stepwell-restoration' })
  @IsString()
  @Length(1, 120)
  @Matches(SLUG)
  slug!: string;
}
