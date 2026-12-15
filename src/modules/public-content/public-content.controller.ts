import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ContentArchiveQuery,
  ContentQuery,
  ContentTypeQuery,
  ContentScopeQuery,
  PublicSlugParams,
  SearchQuery,
} from './public-content.dto.js';
import { PublicContentService } from './public-content.service.js';

@ApiTags('public content')
@Controller('content')
export class PublicContentController {
  constructor(private readonly content: PublicContentService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List published content, newest first' })
  list(@Query() query: ContentQuery) {
    return this.content.list(query);
  }

  @Get('featured')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List published content marked as featured' })
  featured(@Query() query: ContentQuery) {
    return this.content.list(query, true);
  }

  @Get('latest')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'List the latest published content for feed and homepage consumers',
  })
  latest(@Query() query: ContentQuery) {
    return this.content.latest(query);
  }

  @Get('archive')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Count published content by local calendar date' })
  archive(@Query() query: ContentArchiveQuery) {
    return this.content.archive(query);
  }

  @Get(':slug')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Read published content and up to four related items in its category',
  })
  detail(@Param() { slug }: PublicSlugParams) {
    return this.content.detail(slug);
  }
}

@ApiTags('public content')
@Controller('categories')
export class PublicCategoriesController {
  constructor(private readonly content: PublicContentService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'List active categories with published content counts',
  })
  categories(@Query() query: ContentScopeQuery) {
    return this.content.categories(query);
  }

  @Get(':slug/content')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List published content in an active category' })
  categoryContent(
    @Param() { slug }: PublicSlugParams,
    @Query() query: ContentTypeQuery,
  ) {
    return this.content.listByCategory(slug, query);
  }
}

@ApiTags('public content')
@Controller('search')
export class PublicSearchController {
  constructor(private readonly content: PublicContentService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Search published titles, summaries and supported text blocks',
  })
  search(@Query() query: SearchQuery) {
    return this.content.search(query);
  }
}
