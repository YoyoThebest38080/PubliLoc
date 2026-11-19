import { NextRequest } from 'next/server';
import { technicalTasksController } from '@/src/backend/modules/technical-tasks/technical-tasks.controller';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, context: Context) {
  return technicalTasksController.getTaskById(req, context);
}

export async function PATCH(req: NextRequest, context: Context) {
  return technicalTasksController.updateTask(req, context);
}

export async function DELETE(req: NextRequest, context: Context) {
  return technicalTasksController.deleteTask(req, context);
}
