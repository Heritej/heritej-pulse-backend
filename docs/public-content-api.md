# Public website API

Phase 4B runs locally on the existing NestJS / Prisma backend. Every route below is an anonymous GET under `/api/v1`. Responses send `Cache-Control: no-store` and use a `{"data": ...}` envelope. Errors contain `error.code`, `error.message`, and `error.requestId`, also returned as `X-Request-Id`. Invalid or duplicate parameters return 400, unavailable detail slugs return 404, and missing database configuration returns 503. Unexpected database errors return a generic 500.

Lists default to `page=1&limit=20`. Bounds are 1–1,000 for page and 1–50 for limit. Lists have `items,page,limit,hasMore`. Exact counts appear as `totalCount` only when requested and supported, and count the filtered results before paging. Ordering uses an ID tie-breaker. Slugs use lower-case ASCII words separated by one hyphen and at most 120 characters. Dates are validated calendar dates in 1970–2199. `tz` supports `Asia/Kolkata` (default) and `UTC`. API timestamps are UTC. Date ranges require both endpoints and treat the supplied end date as inclusive at the request timezone.

## Content and search

| Route                           | Query                                                                                                   | Behavior                                                                                                                                    |
| ------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /content`                  | `type,category,presentation,regionSlug,topic,publishedFrom,publishedTo,tz,sort,includeTotal,page,limit` | Published content, newest first by default.                                                                                                 |
| `GET /content/featured`         | Same as `/content`                                                                                      | Restricts results to featured content.                                                                                                      |
| `GET /content/latest`           | Same as `/content`, with `sort=newest` only                                                             | Most recently published eligible items.                                                                                                     |
| `GET /categories`               | `type,presentation,page,limit`                                                                          | Active category metadata and distinct `publishedCount` per category. Scoped requests omit zero-count categories.                            |
| `GET /categories/:slug/content` | Same as `/content` except `category` comes from the path                                                | Active primary or secondary membership. Unknown or inactive path returns 404.                                                               |
| `GET /search`                   | Required `q`, plus the `/content` filters                                                               | Plain-term PostgreSQL search over public title, summary, supported body text, subtitle, byline and source label. Multiple terms must match. |
| `GET /content/:slug`            | None                                                                                                    | Exact slug lookup, published detail, SEO, gallery, adjacent and related summaries.                                                          |
| `GET /content/archive`          | Required `type,month`; optional `category,presentation,tz`                                              | Exact aggregate for each local calendar day, including zero counts.                                                                         |

Types are `article,news,editorial,heritage_story`. Use `type=news` for News and `type=editorial` for Editorials. Set `type=heritage_story&presentation=visual_story` for Visual Stories and add category or topic as needed. Other content has `presentation=article`. Sort values are `newest,oldest,readtime_desc,title_asc`, with missing reading times last. Content ranges are limited to 366 days. `includeTotal` accepts literal `true` and `false`. `q` is trimmed and must be 2–120 characters with a letter or number and no control characters. Primary and secondary memberships may match a taxonomy filter. An inactive primary category hides the entire item. An inactive secondary category contributes no match or count.

Summaries retain the Phase 3 fields `type,title,slug,canonicalHref,summary,authorName,publishedAt,featured,category,coverImage` and add `presentation,subtitle,readTimeMinutes,regionSlug,locationLabel,issue,cardImage`. `issue` is `{label,month}` or null. Visual stories use `/visual-stories/:slug`, ordinary heritage stories retain `/story/:slug`, news uses `/news/:slug`, and editorials and articles use `/featured/:slug`. `archive`, `featured`, and `latest` are reserved content slugs.

Detail keeps `seoTitle,seoDescription,body,gallery,related` and adds `authorDisplay,source,tags,takeaways,adjacent,relatedEvents,relatedVisualStories`. It adds `visualStory` only for visual stories. Adjacent records are the nearest newer/older eligible records of the same type and presentation, with ties following feed order. The related panel prefers same type and category for news, editorials and visual stories. Other content retains the Phase 3 same-category behavior. News can additionally suggest same-category visual stories. Curated links to events and reverse links return only eligible public records.

Archive excerpt for `GET /content/archive?type=news&month=2032-02`:

```json
{
  "data": {
    "type": "news",
    "month": "2032-02",
    "timeZone": "Asia/Kolkata",
    "days": [
      { "date": "2032-02-01", "count": 2 },
      { "date": "2032-02-02", "count": 0 }
    ],
    "monthCount": 2
  }
}
```

`days` includes every date in the requested month. A selected day can be loaded through `/content` with equal `publishedFrom` and `publishedTo`.

Visual Story detail excerpt:

```json
{
  "data": {
    "type": "heritage_story",
    "presentation": "visual_story",
    "slug": "loom-visual",
    "canonicalHref": "/visual-stories/loom-visual",
    "visualStory": {
      "version": 1,
      "locationLabel": "Hyderabad",
      "sections": [
        {
          "id": "opening",
          "type": "text",
          "title": "The workshop",
          "text": "The loom is set up for weaving."
        },
        {
          "id": "timeline",
          "type": "timeline",
          "title": null,
          "entries": [
            {
              "id": "restoration",
              "title": "Restoration",
              "era": "1990s",
              "text": null,
              "image": null
            }
          ]
        }
      ]
    }
  }
}
```

Sections and entries follow authored array order. Supported sections are `text,quote,fact,gallery,process,timeline,hotspots,faq`. Media must be placed on the same story. Hotspot coordinates are percentages in 0–100. A visual card image uses its approved `card` placement or falls back to the cover. Source and author metadata are explicit display-field allowlists. Existing body blocks are plain text, bound media and headings at levels 2–4. Headings can have stable section IDs, and a `figure` can reference an approved inline image. Editorial takeaways are bounded plain text. Motion documentaries and edition panels await approved media and presentation requirements.

## Events

| Route                  | Query                                                                                  | Response                                                                                                                                            |
| ---------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /events`          | `page,limit,q,category,state,city,access,featured,lifecycle,timeframe,from,to,tz,sort` | Paged event summaries.                                                                                                                              |
| `GET /events/:slug`    | None                                                                                   | Event summary with `organizer,publicDetails,sessions,gallery,relatedContent`.                                                                       |
| `GET /events/metadata` | Optional `state`                                                                       | `categories,states,cities,access`. Cities include `stateSlug`. Choices are sorted and derived from visible records except the fixed access options. |
| `GET /events/calendar` | Required `month`; optional `tz,q,category,state,city,access,featured`                  | `month,timeZone,dayBuckets,eventCount`. Only occupied days are returned.                                                                            |

`city` requires `state` and `from,to` are limited to 93 days. Free-text matching is a case-insensitive literal substring across title, venue, city and category. Access values are `free,paid,unknown`. Lifecycle values are `confirmed,cancelled,postponed`. Timeframes are `all,upcoming,past`. Sorts are `schedule_asc,schedule_desc,recently_published`. Past defaults to descending schedule, others to ascending, and undated records sort last when sorting by schedule. An ongoing or future confirmed session qualifies as upcoming. An event with scheduled sessions is past after every session has ended or its last no-end start has passed.

Schedule windows are half-open. A timed session without an end is a point at the start. All-day sessions return dates in the event timezone with an exclusive end date. Multiple sessions are explicit records ordered by start then ID. Summary schedule shows a matching session for the sort or calendar day; detail prefers an ongoing or next session and otherwise the last one. Undated events use `{kind:"tbd"}` and a detail `sessions:[]`. Cancelled and postponed published events are readable with their lifecycle and excluded from upcoming, featured, homepage and calendar selections. Restricted, unpublished, future-published and inactive-category events are withheld from every public surface.

Event data example for `GET /events/weaving-workshop`. The list returns the same summary fields through `coverImage`:

```json
{
  "data": {
    "slug": "weaving-workshop",
    "canonicalHref": "/event/weaving-workshop",
    "title": "Weaving workshop",
    "summary": "A guided workshop",
    "category": { "slug": "crafts", "name": "Crafts" },
    "featured": true,
    "publishedAt": "2026-12-10T06:00:00.000Z",
    "lifecycle": "confirmed",
    "access": "free",
    "schedule": {
      "kind": "timed",
      "startsAt": "2032-02-10T17:45:00.000Z",
      "endsAt": "2032-02-10T19:30:00.000Z",
      "timeZone": "Asia/Kolkata"
    },
    "location": {
      "mode": "in_person",
      "venueName": "Craft Hall",
      "city": { "slug": "hyderabad", "name": "Hyderabad" },
      "state": { "slug": "telangana", "name": "Telangana" },
      "publicAddress": null,
      "mapUrl": null
    },
    "coverImage": null,
    "organizer": {
      "displayName": "Craft archive",
      "websiteUrl": "https://organizer.example.test/about"
    },
    "publicDetails": [
      { "type": "paragraph", "text": "Join the guided workshop." }
    ],
    "sessions": [
      {
        "title": "Evening workshop",
        "schedule": {
          "kind": "timed",
          "startsAt": "2032-02-10T17:45:00.000Z",
          "endsAt": "2032-02-10T19:30:00.000Z",
          "timeZone": "Asia/Kolkata"
        }
      }
    ],
    "gallery": [],
    "relatedContent": []
  }
}
```

Example metadata and empty calendar:

```json
{
  "data": {
    "categories": [{ "slug": "crafts", "name": "Crafts" }],
    "states": [{ "slug": "telangana", "name": "Telangana" }],
    "cities": [
      { "slug": "hyderabad", "name": "Hyderabad", "stateSlug": "telangana" }
    ],
    "access": [
      { "value": "free", "label": "Free" },
      { "value": "paid", "label": "Paid" },
      { "value": "unknown", "label": "Unspecified" }
    ]
  }
}
```

```json
{
  "data": {
    "month": "2032-02",
    "timeZone": "Asia/Kolkata",
    "dayBuckets": [],
    "eventCount": 0
  }
}
```

A calendar bucket has `date,count,items,hasMore`, with a maximum of eight event previews. Counts are distinct events per day and per month. For overflow days request `/events?from=DATE&to=DATE&lifecycle=confirmed` with the same timezone and active filters.

## Homepage

`GET /home` takes no query parameters. A single database snapshot supplies the ordered sections. The newest editorial is current with up to six more. News uses featured then newest eligible items and splits up to five distinct items into groups of three and two. Top Events prefers featured upcoming events, filling up to seven with other upcoming events. Visual Stories prefers featured, filling up to three with newest eligible visual stories.

```json
{
  "data": {
    "asOf": "2026-12-10T10:00:00.000Z",
    "hero": null,
    "sections": [
      {
        "key": "editorial",
        "heading": "Editorial",
        "current": null,
        "items": []
      },
      {
        "key": "heritageNews",
        "heading": "Heritage News",
        "breakingNews": [],
        "moreNews": []
      },
      { "key": "topEvents", "heading": "Top Events", "items": [] },
      { "key": "visualStories", "heading": "Visual Stories", "items": [] }
    ]
  }
}
```

When the first featured Visual Story has approved media, the hero contains `title,poster,video,cta`. A video can be a public MP4/WebM inline placement explicitly identified by the story's public metadata. The CTA uses the story's canonical path. The frontend can continue to use its bundled hero when this field is null. There are no layout or placement tables in this release.

## Public media and consumption

Images use `{url,altText,caption,credit,width,height}`. The backend checks the configured approved Storage bucket, public flag, MIME allowlist and safe object paths. Public responses omit internal IDs, media identifiers, raw editor fields, private media and credentials. The separate website integration should handle real empty and error states, derive carousel counts from returned arrays, use exact slugs and canonical links, and render body and section text as text. For Events, derive countdown and calendar links from the supplied session data. The existing footer and profile behavior require no API. See the [migration runbook](migration-runbook.md) and [verification plan](phase4-testing-plan.md).
