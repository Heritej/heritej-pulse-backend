import { ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { json, urlencoded } from 'express';
import helmet from 'helmet';
import pino from 'pino';
import { ApiExceptionFilter } from './common/http/api-exception.filter.js';
import { ApiResponseInterceptor } from './common/http/api-response.interceptor.js';
import { requestContext } from './common/http/request-context.js';
import { ENVIRONMENT } from './config/environment.js';
import type { Environment } from './config/environment.js';

export const appLogger = pino({
  name: 'heritej-pulse',
  level: process.env.NODE_ENV === 'test' ? 'silent' : 'info',
});

export function configureApp(app: INestApplication): Environment {
  const environment = app.get<Environment>(ENVIRONMENT);
  app.use(requestContext(appLogger));
  app.use(
    helmet(
      environment.nodeEnv === 'production'
        ? {}
        : {
            strictTransportSecurity: false,
            contentSecurityPolicy: {
              directives: { 'upgrade-insecure-requests': null },
            },
          },
    ),
  );
  app.enableCors({
    origin: environment.frontendOrigins,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'If-Match',
      'Idempotency-Key',
    ],
    exposedHeaders: ['X-Request-Id'],
  });
  app.use(json({ limit: '100kb' }));
  app.use(urlencoded({ extended: false, limit: '100kb', parameterLimit: 100 }));

  app.setGlobalPrefix(environment.apiPrefix);
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
      disableErrorMessages: true,
    }),
  );
  app.useGlobalFilters(new ApiExceptionFilter(appLogger));
  app.useGlobalInterceptors(new ApiResponseInterceptor());

  if (environment.apiDocs) {
    const options = new DocumentBuilder()
      .setTitle('HeriTej Pulse API')
      .setVersion('1.0')
      .setDescription(
        'Public content, health, identity and staff administration endpoints.',
      )
      .addBearerAuth()
      .build();
    SwaggerModule.setup(
      'api/docs',
      app,
      () => SwaggerModule.createDocument(app, options),
      {
        jsonDocumentUrl: '/api/docs/openapi.json',
        raw: ['json'],
      },
    );
  }

  return environment;
}
