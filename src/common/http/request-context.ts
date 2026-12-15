import { randomUUID } from 'node:crypto';
import type { Request, RequestHandler } from 'express';
import type { Logger } from 'pino';

export function requestContext(logger: Logger): RequestHandler {
  return (request, response, next) => {
    const id = randomUUID();
    const start = performance.now();
    response.setHeader('X-Request-Id', id);
    response.once('finish', () => {
      logger.info(
        {
          requestId: id,
          method: request.method,
          statusCode: response.statusCode,
          durationMs: Math.round(performance.now() - start),
        },
        'request completed',
      );
    });
    next();
  };
}

export interface AuthenticatedRequest extends Request {
  auth?: { userId: string };
}
