import http from 'node:http';
import { createApp } from './app.js';
import { connectDb, disconnectDb } from './config/db.js';
import { env } from './config/env.js';
import { closeRedisClient } from './config/redis.js';
import { initSocketServer } from './socket/index.js';
import { startWorkers } from './worker/index.js';
import { closeQueues } from './worker/queues.js';

async function main() {
  await connectDb();

  const app = createApp();
  const server = http.createServer(app);
  initSocketServer(server, true);

  // In local dev, co-host BullMQ workers unless WORKER_EXTERNAL=true
  const workers = process.env.WORKER_EXTERNAL === 'true' ? null : startWorkers();

  server.listen(env.PORT, () => {
    console.log(`[API] Gather server listening on http://localhost:${env.PORT}`);
  });

  const shutdown = async () => {
    console.log('[API] Graceful shutdown initiated...');
    server.close();
    await workers?.close();
    await closeQueues();
    await closeRedisClient();
    await disconnectDb();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[API] Fatal error:', err);
  process.exit(1);
});
