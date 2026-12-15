import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { PublicEventsController } from '../public-events/public-events.controller.js';
import { PublicEventsService } from '../public-events/public-events.service.js';
import { PublicHomeController } from '../public-home/public-home.controller.js';
import { PublicHomeService } from '../public-home/public-home.service.js';
import {
  PublicCategoriesController,
  PublicContentController,
  PublicSearchController,
} from './public-content.controller.js';
import { PublicContentService } from './public-content.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [
    PublicContentController,
    PublicCategoriesController,
    PublicSearchController,
    PublicEventsController,
    PublicHomeController,
  ],
  providers: [PublicContentService, PublicEventsService, PublicHomeService],
})
export class PublicContentModule {}
