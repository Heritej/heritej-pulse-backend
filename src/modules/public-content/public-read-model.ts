import { ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';

type RowId = { id: string };
type Metadata = Map<string, Prisma.JsonValue>;
type ContentDocument = {
  body: Prisma.JsonValue;
  publicMetadata: Prisma.JsonValue;
  visualSections: Prisma.JsonValue;
};
type EventDocument = { publicDetails: Prisma.JsonValue };

export async function readSummaryMetadata(
  db: Prisma.TransactionClient,
  rows: RowId[],
  usePublicProjection: boolean,
): Promise<Metadata | undefined> {
  if (!usePublicProjection) return undefined;
  if (!rows.length) return new Map();
  const ids = [...new Set(rows.map(({ id }) => id))];
  const result = await db.$queryRaw<
    { id: string; metadata: Prisma.JsonValue }[]
  >`
    SELECT id, public_document_v1 -> 'metadata' AS metadata
    FROM heritej.content
    WHERE id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
  `;
  return new Map(result.map(({ id, metadata }) => [id, metadata]));
}

export function withSummaryMetadata<
  T extends RowId & Pick<ContentDocument, 'publicMetadata'>,
>(row: T, metadata: Metadata | undefined) {
  if (!metadata) return row;
  const publicMetadata = metadata.get(row.id);
  if (publicMetadata == null) throw new ServiceUnavailableException();
  return { ...row, publicMetadata };
}

export async function readContentDocument<T extends RowId & ContentDocument>(
  db: Prisma.TransactionClient,
  row: T,
  usePublicProjection: boolean,
) {
  if (!usePublicProjection) return row;
  const [document] = await db.$queryRaw<ContentDocument[]>`
    SELECT public_document_v1 -> 'body' AS body,
           public_document_v1 -> 'metadata' AS "publicMetadata",
           public_document_v1 -> 'visualSections' AS "visualSections"
    FROM heritej.content WHERE id = ${row.id}::uuid
  `;
  if (
    !document ||
    document.body == null ||
    document.publicMetadata == null ||
    document.visualSections == null
  )
    throw new ServiceUnavailableException();
  return { ...row, ...document };
}

export async function readEventDocument<T extends RowId & EventDocument>(
  db: Prisma.TransactionClient,
  row: T,
  usePublicProjection: boolean,
) {
  if (!usePublicProjection) return row;
  const [document] = await db.$queryRaw<EventDocument[]>`
    SELECT public_details_v1 AS "publicDetails"
    FROM heritej.events WHERE id = ${row.id}::uuid
  `;
  if (document?.publicDetails == null) throw new ServiceUnavailableException();
  return { ...row, ...document };
}
