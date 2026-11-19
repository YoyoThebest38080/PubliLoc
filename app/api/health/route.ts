import { NextRequest } from 'next/server';
import { healthController } from '@/src/backend/modules/health/health.controller';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return healthController.getHealth(req);
}
