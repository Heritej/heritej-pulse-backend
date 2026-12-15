import { describe, expect, it } from '@jest/globals';
import { validateEnvironment } from '../../src/config/environment.js';
import { projectDetail } from '../../src/modules/public-content/public-content.projection.js';

import { projectSections } from '../../src/modules/public-content/public-sections.js';

type DetailRow = Parameters<typeof projectDetail>[0];

const image = {
  bucket: 'published-media',
  objectPath: 'stories/stone arch.webp',
  mimeType: 'image/webp',
  altText: 'Stone arch',
  caption: 'Arch detail',
  credit: 'Archive',
  width: 640,
  height: 480,
  isPublic: true,
};

const row: DetailRow = {
  id: 'internal-id',
  slug: 'stone-arch',
  title: 'Stone arch',
  summary: 'A heritage story',
  authorName: 'Staff',
  category: { name: 'Architecture', slug: 'architecture' },
  type: 'heritage_story',
  presentation: 'article',
  subtitle: null,
  readTimeMinutes: null,
  regionSlug: null,
  publicMetadata: {},
  visualSections: [],
  featured: false,
  publishedAt: new Date('2026-12-01T00:00:00Z'),
  cover: image,
  seoTitle: null,
  seoDescription: null,
  body: [
    { type: 'paragraph', text: 'Public text', privateNotes: 'secret-note' },
    { type: 'html', text: '<script>secret</script>' },
    {
      type: 'image',
      mediaId: 'public-inline',
      url: 'https://untrusted.example.test/a',
    },
    { type: 'image', mediaId: 'private-inline' },
    { type: 'image', mediaId: 'gallery' },
  ],
  media: [
    {
      role: 'inline',
      mediaId: 'private-inline',
      asset: { ...image, isPublic: false },
    },
    { role: 'inline', mediaId: 'public-inline', asset: image },
    {
      role: 'gallery',
      mediaId: 'gallery',
      asset: { ...image, objectPath: 'gallery/1.webp' },
    },
  ],
};

const location = {
  supabaseUrl: 'https://storage.example.test',
  bucket: 'published-media',
};

describe('public content projection', () => {
  it('publishes only supported blocks and authorized media from the correct placement', () => {
    const result = projectDetail(row, [], location);
    expect(result.canonicalHref).toBe('/story/stone-arch');
    expect(result.coverImage?.url).toMatch(
      /\/published-media\/stories\/stone%20arch\.webp$/,
    );
    expect(result.body).toEqual([
      { type: 'paragraph', text: 'Public text' },
      { type: 'image', image: result.coverImage },
    ]);
    expect(result.gallery).toHaveLength(1);
    expect(result).not.toHaveProperty('id');
    expect(JSON.stringify(result)).not.toMatch(
      /internal-id|private-inline|secret-note|untrusted\.example/,
    );
  });

  it.each([
    '../draft.webp',
    'images/%2e%2e/secrets.webp',
    'images\\draft.webp',
    '/leading.webp',
  ])('suppresses unsafe storage paths (%s)', (objectPath) => {
    expect(
      projectDetail({ ...row, cover: { ...image, objectPath } }, [], location)
        .coverImage,
    ).toBeNull();
  });

  it('requires a configured public bucket and supported MIME type', () => {
    expect(
      projectDetail(row, [], { supabaseUrl: location.supabaseUrl }).coverImage,
    ).toBeNull();
    expect(
      projectDetail(
        { ...row, cover: { ...image, bucket: 'private-media' } },
        [],
        location,
      ).coverImage,
    ).toBeNull();
    expect(
      projectDetail(
        { ...row, cover: { ...image, mimeType: 'image/svg+xml' } },
        [],
        location,
      ).coverImage,
    ).toBeNull();
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'test',
        PUBLIC_CONTENT_BUCKET: '../drafts',
      }),
    ).toThrow('PUBLIC_CONTENT_BUCKET');
  });
});

describe('ordered public story sections', () => {
  it('keeps approved timeline, FAQ and hotspots and only projects declared fields', () => {
    const projected = projectDetail(row, [], location);
    if (!projected.coverImage) throw new Error('Missing public image fixture');
    const result = projectSections(
      [
        {
          id: 'timeline',
          type: 'timeline',
          entries: [
            {
              id: 'present',
              era: 'Today',
              title: 'Public title',
              mediaId: 'public',
              staff: 'internal',
            },
            { id: 'present', era: 'Duplicate' },
          ],
        },
        {
          id: 'spots',
          type: 'hotspots',
          mediaId: 'public',
          entries: [
            {
              id: 'visible',
              x: 100,
              y: 0,
              text: 'A safe marker',
              url: 'https://untrusted.example.test/',
            },
            { id: 'out-of-range', x: -1, y: 102, text: 'Invalid' },
          ],
        },
        {
          id: 'questions',
          type: 'faq',
          entries: [{ id: 'one', question: 'Where?', answer: 'In the hall.' }],
        },
        {
          id: 'hidden',
          type: 'hotspots',
          mediaId: 'private',
          entries: [{ id: 'one', x: 0, y: 20, text: 'Hidden' }],
        },
        { id: 'unsafe', type: 'custom', text: 'Private' },
      ],
      new Map([['public', projected.coverImage]]),
    );
    expect(result).toEqual([
      {
        id: 'timeline',
        type: 'timeline',
        title: null,
        entries: [
          {
            id: 'present',
            era: 'Today',
            title: 'Public title',
            text: null,
            image: projected.coverImage,
          },
        ],
      },
      {
        id: 'spots',
        type: 'hotspots',
        title: null,
        image: projected.coverImage,
        entries: [
          { id: 'visible', x: 100, y: 0, title: null, text: 'A safe marker' },
        ],
      },
      {
        id: 'questions',
        type: 'faq',
        title: null,
        entries: [{ id: 'one', question: 'Where?', answer: 'In the hall.' }],
      },
    ]);
  });

  it('uses an eligible card placement and falls back to the cover when withheld', () => {
    const choice = {
      role: 'card' as const,
      mediaId: 'card',
      asset: { ...image, objectPath: 'stories/card.webp' },
    };
    const visual = {
      ...row,
      presentation: 'visual_story' as const,
      media: [...row.media, choice],
    };
    expect(projectDetail(visual, [], location).cardImage?.url).toMatch(
      /\/card\.webp$/,
    );
    const fallback = projectDetail(
      {
        ...visual,
        media: [
          ...row.media,
          { ...choice, asset: { ...choice.asset, isPublic: false } },
        ],
      },
      [],
      location,
    );
    expect(fallback.cardImage).toEqual(fallback.coverImage);
  });
});
