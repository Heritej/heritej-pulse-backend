import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { PublicSlugParams } from '../public-content/public-content.dto.js';
import { rejectQuery } from '../public-content/public-query.js';
import {
  EventCalendarQuery,
  EventMetadataQuery,
  PagedEventQuery,
} from './public-events.dto.js';
import { PublicEventsService } from './public-events.service.js';

@ApiTags('public events')
@Controller('events')
export class PublicEventsController {
  constructor(private readonly events: PublicEventsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List and filter published events' })
  list(@Query() query: PagedEventQuery) {
    return this.events.list(query);
  }

  @Get('metadata')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List public event filter options' })
  metadata(@Query() query: EventMetadataQuery) {
    return this.events.metadata(query);
  }

  @Get('calendar')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Read public event previews by local calendar day' })
  calendar(@Query() query: EventCalendarQuery) {
    return this.events.calendar(query);
  }

  @Get(':slug')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Read one public event and its ordered sessions' })
  detail(
    @Param() { slug }: PublicSlugParams,
    @Query() query: Record<string, unknown>,
  ) {
    rejectQuery(query);
    return this.events.detail(slug);
  }
}
