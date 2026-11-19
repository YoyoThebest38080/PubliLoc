import { NextRequest } from 'next/server';
import { invoicesController } from '@/src/backend/modules/invoices/invoices.controller';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return invoicesController.getInvoices(req);
}

export async function POST(req: NextRequest) {
  return invoicesController.createInvoice(req);
}
