import { NextRequest, NextResponse } from 'next/server';

export const CORRELATION_HEADER = 'x-correlation-id';

/**
 * Extracts or generates a correlation ID from an incoming request.
 */
export function getOrCreateCorrelationId(req?: Request | NextRequest): string {
  if (!req) return crypto.randomUUID();
  const existing = req.headers.get(CORRELATION_HEADER) || req.headers.get('x-request-id');
  if (existing && existing.trim().length > 0) {
    return existing.trim();
  }
  return crypto.randomUUID();
}

/**
 * Attaches the correlation ID header to a NextResponse.
 */
export function withCorrelationHeader<T>(
  response: NextResponse<T>,
  correlationId: string,
): NextResponse<T> {
  response.headers.set(CORRELATION_HEADER, correlationId);
  return response;
}
