import { NextRequest } from 'next/server';
import { equipmentController } from '@/src/backend/modules/equipment/equipment.controller';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string; maintenanceId: string }> };

export async function POST(req: NextRequest, context: Context) {
  return equipmentController.closeMaintenance(req, context);
}
