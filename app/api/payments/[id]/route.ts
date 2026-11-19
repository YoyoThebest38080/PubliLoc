import { NextRequest } from 'next/server';
import { paymentsController } from '@/src/backend/modules/payments/payments.controller';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, context: Context) {
  return paymentsController.getPaymentById(req, context);
}
