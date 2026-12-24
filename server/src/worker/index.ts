import { Worker } from 'bullmq';
import { createBullRedisConnection } from '../config/redis.js';
import { sendEmailDirect } from '../services/email.service.js';
import { expireSingleHold } from '../services/hold.service.js';
import { processBulkEventRefunds } from '../services/payment.service.js';
import { processNextWaitlistOffer } from '../services/waitlist.service.js';
import type {
  BulkEventRefundJobData,
  EmailJobData,
  HoldExpiryJobData,
  WaitlistCascadeJobData,
} from './queues.js';

export function startWorkers() {
  const holdWorker = new Worker<HoldExpiryJobData>(
    'hold-expiry',
    async (job) => {
      await expireSingleHold(job.data.holdId);
    },
    { connection: createBullRedisConnection(), concurrency: 10 },
  );

  const emailWorker = new Worker<EmailJobData>(
    'email',
    async (job) => {
      await sendEmailDirect(job.data);
    },
    { connection: createBullRedisConnection(), concurrency: 5 },
  );

  const waitlistWorker = new Worker<WaitlistCascadeJobData>(
    'waitlist-cascade',
    async (job) => {
      await processNextWaitlistOffer(job.data.eventId);
    },
    { connection: createBullRedisConnection(), concurrency: 5 },
  );

  const refundWorker = new Worker<BulkEventRefundJobData>(
    'bulk-event-refund',
    async (job) => {
      await processBulkEventRefunds(job.data.eventId);
    },
    { connection: createBullRedisConnection(), concurrency: 2 },
  );

  for (const w of [holdWorker, emailWorker, waitlistWorker, refundWorker]) {
    w.on('failed', (job, err) => {
      console.error(`[Worker ${w.name}] Job ${job?.id} failed:`, err);
    });
  }

  return {
    async close() {
      await Promise.all([
        holdWorker.close(),
        emailWorker.close(),
        waitlistWorker.close(),
        refundWorker.close(),
      ]);
    },
  };
}
