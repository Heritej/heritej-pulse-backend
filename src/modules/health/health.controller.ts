import {
  Controller,
  Get,
  Header,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { DatabaseService } from '../../database/database.service.js';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly database: DatabaseService) {}

  @Get('live')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({
    description: 'HTTP process is running',
    example: { data: { status: 'ok' } },
  })
  live() {
    return { status: 'ok' };
  }

  @Get('ready')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({
    description: 'Database probe passed',
    example: { data: { status: 'ready', database: 'ready' } },
  })
  @ApiServiceUnavailableResponse({
    description: 'Database is not configured or probe failed',
    example: {
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'A required dependency is unavailable.',
        requestId: 'request-id',
      },
    },
  })
  async ready() {
    if ((await this.database.probe()) !== 'ready')
      throw new ServiceUnavailableException();
    return { status: 'ready', database: 'ready' };
  }
}
