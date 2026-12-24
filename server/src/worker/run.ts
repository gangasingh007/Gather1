import { connectDb, disconnectDb } from '../config/db.js';
import { startWorkers } from './index.js';

async function main() {
  await connectDb();
  console.log('[Worker] Connected to MongoDB. Starting BullMQ workers...');
  const workers = startWorkers();

  const shutdown = async () => {
    console.log('[Worker] Shutting down...');
    await workers.close();
    await disconnectDb();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[Worker] Fatal startup error:', err);
  process.exit(1);
});
