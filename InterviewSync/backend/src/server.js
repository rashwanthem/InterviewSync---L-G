const env = require('./config/env');
const { connectDatabase, disconnectDatabase } = require('./config/db');
const createApp = require('./app');
const { seedDatabase } = require('./scripts/seed');
const User = require('./models/User');

async function startServer() {
  const { usingInMemoryDb } = await connectDatabase();

  if (usingInMemoryDb) {
    const existingUsers = await User.countDocuments();
    if (existingUsers === 0) {
      await seedDatabase({ manageConnection: false });
    }
  }

  const app = createApp();

  const server = app.listen(env.port, () => {
    console.log(`[server] InterviewSync API listening on http://localhost:${env.port}`);
  });

  const shutdown = async (signal) => {
    console.log(`[server] Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err) => {
  console.error('[server] Fatal startup error:', err);
  process.exit(1);
});
