const mongoose = require('mongoose');
const env = require('./env');

let supportsTransactions = false;
let memoryServer = null;
let usingInMemoryDb = false;

async function detectTransactionSupport() {
  try {
    const admin = mongoose.connection.db.admin();
    const status = await admin.command({ hello: 1 });
    supportsTransactions = Boolean(status.setName || status.msg === 'isdbgrid');
  } catch {
    supportsTransactions = false;
  }
  return supportsTransactions;
}

async function startInMemoryMongo() {
  const { MongoMemoryServer } = require('mongodb-memory-server');
  memoryServer = await MongoMemoryServer.create();
  usingInMemoryDb = true;
  return memoryServer.getUri();
}

async function connectDatabase() {
  mongoose.set('strictQuery', true);

  let targetUri = env.mongoUri;
  if (env.useInMemoryDb) {
    targetUri = await startInMemoryMongo();
  }

  try {
    await mongoose.connect(targetUri, {
      serverSelectionTimeoutMS: env.useInMemoryDb ? 10000 : 3000,
    });
  } catch (err) {
    const isLocalDefault =
      !env.useInMemoryDb &&
      env.nodeEnv === 'development' &&
      /^mongodb:\/\/(127\.0\.0\.1|localhost):27017/i.test(env.mongoUri);

    if (!isLocalDefault) {
      throw err;
    }

    console.warn(
      '[db] Local MongoDB not reachable at 127.0.0.1:27017 — starting in-memory MongoDB for local dev...'
    );
    targetUri = await startInMemoryMongo();
    await mongoose.connect(targetUri);
  }

  await detectTransactionSupport();
  console.log(
    `[db] Connected to ${usingInMemoryDb ? 'in-memory MongoDB (demo mode)' : 'MongoDB'} (${
      supportsTransactions ? 'transactions enabled' : 'standalone mode: atomic conditional locks active'
    })`
  );
  return { usingInMemoryDb };
}

async function disconnectDatabase() {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
    usingInMemoryDb = false;
  }
}

/**
 * Runs an operation inside a MongoDB transaction when connected to a replica set
 * or mongos. On standalone MongoDB, runs with session = null so atomic conditional
 * findOneAndUpdate guards and compensating rollbacks remain in full effect.
 */
async function runWithOptionalTransaction(operation) {
  if (!supportsTransactions) {
    return operation(null);
  }

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await operation(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

module.exports = {
  connectDatabase,
  disconnectDatabase,
  runWithOptionalTransaction,
  hasTransactionSupport: () => supportsTransactions,
  isUsingInMemoryDb: () => usingInMemoryDb,
};
