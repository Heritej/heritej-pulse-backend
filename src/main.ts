import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { PublicAppModule } from './public-app.module.js';
import { configureApp, appLogger } from './configure-app.js';
import { EnvironmentError, validateEnvironment } from './config/environment.js';

async function bootstrap() {
  const { runtimeMode } = validateEnvironment(process.env);
  const rootModule = runtimeMode === 'public' ? PublicAppModule : AppModule;
  const app = await NestFactory.create(rootModule, {
    abortOnError: false,
    logger: false,
    bodyParser: false,
  });
  try {
    const environment = configureApp(app);
    if (process.env.VERCEL !== '1') app.enableShutdownHooks();
    await app.listen(environment.port);
    appLogger.info({ port: environment.port }, 'HTTP application started');
  } catch (error) {
    await app.close().catch(() => undefined);
    throw error;
  }
}

void bootstrap().catch((error: unknown) => {
  appLogger.fatal(
    {
      reason:
        error instanceof EnvironmentError
          ? error.message
          : 'Application initialization failed.',
    },
    'startup failed',
  );
  process.exitCode = 1;
});
