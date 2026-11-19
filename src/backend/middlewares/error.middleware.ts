import { NextResponse } from 'next/server';
import { AppError } from '../errors/app-error';
import { HttpStatus } from '../errors/http-status';
import { logger } from '../utils/logger';
import { env, isProduction } from '../config/env.config';
import { withCorrelationHeader } from './correlation.middleware';

export interface StandardErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
    correlationId: string;
    timestamp: string;
  };
}

export function handleControllerError(
  error: unknown,
  correlationId: string,
  context = 'API',
): NextResponse<StandardErrorResponse> {
  let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
  let code = 'INTERNAL_ERROR';
  let message = 'An unexpected internal error occurred';
  let details: unknown = undefined;

  if (error instanceof AppError) {
    statusCode = error.statusCode;
    code = error.code;
    message = error.message;
    details = error.details;

    if (statusCode === HttpStatus.UNAUTHORIZED) {
      logger.info(`Authentication challenge: ${message}`, {
        correlationId,
        context,
        meta: { code, statusCode, details },
      });
    } else {
      logger.warn(`Operational error: ${message}`, {
        correlationId,
        context,
        meta: { code, statusCode, details },
      });
    }
  } else if (error instanceof Error) {
    // Log unexpected errors with full stack trace
    logger.error(`Unhandled system error: ${error.message}`, {
      correlationId,
      context,
      error,
    });

    if (!isProduction()) {
      message = error.message;
      details = { stack: error.stack };
    }
  } else {
    logger.error('Unknown throw caught in error middleware', {
      correlationId,
      context,
      meta: { raw: String(error) },
    });
  }

  const payload: StandardErrorResponse = {
    success: false,
    error: {
      code,
      message,
      details: details ?? undefined,
      correlationId,
      timestamp: new Date().toISOString(),
    },
  };

  const response = NextResponse.json(payload, { status: statusCode });
  return withCorrelationHeader(response, correlationId);
}
