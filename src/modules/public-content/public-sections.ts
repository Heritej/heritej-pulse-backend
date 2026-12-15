import type { Prisma } from '../../generated/prisma/client.js';
import type { PublicImageDto } from './public-content.projection.js';
import { plainText, SLUG } from './public-query.js';

export function record(value: Prisma.JsonValue | undefined): Prisma.JsonObject {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : {};
}

export function records(value: Prisma.JsonValue | undefined, limit: number) {
  return Array.isArray(value) ? value.slice(0, limit).map(record) : [];
}

type SectionEntry = {
  id: string;
  title: string | null;
  text: string | null;
  image: PublicImageDto | null;
};

type Section = {
  id: string;
  title: string | null;
} & (
  | { type: 'text' | 'quote' | 'fact'; text: string }
  | { type: 'gallery' | 'process'; entries: SectionEntry[] }
  | { type: 'timeline'; entries: (SectionEntry & { era: string })[] }
  | {
      type: 'hotspots';
      image: PublicImageDto;
      entries: (Omit<SectionEntry, 'image'> & { x: number; y: number })[];
    }
  | { type: 'faq'; entries: { id: string; question: string; answer: string }[] }
);

function uniqueId(value: Prisma.JsonValue | undefined, seen: Set<string>) {
  if (
    typeof value !== 'string' ||
    value.length > 80 ||
    !SLUG.test(value) ||
    seen.has(value)
  )
    return null;
  seen.add(value);
  return value;
}

function percent(value: Prisma.JsonValue | undefined): value is number {
  return typeof value === 'number' && value >= 0 && value <= 100;
}

export function projectSections(
  value: Prisma.JsonValue,
  images: Map<string, PublicImageDto>,
): Section[] {
  const sections: Section[] = [];
  const seen = new Set<string>();
  const getImage = (value: Prisma.JsonValue | undefined) =>
    typeof value === 'string' ? (images.get(value) ?? null) : null;
  for (const section of records(value, 60)) {
    const id = uniqueId(section.id, seen);
    if (!id) continue;
    const { type } = section;
    const title = plainText(section.title, 200);
    if (type === 'text' || type === 'quote' || type === 'fact') {
      const text = plainText(section.text, 6000);
      if (text) sections.push({ id, type, title, text });
      continue;
    }
    const entryIds = new Set<string>();
    const entries = records(section.entries, 40).flatMap((entry) => {
      const entryId = uniqueId(entry.id, entryIds);
      return entryId
        ? [
            {
              raw: entry,
              item: {
                id: entryId,
                title: plainText(entry.title, 200),
                text: plainText(entry.text, 3000),
                image: getImage(entry.mediaId),
              },
            },
          ]
        : [];
    });
    if (type === 'gallery' || type === 'process') {
      const items = entries
        .map(({ item }) => item)
        .filter(
          (item) =>
            item.image || (type === 'process' && (item.title || item.text)),
        );
      if (items.length) sections.push({ id, type, title, entries: items });
    } else if (type === 'timeline') {
      const items = entries.flatMap(({ raw, item }) => {
        const era = plainText(raw.era, 80);
        return era && (item.title || item.text || item.image)
          ? [{ ...item, era }]
          : [];
      });
      if (items.length) sections.push({ id, type, title, entries: items });
    } else if (type === 'hotspots') {
      const image = getImage(section.mediaId);
      const items = entries.flatMap(({ raw, item }) =>
        percent(raw.x) && percent(raw.y) && (item.title || item.text)
          ? [
              {
                id: item.id,
                title: item.title,
                text: item.text,
                x: raw.x,
                y: raw.y,
              },
            ]
          : [],
      );
      if (image && items.length)
        sections.push({ id, type, title, image, entries: items });
    } else if (type === 'faq') {
      const items = entries.flatMap(({ raw, item }) => {
        const question = plainText(raw.question, 200);
        const answer = plainText(raw.answer, 3000);
        return question && answer ? [{ id: item.id, question, answer }] : [];
      });
      if (items.length) sections.push({ id, type, title, entries: items });
    }
  }
  return sections;
}
