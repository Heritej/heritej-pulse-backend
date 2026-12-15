import { Prisma } from '../../generated/prisma/client.js';
import type {
  ContentPresentation,
  ContentType,
} from '../../generated/prisma/client.js';

import { httpsUrl, plainText, SLUG } from './public-query.js';
import { projectSections, record } from './public-sections.js';
export const categorySelect = {
  name: true,
  slug: true,
} satisfies Prisma.ContentCategorySelect;

export const mediaSelect = {
  bucket: true,
  objectPath: true,
  mimeType: true,
  altText: true,
  caption: true,
  credit: true,
  width: true,
  height: true,
  isPublic: true,
} satisfies Prisma.ContentMediaAssetSelect;

export const cardSelect = {
  where: { role: 'card', asset: { isPublic: true } },
  orderBy: { position: 'asc' },
  take: 1,
  select: { asset: { select: mediaSelect } },
} satisfies Prisma.ContentMediaFindManyArgs;

export const summarySelect = {
  id: true,
  type: true,
  presentation: true,
  subtitle: true,
  readTimeMinutes: true,
  regionSlug: true,
  publicMetadata: true,
  title: true,
  slug: true,
  summary: true,
  authorName: true,
  publishedAt: true,
  featured: true,
  category: { select: categorySelect },
  cover: { select: mediaSelect },
  media: cardSelect,
} satisfies Prisma.ContentSelect;

export const detailSelect = {
  ...summarySelect,
  body: true,
  visualSections: true,
  seoTitle: true,
  seoDescription: true,
  media: {
    orderBy: [{ role: 'asc' }, { position: 'asc' }],
    where: { asset: { isPublic: true } },
    select: { role: true, mediaId: true, asset: { select: mediaSelect } },
  },
} satisfies Prisma.ContentSelect;

export interface PublicImageDto {
  url: string;
  altText: string | null;
  caption: string | null;
  credit: string | null;
  width: number | null;
  height: number | null;
}

export interface PublicContentSummaryDto {
  type: ContentType;
  presentation: ContentPresentation;
  subtitle: string | null;
  readTimeMinutes: number | null;
  regionSlug: string | null;
  locationLabel: string | null;
  issue: { label: string; month: string | null } | null;
  title: string;
  slug: string;
  canonicalHref: string;
  summary: string;
  authorName: string | null;
  publishedAt: string;
  featured: boolean;
  category: { name: string; slug: string };
  coverImage: PublicImageDto | null;
  cardImage: PublicImageDto | null;
}

type PublicBlock =
  | { type: 'paragraph' | 'quote'; text: string }
  | { type: 'heading'; level: 2 | 3 | 4; text: string; id?: string }
  | { type: 'image' | 'figure'; image: PublicImageDto };

export interface PublicContentDetailDto extends PublicContentSummaryDto {
  seoTitle: string | null;
  seoDescription: string | null;
  body: PublicBlock[];
  gallery: PublicImageDto[];
  related: PublicContentSummaryDto[];
  authorDisplay: {
    name: string;
    bio: string | null;
    portrait: PublicImageDto | null;
  } | null;
  source: { label: string; url: string | null } | null;
  tags: string[];
  takeaways: string[];
  visualStory?: {
    version: 1;
    locationLabel: string | null;
    sections: ReturnType<typeof projectSections>;
  };
}

export type SummaryRow = Omit<
  Prisma.ContentGetPayload<{ select: typeof summarySelect }>,
  'media'
> & { media?: { asset: MediaRow }[] };
type DetailRow = Prisma.ContentGetPayload<{ select: typeof detailSelect }>;
export type MediaRow = Prisma.ContentMediaAssetGetPayload<{
  select: typeof mediaSelect;
}>;

export interface PublicMediaLocation {
  supabaseUrl?: string;
  bucket?: string;
}

function assetUrl(
  asset: MediaRow | null,
  location: PublicMediaLocation,
  mime: RegExp,
): string | null {
  if (
    !asset?.isPublic ||
    !location.supabaseUrl ||
    asset.bucket !== location.bucket ||
    !mime.test(asset.mimeType)
  )
    return null;
  const parts = asset.objectPath.split('/');
  if (
    parts.some(
      (part) =>
        !part || part === '.' || part === '..' || /[%\\\p{Cc}]/u.test(part),
    )
  )
    return null;
  return `${location.supabaseUrl}/storage/v1/object/public/${encodeURIComponent(asset.bucket)}/${parts.map(encodeURIComponent).join('/')}`;
}

export function publicVideo(
  asset: MediaRow | null,
  location: PublicMediaLocation,
) {
  const url = assetUrl(asset, location, /^video\/(?:mp4|webm)$/);
  return url && asset ? { url, mimeType: asset.mimeType } : null;
}

export function publicImage(
  asset: MediaRow | null,
  location: PublicMediaLocation,
): PublicImageDto | null {
  const url = assetUrl(asset, location, /^image\/(?:jpeg|png|webp|avif|gif)$/);
  if (!url || !asset) return null;
  return {
    url,
    altText: asset.altText,
    caption: asset.caption,
    credit: asset.credit,
    width: asset.width,
    height: asset.height,
  };
}

const routeSections: Record<ContentType, string> = {
  article: 'featured',
  editorial: 'featured',
  heritage_story: 'story',
  news: 'news',
};

export function projectSummary(
  row: SummaryRow & { media?: { asset: MediaRow }[] },
  location: PublicMediaLocation,
): PublicContentSummaryDto {
  // All callers select using the published timestamp predicate.
  if (!row.publishedAt)
    throw new Error('Public content is missing its publication timestamp');
  const metadata = record(row.publicMetadata);
  const issue = record(metadata.issue);
  const label = plainText(issue.label, 100);
  const month =
    typeof issue.month === 'string' &&
    /^\d{4}-(?:0[1-9]|1[0-2])$/.test(issue.month)
      ? issue.month
      : null;
  const coverImage = publicImage(row.cover, location);
  return {
    type: row.type,
    presentation: row.presentation,
    subtitle: row.subtitle,
    readTimeMinutes: row.readTimeMinutes,
    regionSlug: row.regionSlug,
    locationLabel: plainText(metadata.locationLabel, 160),
    issue: label ? { label, month } : null,
    title: row.title,
    slug: row.slug,
    canonicalHref: `/${row.presentation === 'visual_story' ? 'visual-stories' : routeSections[row.type]}/${row.slug}`,
    summary: row.summary,
    authorName: row.authorName,
    publishedAt: row.publishedAt.toISOString(),
    featured: row.featured,
    category: { name: row.category.name, slug: row.category.slug },
    coverImage,
    cardImage:
      row.presentation === 'visual_story'
        ? (publicImage(row.media?.[0]?.asset ?? null, location) ?? coverImage)
        : null,
  };
}

function projectBlocks(
  value: Prisma.JsonValue,
  inline: Map<string, PublicImageDto>,
): PublicBlock[] {
  if (!Array.isArray(value)) return [];
  const blocks: PublicBlock[] = [];
  const anchors = new Set<string>();
  for (const block of value) {
    if (!block || typeof block !== 'object' || Array.isArray(block)) continue;
    if (
      (block.type === 'image' || block.type === 'figure') &&
      typeof block.mediaId === 'string'
    ) {
      const image = inline.get(block.mediaId);
      if (image) blocks.push({ type: block.type, image });
    } else if (typeof block.text === 'string') {
      if (block.type === 'paragraph' || block.type === 'quote') {
        blocks.push({ type: block.type, text: block.text });
      } else if (block.type === 'heading') {
        const level = block.level === 3 || block.level === 4 ? block.level : 2;
        const id =
          typeof block.id === 'string' &&
          block.id.length <= 80 &&
          SLUG.test(block.id) &&
          !anchors.has(block.id)
            ? block.id
            : undefined;
        if (id) anchors.add(id);
        blocks.push({
          type: 'heading',
          level,
          text: block.text,
          ...(id ? { id } : {}),
        });
      }
    }
  }
  return blocks;
}

export function projectDetail(
  row: DetailRow,
  related: SummaryRow[],
  location: PublicMediaLocation,
): PublicContentDetailDto {
  const inline = new Map<string, PublicImageDto>();
  const gallery: PublicImageDto[] = [];
  const images = new Map<string, PublicImageDto>();
  for (const placement of row.media) {
    const image = publicImage(placement.asset, location);
    if (!image) continue;
    images.set(placement.mediaId, image);
    if (placement.role === 'inline') inline.set(placement.mediaId, image);
    else if (placement.role === 'gallery') gallery.push(image);
  }
  const summary = projectSummary(
    { ...row, media: row.media.filter(({ role }) => role === 'card') },
    location,
  );
  const metadata = record(row.publicMetadata);
  const author = record(metadata.author);
  const source = record(metadata.source);
  const sourceLabel = plainText(source.label, 160);
  return {
    ...summary,
    authorDisplay: row.authorName
      ? {
          name: row.authorName,
          bio: plainText(author.bio, 1500),
          portrait:
            typeof author.portraitMediaId === 'string'
              ? (images.get(author.portraitMediaId) ?? null)
              : null,
        }
      : null,
    source: sourceLabel
      ? { label: sourceLabel, url: httpsUrl(source.url) }
      : null,
    takeaways:
      row.type === 'editorial' && Array.isArray(metadata.takeaways)
        ? metadata.takeaways.slice(0, 8).flatMap((value) => {
            const text = plainText(value, 400);
            return text ? [text] : [];
          })
        : [],
    tags: Array.isArray(metadata.tags)
      ? [
          ...new Set(
            metadata.tags
              .slice(0, 20)
              .map((tag) => plainText(tag, 60))
              .filter((tag): tag is string => tag !== null),
          ),
        ]
      : [],
    ...(row.presentation === 'visual_story'
      ? {
          visualStory: {
            version: 1,
            locationLabel: summary.locationLabel,
            sections: projectSections(row.visualSections, images),
          },
        }
      : {}),
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    body: projectBlocks(row.body, inline),
    gallery,
    related: related.map((item) => projectSummary(item, location)),
  };
}
