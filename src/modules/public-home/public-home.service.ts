import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import { publicSnapshot } from '../public-content/public-content.queries.js';
import { PublicContentService } from '../public-content/public-content.service.js';
import { PublicEventsService } from '../public-events/public-events.service.js';

function unique<T extends { slug: string }>(items: T[]) {
  return [...new Map(items.map((item) => [item.slug, item])).values()];
}

@Injectable()
export class PublicHomeService {
  constructor(
    private readonly database: DatabaseService,
    private readonly content: PublicContentService,
    private readonly events: PublicEventsService,
  ) {}

  read() {
    const now = new Date();
    return publicSnapshot(this.database.getClient(), async (db) => {
      const newsQuery = { page: 1, limit: 5, type: 'news' } as const;
      const visualQuery = {
        page: 1,
        limit: 3,
        type: 'heritage_story',
        presentation: 'visual_story',
      } as const;
      const editorials = await this.content.readList(
        db,
        { page: 1, limit: 7, type: 'editorial' },
        now,
      );
      const featuredNews = await this.content.readList(
        db,
        { ...newsQuery, limit: 3 },
        now,
        true,
      );
      const news = await this.content.readList(db, newsQuery, now);
      const events = await this.events.homeEvents(db, now);
      const visualFeatured = await this.content.readList(
        db,
        visualQuery,
        now,
        true,
      );
      const visual = await this.content.readList(db, visualQuery, now);
      const orderedNews = unique([...featuredNews.items, ...news.items]);
      const visualStories = unique([
        ...visualFeatured.items,
        ...visual.items,
      ]).slice(0, 3);
      const hero = await this.content.homeHero(
        db,
        now,
        visualFeatured.items[0]?.slug,
      );
      return {
        asOf: now.toISOString(),
        hero,
        sections: [
          {
            key: 'editorial',
            heading: 'Editorial',
            current: editorials.items[0] ?? null,
            items: editorials.items.slice(1),
          },
          {
            key: 'heritageNews',
            heading: 'Heritage News',
            breakingNews: orderedNews.slice(0, 3),
            moreNews: orderedNews.slice(3, 5),
          },
          { key: 'topEvents', heading: 'Top Events', items: events },
          {
            key: 'visualStories',
            heading: 'Visual Stories',
            items: visualStories,
          },
        ],
      };
    });
  }
}
