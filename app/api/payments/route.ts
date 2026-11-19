import { NextRequest } from 'next/server';
import { paymentsController } from '@/src/backend/modules/payments/payments.controller';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return paymentsController.getPayments(req);
}

export async function POST(req: NextRequest) {
  return paymentsController.createPayment(req);
}
