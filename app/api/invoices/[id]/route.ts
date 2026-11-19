import { NextRequest } from 'next/server';
import { invoicesController } from '@/src/backend/modules/invoices/invoices.controller';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, context: Context) {
  return invoicesController.getInvoiceById(req, context);
}

export async function PATCH(req: NextRequest, context: Context) {
  return invoicesController.patchInvoice(req, context);
}
