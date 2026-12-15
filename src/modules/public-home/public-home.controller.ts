import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { rejectQuery } from '../public-content/public-query.js';
import { PublicHomeService } from './public-home.service.js';

@ApiTags('public homepage')
@Controller('home')
export class PublicHomeController {
  constructor(private readonly home: PublicHomeService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Compose the public homepage from published content and events',
  })
  read(@Query() query: Record<string, unknown>) {
    rejectQuery(query);
    return this.home.read();
  }
}
