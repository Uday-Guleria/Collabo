import { config } from './config/env.js'; // must stay first: loads server/.env
import mongoose from 'mongoose';
import { connectDB } from './config/db.js';
import { createServer } from './bootstrap.js';
import { seedInitialData } from './utils/seedData.js';
import { flushAll } from './services/boardService.js';

const { server, io } = createServer();

try {
  await connectDB();
  if (config.seedDemo) await seedInitialData();
} catch (err) {
  console.error(`\n${err.message}\n`);
  process.exit(1);
}

server.listen(config.port, () => {
  console.log(`Collabo server listening on port ${config.port} (${config.env})`);
});

process.on('unhandledRejection', (reason) => console.error('[unhandledRejection]', reason));

// Save any unsaved board changes before the process exits.
let shuttingDown = false;
const shutdown = async (signal) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, saving boards and shutting down...`);
  setTimeout(() => process.exit(1), 10000).unref(); // never hang on a stuck connection
  try {
    await flushAll();
    io.close();
    await mongoose.disconnect();
  } finally {
    process.exit(0);
  }
};
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
