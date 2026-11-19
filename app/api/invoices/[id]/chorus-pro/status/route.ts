import { NextRequest } from 'next/server';
import { chorusProController } from '@/src/backend/modules/chorus-pro/chorus-pro.controller';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return chorusProController.getStatus(req, context);
}
