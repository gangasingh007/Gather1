import { Queue } from 'bullmq';
import { createBullRedisConnection } from '../config/redis.js';

export interface HoldExpiryJobData {
  holdId: string;
  eventId: string;
}

export interface EmailJobData {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface WaitlistCascadeJobData {
  eventId: string;
  tierId?: string;
  previousEntryId?: string;
}

export interface BulkEventRefundJobData {
  eventId: string;
  actorId: string;
}

let holdExpiryQueue: Queue<HoldExpiryJobData> | null = null;
let emailQueue: Queue<EmailJobData> | null = null;
let waitlistQueue: Queue<WaitlistCascadeJobData> | null = null;
let refundQueue: Queue<BulkEventRefundJobData> | null = null;

function isTestEnv(): boolean {
  return process.env.NODE_ENV === 'test' && process.env.ENABLE_QUEUES_IN_TEST !== 'true';
}

export function getHoldExpiryQueue(): Queue<HoldExpiryJobData> | null {
  if (isTestEnv()) return null;
  if (!holdExpiryQueue) {
    holdExpiryQueue = new Queue<HoldExpiryJobData>('hold-expiry', {
      connection: createBullRedisConnection(),
    });
  }
  return holdExpiryQueue;
}

export function getEmailQueue(): Queue<EmailJobData> | null {
  if (isTestEnv()) return null;
  if (!emailQueue) {
    emailQueue = new Queue<EmailJobData>('email', {
      connection: createBullRedisConnection(),
    });
  }
  return emailQueue;
}

export function getWaitlistQueue(): Queue<WaitlistCascadeJobData> | null {
  if (isTestEnv()) return null;
  if (!waitlistQueue) {
    waitlistQueue = new Queue<WaitlistCascadeJobData>('waitlist-cascade', {
      connection: createBullRedisConnection(),
    });
  }
  return waitlistQueue;
}

export function getBulkRefundQueue(): Queue<BulkEventRefundJobData> | null {
  if (isTestEnv()) return null;
  if (!refundQueue) {
    refundQueue = new Queue<BulkEventRefundJobData>('bulk-event-refund', {
      connection: createBullRedisConnection(),
    });
  }
  return refundQueue;
}

export async function scheduleHoldExpiry(holdId: string, eventId: string, delayMs: number): Promise<void> {
  const queue = getHoldExpiryQueue();
  if (!queue) return;
  await queue.add(
    'expire-hold',
    { holdId, eventId },
    {
      jobId: `hold:${holdId}`,
      delay: Math.max(1000, delayMs),
      removeOnComplete: true,
      removeOnFail: 25,
    },
  );
}

export async function cancelScheduledHoldExpiry(holdId: string): Promise<void> {
  const queue = getHoldExpiryQueue();
  if (!queue) return;
  const job = await queue.getJob(`hold:${holdId}`);
  if (job) {
    await job.remove().catch(() => {});
  }
}

export async function enqueueEmail(data: EmailJobData): Promise<void> {
  const queue = getEmailQueue();
  if (!queue) return;
  await queue.add('send-email', data, {
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: true,
    removeOnFail: 50,
  });
}

export async function enqueueWaitlistCascade(data: WaitlistCascadeJobData, delayMs = 0): Promise<void> {
  const queue = getWaitlistQueue();
  if (!queue) return;
  await queue.add('cascade', data, {
    delay: delayMs,
    removeOnComplete: true,
    removeOnFail: 25,
  });
}

export async function enqueueBulkEventRefund(data: BulkEventRefundJobData): Promise<void> {
  const queue = getBulkRefundQueue();
  if (!queue) return;
  await queue.add('refund-event', data, {
    jobId: `event-cancel:${data.eventId}`,
    removeOnComplete: true,
    removeOnFail: 25,
  });
}

export async function closeQueues(): Promise<void> {
  await Promise.all([
    holdExpiryQueue?.close(),
    emailQueue?.close(),
    waitlistQueue?.close(),
    refundQueue?.close(),
  ]);
  holdExpiryQueue = null;
  emailQueue = null;
  waitlistQueue = null;
  refundQueue = null;
}
