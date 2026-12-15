import { Global, Module } from '@nestjs/common';
import { ENVIRONMENT, validateEnvironment } from './environment.js';

@Global()
@Module({
  providers: [
    {
      provide: ENVIRONMENT,
      useFactory: () => validateEnvironment(process.env),
    },
  ],
  exports: [ENVIRONMENT],
})
export class ConfigModule {}
