import { NextRequest } from 'next/server';
import { adminController } from '@/src/backend/modules/admin/admin.controller';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return adminController.forceLogoutUser(req, id);
}
