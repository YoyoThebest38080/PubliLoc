import { NextRequest } from 'next/server';
import { adminController } from '@/src/backend/modules/admin/admin.controller';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return adminController.getUsers(req);
}

export async function POST(req: NextRequest) {
  return adminController.createUser(req);
}
