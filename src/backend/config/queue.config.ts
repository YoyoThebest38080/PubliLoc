import { env } from './env.config';

export interface QueueConfig {
  enabled: boolean;
  concurrency: number;
}

export function getQueueConfig(): QueueConfig {
  return {
    enabled: env.QUEUE_ENABLED,
    concurrency: env.QUEUE_CONCURRENCY,
  };
}
