const env = require('./config/env');
const { connectDatabase, disconnectDatabase } = require('./config/db');
const createApp = require('./app');

async function startServer() {
  await connectDatabase();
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
  console.error('[server] Fatal startup error:', err.message);
  process.exit(1);
});
