import { NextRequest, NextResponse } from 'next/server';
import { HealthService, healthService } from './health.service';
import {
  getOrCreateCorrelationId,
  withCorrelationHeader,
} from '../../middlewares/correlation.middleware';
import { handleControllerError } from '../../middlewares/error.middleware';
import { checkRateLimit } from '../../middlewares/rate-limit.middleware';

export class HealthController {
  constructor(private service: HealthService = healthService) {}

  async getHealth(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      // Optional rate limiting check based on IP / forwarded-for
      const clientIp = req.headers.get('x-forwarded-for') || '127.0.0.1';
      checkRateLimit(clientIp);

      const healthData = await this.service.checkHealth(correlationId);

      const response = NextResponse.json(
        {
          success: true,
          data: healthData,
        },
        {
          status: healthData.status === 'unhealthy' ? 503 : 200,
        },
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'HealthController');
    }
  }
}

export const healthController = new HealthController();
