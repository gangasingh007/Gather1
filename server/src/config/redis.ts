import { Redis, type RedisOptions } from 'ioredis';
import { env } from './env.js';

let sharedRedis: Redis | null = null;

function buildRedisOptions(extra: Partial<RedisOptions>): RedisOptions {
  if (env.REDIS_URL && /^rediss?:\/\/.+/.test(env.REDIS_URL)) {
    const parsed = new URL(env.REDIS_URL);
    return {
      host: parsed.hostname,
      port: parsed.port ? Number(parsed.port) : 6379,
      username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
      password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
      ...(parsed.protocol === 'rediss:' ? { tls: {} } : {}),
      ...extra,
    };
  }

  return {
    host: env.REDIS_HOST,
    port: env.REDIS_PORT,
    ...(env.REDIS_USERNAME ? { username: env.REDIS_USERNAME } : {}),
    ...(env.REDIS_PASSWORD ? { password: env.REDIS_PASSWORD } : {}),
    ...(env.REDIS_TLS ? { tls: {} } : {}),
    ...extra,
  };
}

function attachErrorHandler(client: Redis, label: string): Redis {
  client.on('error', (err) => {
    console.error(`[Redis:${label}]`, err.message);
  });
  return client;
}

export function getRedisClient(): Redis {
  if (!sharedRedis) {
    sharedRedis = attachErrorHandler(
      new Redis(
        buildRedisOptions({
          maxRetriesPerRequest: 3,
          enableReadyCheck: true,
        }),
      ),
      'shared',
    );
  }
  return sharedRedis;
}

/**
 * BullMQ requires `maxRetriesPerRequest: null` on blocking/worker Redis connections.
 */
export function createBullRedisConnection(): Redis {
  return attachErrorHandler(
    new Redis(
      buildRedisOptions({
        maxRetriesPerRequest: null,
      }),
    ),
    'bullmq',
  );
}

export function createPubSubClient(): Redis {
  return attachErrorHandler(
    new Redis(
      buildRedisOptions({
        maxRetriesPerRequest: null,
      }),
    ),
    'pubsub',
  );
}

export async function closeRedisClient(): Promise<void> {
  if (sharedRedis) {
    await sharedRedis.quit();
    sharedRedis = null;
  }
}
