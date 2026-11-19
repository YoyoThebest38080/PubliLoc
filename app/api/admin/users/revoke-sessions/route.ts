import { NextRequest } from 'next/server';
import { adminController } from '@/src/backend/modules/admin/admin.controller';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  return adminController.forceLogoutUser(req);
}
