import { Catch, HttpException } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import type { Logger } from 'pino';

const errors: Record<number, readonly [string, string]> = {
  400: ['BAD_REQUEST', 'The request is invalid.'],
  401: ['UNAUTHORIZED', 'A valid access token is required.'],
  403: ['FORBIDDEN', 'Access is forbidden.'],
  404: ['NOT_FOUND', 'The requested resource was not found.'],
  409: ['CONFLICT', 'The request conflicts with the current state.'],
  413: ['PAYLOAD_TOO_LARGE', 'The request body exceeds the permitted size.'],
  415: ['UNSUPPORTED_MEDIA_TYPE', 'The request media type is unsupported.'],
  422: ['UNPROCESSABLE_ENTITY', 'The request failed domain validation.'],
  429: ['TOO_MANY_REQUESTS', 'Too many requests.'],
  500: ['INTERNAL_ERROR', 'An unexpected error occurred.'],
  503: ['SERVICE_UNAVAILABLE', 'A required dependency is unavailable.'],
};

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  constructor(private readonly logger: Logger) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    if (response.headersSent) return;

    const status = this.statusOf(exception);
    const [code, message] = errors[status] ?? [
      'HTTP_ERROR',
      'The request could not be completed.',
    ];
    const requestId = String(response.getHeader('X-Request-Id') ?? '');

    if (status >= 500)
      this.logger.warn({ requestId, status, code }, 'request failed');

    response.status(status).json({ error: { code, message, requestId } });
  }

  private statusOf(exception: unknown): number {
    if (exception instanceof HttpException) return exception.getStatus();
    if (exception instanceof Error && 'type' in exception) {
      if (exception.type === 'entity.too.large') return 413;
      if (
        exception.type === 'encoding.unsupported' ||
        exception.type === 'charset.unsupported'
      )
        return 415;
      if (
        exception.type === 'entity.parse.failed' ||
        exception.type === 'request.size.invalid'
      )
        return 400;
    }
    return 500;
  }
}
