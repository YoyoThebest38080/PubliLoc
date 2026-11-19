import { NextRequest } from 'next/server';
import { chorusProController } from '@/src/backend/modules/chorus-pro/chorus-pro.controller';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return chorusProController.transmitInvoice(req, context);
}
