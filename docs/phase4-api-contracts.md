# Proposed Phase 4 API contracts

All paths are relative to `/api/v1`. This document records the Phase 4A design. See the [implemented Phase 4B API reference](public-content-api.md) for final request parameters, multi-session event semantics, media choices and response examples.

## Shared HTTP behavior

- All proposed APIs are anonymous GET and return the existing `{data: ...}` envelope. Collections use `{items,page,limit,hasMore}` inside `data`, except the bounded archive/calendar aggregates and homepage sections. Retain `Cache-Control: no-store` until a publish/withdraw invalidation strategy is approved.
- Page defaults to 1 and is bounded to 1–1,000. Limit defaults to 20 and is bounded to 1–50. Require decimal integers, reject duplicate scalar or unknown query keys, and use a stable ID tie-breaker. Validate slugs as lower-case ASCII words separated by single hyphens, maximum 120 characters. Query terms are trimmed, 2–120 characters, contain a Unicode letter/number and exclude control characters. Empty list results return 200 with an empty array.
- Invalid input returns 400. Unavailable, missing, draft or inactive detail targets return the same 404. Dependency failure or exhausted deadline returns a safe 503 when classified; unexpected failure returns generic 500. Existing error envelope and generated `X-Request-Id` remain. Requests cannot override server time.
- Wall-clock instants serialize as RFC 3339 UTC strings. Calendar dates are ISO `YYYY-MM-DD` and have an explicit IANA zone. Defaults for India-facing calendars are proposed as `Asia/Kolkata`; accept only a supported, documented zone list initially. Validate actual calendar dates, not just their string format.
- Shared image DTO is `{url,altText,caption,credit,width,height}`. Optional public media can be null. Use approved public object metadata and the configured bucket allowlist. Responses do not include database IDs, object path fields, storage credentials or raw editor data. Counters for carousel position and local read progress come from client state.

## Events

| Route                    | Request and validation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Response, sorting and dependencies                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Acceptance cases                                                                                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **GET /events**          | `page,limit,q,category,state,city,access,featured,lifecycle,timeframe,from,to,tz,sort`. Canonical category/state/city slugs; city requires state; access `free,paid,unknown`; featured is literal true/false; lifecycle is `confirmed,cancelled,postponed`; timeframe `all,upcoming,past`; sort `schedule_asc,schedule_desc,recently_published`. `from,to` supplied together as inclusive local dates with maximum 93 days. Reject impossible dates, reversed bounds, duplicate flags and unsupported zones. Unknown but well-formed filters yield an empty result. | Paginated `EventSummary`. Upcoming defaults schedule ascending, past defaults schedule descending, all defaults schedule ascending with undated records last. Recently published sorts by publication descending. Final tie is ID in sort direction. Search title, venue name and city/category label using bound terms. Depends on event, category, schedule/location fields, and public images. Same visibility applies before pagination.                                                                                   | Past/upcoming cutoffs, ongoing, all-day/TBD, canceled placement rules, state/city disambiguation, unknown filters, text search, equal dates, empty and full pages. |
| **GET /events/:slug**    | Exact valid slug; no query props. Resolve only an eligible approved alias if the future routing map is enabled.                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `EventDetail`, extending summary with approved organizer, links, typed public description/highlights/FAQ/schedule notes, ordered gallery, and bounded eligible related content. Single-event response. Consumer builds Google Calendar URL from real schedule; keep `null` for TBD. Depends on Event, category, common media, ordered event-media and optional curated edges.                                                                                                                                                  | Hidden and unknown both 404; future publication withheld; past detail readable; restricted media omitted; no organizer private fields.                             |
| **GET /events/metadata** | Optional `state` slug to scope city choices. Unknown valid state returns no cities. Reject unsupported query fields.                                                                                                                                                                                                                                                                                                                                                                                                                                                | `{categories:[{slug,name}],states:[{slug,name}],cities:[{slug,name,stateSlug}],access:[{value,label}]}`. Categories and geography derive only from eligible event inventory. Sort by category display order/slug and geography display label/slug; fixed access enumeration in declaration order. Bounded to supported geography dataset; no counts needed at launch and no global geography API. Uses Event/category and location indexes.                                                                                    | No draft-only geography, city names shared by states remain distinct, empty dataset and stable order.                                                              |
| **GET /events/calendar** | Required `month=YYYY-MM`; optional `tz,q,category,state,city,access,featured` with same validation as list. Month syntax and actual month validated. Range is one calendar month; server derives boundaries.                                                                                                                                                                                                                                                                                                                                                        | `{month,timeZone,dayBuckets:[{date,count,items,hasMore}],eventCount}`. Each day has up to eight `EventSummary` previews; order occurrences by start then ID, and dates ascending. `count` is distinct eligible events overlapping that day; `eventCount` is distinct eligible events in month. `hasMore` tells client to query `/events?from=DATE&to=DATE&tz=...&lifecycle=confirmed` with the original active filters for an overflow day. Same filters/publishing and range predicate, no list pagination or partial counts. | Cross-midnight and multi-day overlap, all-day end exclusive, leap month, empty month, exact counts above preview cap, hidden and canceled events.                  |

Proposed event DTOs:

```ts
type EventSummary = {
  slug: string;
  canonicalHref: string;
  title: string;
  summary: string;
  category: { slug: string; name: string };
  featured: boolean;
  publishedAt: string;
  lifecycle: 'confirmed' | 'cancelled' | 'postponed';
  schedule:
    | {
        kind: 'timed';
        startsAt: string;
        endsAt: string | null;
        timeZone: string;
      }
    | {
        kind: 'all_day';
        startDate: string;
        endDateExclusive: string;
        timeZone: string;
      }
    | { kind: 'tbd' };
  location: {
    mode: 'in_person' | 'online' | 'hybrid';
    venueName: string | null;
    city: { slug: string; name: string } | null;
    state: { slug: string; name: string } | null;
    publicAddress: string | null;
    mapUrl: string | null;
  };
  access: 'free' | 'paid' | 'unknown';
  coverImage: PublicImage | null;
};

type EventDetail = EventSummary & {
  organizer: { displayName: string; websiteUrl: string | null } | null;
  publicDetails: Array<
    | { type: 'paragraph'; text: string }
    | { type: 'heading'; text: string }
    | { type: 'faq'; question: string; answer: string }
    | { type: 'schedule_note'; title: string; text: string }
  >;
  gallery: PublicImage[];
  relatedContent: ContentSummary[];
};
```

Use approved HTTPS URLs for organizer/maps, or generate a map link from approved coordinates later. No raw media URLs embedded in detail blocks, secret virtual meeting links, ticket checkout, contact data from organizers or payments. Classification uses a single server-request timestamp. For timed entries, `upcoming` includes ongoing (`end > asOf`) or starts at/after `asOf`; when end is absent use the start as a point. `past` means the interval ends at/before `asOf` or point start precedes `asOf`. For all-day entries apply the same semantics using local midnight boundaries in the event zone. Treat intervals as half-open; a point is in a window when start is at/after window start and before window end. TBD listings can appear in all, outside date windows/calendar/past/upcoming. Proposed launch policy retains approved canceled/postponed detail with clear badges; excludes canceled and postponed until rescheduled from the upcoming, featured and calendar projections. Verify this with the product owner. No claims of “near you” from unscoped results.

## Content, archive and Visual Stories

| Route                                                                                      | Proposed additive contract                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Acceptance cases                                                                                                                                                                           |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Extend `GET /content`, `/content/latest`, `/content/featured`, `/categories/:slug/content` | Keep `type,category,page,limit` where supported; add `presentation=article or visual_story`, audited region/topic filters, `publishedFrom,publishedTo` together and optional `tz`, optional `includeTotal=true`, and `sort=newest,oldest,readtime_desc,title_asc`. Date inputs are inclusive local dates converted to a half-open UTC interval with max 366 days. Default newest, read time null last, ID tie-break. Exact `totalCount` is opt-in and counted before pagination against the same snapshot. Additional exact topic membership combines primary plus approved active secondary links. No synthetic popularity sort. `/latest` accepts newest only, `/featured` first filters on its published featured flag. For a category-path list, category comes from the URL. | Phase 3 callers unchanged, invalid/out-of-range filters, date-zone cutoffs, deterministic ties, total independent of page, inactive primary/secondary combinations.                        |
| Extend `GET /categories`                                                                   | Add optional type/presentation (same enums). With scope, count only eligible records in that scope and return rows with nonzero count. Without scope, preserve Phase 3 all-content active taxonomy and its sort. Count unique content when it qualifies as both primary and secondary.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Distinct counts, empty scoped results, inactive rows omitted, no draft or future membership.                                                                                               |
| Extend `GET /content/:slug`                                                                | Keep Phase 3 fields; optionally return `presentation,subtitle,readTimeMinutes,regionSlug,locationLabel,source,authorDisplay,issue,tags` from approved data. Add `adjacent:{previous,next}` using same type/presentation and canonical date/ID order, with previous newer and next older; optional `relatedEvents` and curated content relations. Related defaults to eligible same-type and primary category for named panels; omit repeatedly linked/hidden targets. Add typed visual detail on visual rows only. Stable canonical public paths remain independent of API paths.                                                                                                                                                                                                 | Missing/draft/scheduled same 404, stale alias handling, chronological adjacency across equal timestamps, excluded destination types ignored, DTO contains no private metadata.             |
| **GET /content/archive**                                                                   | Required `type` and `month=YYYY-MM`, optional `category,presentation,tz`. Date boundaries as shared policy. `{type,month,timeZone,days:[{date,count}],monthCount}`; include every date in the valid month with zero where empty. Ascending local date. No list pages; clicking a day uses `/content` date filters. Counts reflect matching eligible records before pagination. The launch UI can use this for month controls; “All Time” may use optional total in listing.                                                                                                                                                                                                                                                                                                       | Leap February, local midnight near UTC boundary, missing timestamp withheld, no count from excluded categories, month totals equal eligible detail rows.                                   |
| Extend `GET /search`                                                                       | Preserve `q` contract and scope by `type,category,presentation,regionSlug,publishedFrom,publishedTo,tz`; accept same count and sort options when equivalent. Index declared public subtitle/byline/source labels and allowlisted section text only. Existing Phase 3 uses term-based search and newest-first. FTS is not an exact copy of client substring behavior; validate against approved corpus. For Events, use `GET /events?q=` until a federated search result design is approved.                                                                                                                                                                                                                                                                                       | Injection-like text stays literal, fixtures with private notes/credits excluded from indexing, search respects visibility and media restrictions, stable pagination and mixed-language QA. |

**Visual story detail projection.** Keep `type=heritage_story` and use a `presentation=visual_story` discriminator so generic heritage articles remain individually addressable. Add `visualStory:{version,locationLabel,sections}`; emit section definitions and entries in authored order with stable unique IDs. Supported editorial block families are text with headings/anchors, still gallery, process steps, timeline, quote/fact, hotspots, FAQ, approved documentary and optional edition panel. Entries carry only their schema’s public fields (e.g. ordered `{id,title,text,image}`, timeline year/era, hotspot percentage coordinates). Current image projection remains the default. Supply an approved secondary card image or use cover; keep covers and gallery independent of arbitrary JSON. Unknown blocks and unapproved media are skipped. A video block requires approved storage/provider, title, optional poster/captions and duration. Confirm rights before turning the modal on. A minimalist first implementation can omit video, formal edition curation and bespoke Kondapalli blocks until accepted. No new `/visual-stories` API is required.

## Homepage

**GET /home** is a single composed response with no query fields in Phase 4B. Reject unsupported variant and layout parameters. Example shape:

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

`hero` can be `{title,video,poster,cta}` with approved public media and an optional validated internal route. When null retain the separately approved bundled hero. Public clients can derive the counts and slider labels from the returned arrays. `editorial.current` is a nullable content summary, and issue items are capped at six. Cap news groups at 3/2, top events at 7, and initial visual items at 3. Each entry is an existing typed summary with canonical href. Filter placement targets with the same public eligibility and date predicates used by lists, use placement order with a deterministic tie-break, deduplicate within and across the two news groups, and fill only selected slots with eligible newest/featured or upcoming entries by an agreed deterministic rule. For Visual Stories category clicks, request the visual-scoped content list with that category. Empty sections remain valid and display an agreed empty or omitted state. Use one `asOf` and consistent snapshot. A database outage is an error, not a synthetic fallback result. An empty out-of-scope or withdrawn placement must never return a legacy card. Verify fixed ordering, optional hero, eligible-only placements, fallback caps, and consistent order across mobile and desktop.

## Footer and public submissions

The observed footer, mail links, legal/export behavior, About, social/WhatsApp links and static sitemap are served by the frontend or the link destination. **No new footer settings API, contact-form route, or other public write route is proposed.** Newsletter is hidden and simulated. If product later approves a contact form, define inbox ownership and purpose, bounded message/schema, explicit privacy notice and short retention, abuse throttling plus challenge/escalation, idempotent acceptance, CSRF/origin posture and safe generic responses. Treat sign-in, contact form, newsletter, comments or payments as separate approvals. Existing protected Phase 2 endpoints remain intact.
