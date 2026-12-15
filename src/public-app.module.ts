import { Inject, Module } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { ConfigModule } from './config/config.module.js';
import { ENVIRONMENT, EnvironmentError } from './config/environment.js';
import type { Environment } from './config/environment.js';
import { DatabaseModule } from './database/database.module.js';
import { DatabaseService } from './database/database.service.js';
import { HealthModule } from './modules/health/health.module.js';
import { PublicContentModule } from './modules/public-content/public-content.module.js';

@Module({
  imports: [ConfigModule, DatabaseModule, HealthModule, PublicContentModule],
})
export class PublicAppModule implements OnModuleInit {
  constructor(
    @Inject(ENVIRONMENT) private readonly environment: Environment,
    private readonly database: DatabaseService,
  ) {}

  async onModuleInit() {
    if (this.environment.runtimeMode !== 'public')
      throw new EnvironmentError(
        'Public application requires public runtime mode.',
      );
    await this.database.verifyPublicRuntime();
  }
}
