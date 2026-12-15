import { BadRequestException } from '@nestjs/common';
import { applyDecorators } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsString, Length, Matches, ValidateIf } from 'class-validator';

export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const MONTH = /^\d{4}-\d{2}$/;
export const TERM = /^[^\p{Cc}]*[\p{L}\p{N}][^\p{Cc}]*$/u;
export const ZONES = ['Asia/Kolkata', 'UTC'] as const;
export type PublicZone = (typeof ZONES)[number];
export const DEFAULT_ZONE = 'Asia/Kolkata';
const DAY = 86_400_000;

export function OptionalChoice(values: readonly string[]) {
  return applyDecorators(
    ApiPropertyOptional({ enum: [...values] }),
    ValidateIf((_object, value: unknown) => value !== undefined),
    IsIn(values),
  );
}

export function OptionalText(
  pattern: RegExp,
  min = 1,
  max = 120,
  trim = false,
) {
  return applyDecorators(
    ApiPropertyOptional({ minLength: min, maxLength: max }),
    ValidateIf((_object, value: unknown) => value !== undefined),
    Transform(({ value }: { value: unknown }) =>
      trim && typeof value === 'string' ? value.trim() : value,
    ),
    IsString(),
    Length(min, max),
    Matches(pattern),
  );
}

export function dateAt(value: string, zone: PublicZone) {
  return new Date(
    value + (zone === 'UTC' ? 'T00:00:00.000Z' : 'T00:00:00.000+05:30'),
  );
}

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function dateValue(value: string) {
  const year = Number(value.slice(0, 4));
  const date = dateAt(value, 'UTC');
  if (
    year < 1970 ||
    year > 2199 ||
    !Number.isFinite(date.getTime()) ||
    isoDate(date) !== value
  )
    throw new BadRequestException();
  return date;
}

export function dateWindow(
  from: string | undefined,
  to: string | undefined,
  tz: PublicZone | undefined,
  maxDays: number,
) {
  if (from === undefined && to === undefined && tz === undefined)
    return undefined;
  if (!from || !to) throw new BadRequestException();
  const days = (dateValue(to).getTime() - dateValue(from).getTime()) / DAY + 1;
  if (days < 1 || days > maxDays) throw new BadRequestException();
  const zone = tz ?? DEFAULT_ZONE;
  return {
    from: dateAt(from, zone),
    to: new Date(dateAt(to, zone).getTime() + DAY),
  };
}

export function monthWindow(
  month: string,
  timeZone: PublicZone = DEFAULT_ZONE,
) {
  const start = dateValue(month + '-01');
  const next = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1),
  );
  const days = Array.from(
    { length: (next.getTime() - start.getTime()) / DAY },
    (_, i) => isoDate(new Date(start.getTime() + i * DAY)),
  );
  return {
    month,
    timeZone,
    days,
    from: dateAt(days[0], timeZone),
    to: dateAt(isoDate(next), timeZone),
  };
}

export function paging(query: { page: number; limit: number }) {
  return { skip: (query.page - 1) * query.limit, take: query.limit + 1 };
}

export function pageOf<T>(
  rows: T[],
  query: { page: number; limit: number },
  totalCount?: number,
) {
  return {
    items: rows.slice(0, query.limit),
    page: query.page,
    limit: query.limit,
    hasMore: rows.length > query.limit,
    ...(totalCount === undefined ? {} : { totalCount }),
  };
}

export function rejectQuery(query: Record<string, unknown>) {
  if (Object.keys(query).length) throw new BadRequestException();
}

export function plainText(value: unknown, maxLength: number) {
  return typeof value === 'string' &&
    value.trim() &&
    !/\p{Cc}/u.test(value.replace(/[\r\n\t]/g, ''))
    ? value.trim().slice(0, maxLength)
    : null;
}

export function httpsUrl(value: unknown) {
  if (
    typeof value !== 'string' ||
    value.length > 1024 ||
    /[\p{Cc}\\]/u.test(value)
  )
    return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}
