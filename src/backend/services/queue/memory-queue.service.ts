import { IQueueService, Job, JobOptions } from './queue.interface';
import { logger } from '../../utils/logger';

export class InProcessQueueService implements IQueueService {
  private handlers = new Map<string, (data: unknown) => Promise<void>>();
  private jobs = new Map<string, Job>();

  async enqueue<T>(jobName: string, data: T, options?: JobOptions): Promise<string> {
    const id = crypto.randomUUID();
    const job: Job<T> = {
      id,
      name: jobName,
      data,
      createdAt: new Date(),
      status: 'pending',
    };

    this.jobs.set(id, job as Job);

    logger.debug(`Enqueued background job: ${jobName}`, {
      context: 'QueueService',
      meta: { jobId: id, options },
    });

    // Process asynchronously with optional delay
    const delay = options?.delayMs ?? 0;
    setTimeout(() => {
      void this.executeJob(id);
    }, delay);

    return id;
  }

  process<T>(jobName: string, handler: (data: T) => Promise<void>): void {
    this.handlers.set(jobName, handler as (data: unknown) => Promise<void>);
    logger.info(`Registered background worker for job: ${jobName}`, { context: 'QueueService' });
  }

  private async executeJob(jobId: string): Promise<void> {
    const job = this.jobs.get(jobId);
    if (!job) return;

    const handler = this.handlers.get(job.name);
    if (!handler) {
      logger.warn(`No handler registered for background job: ${job.name}`, {
        context: 'QueueService',
      });
      job.status = 'failed';
      return;
    }

    job.status = 'processing';
    try {
      await handler(job.data);
      job.status = 'completed';
      logger.debug(`Background job completed: ${job.name}`, {
        context: 'QueueService',
        meta: { jobId },
      });
    } catch (err: unknown) {
      job.status = 'failed';
      logger.error(`Background job failed: ${job.name}`, {
        context: 'QueueService',
        meta: { jobId },
        error: err instanceof Error ? err : new Error(String(err)),
      });
    }
  }
}

export const defaultQueueService: IQueueService = new InProcessQueueService();
