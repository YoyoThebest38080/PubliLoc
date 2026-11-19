import { NextRequest } from 'next/server';
import { authController } from '@/src/backend/modules/auth/auth.controller';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return authController.getMfaStatus(req);
}
