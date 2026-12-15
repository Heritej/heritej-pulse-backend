import { Module } from '@nestjs/common';
import { ConfigModule } from './config/config.module.js';
import { IdentityModule } from './modules/identity/identity.module.js';
import { HealthModule } from './modules/health/health.module.js';

import { PublicContentModule } from './modules/public-content/public-content.module.js';

@Module({
  imports: [ConfigModule, IdentityModule, HealthModule, PublicContentModule],
})
export class AppModule {}
