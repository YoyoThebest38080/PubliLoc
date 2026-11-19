import { NextRequest } from 'next/server';
import { adminController } from '@/src/backend/modules/admin/admin.controller';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  return adminController.resetUserMfa(req, id);
}
