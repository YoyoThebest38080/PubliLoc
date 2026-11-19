import { NextRequest } from 'next/server';
import { equipmentController } from '@/src/backend/modules/equipment/equipment.controller';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, context: Context) {
  return equipmentController.getMaintenances(req, context);
}

export async function POST(req: NextRequest, context: Context) {
  return equipmentController.createMaintenance(req, context);
}
