const mongoose = require('mongoose');
const env = require('./env');

let supportsTransactions = false;
let listenersAttached = false;

function attachConnectionListeners() {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on('connected', () => {
    console.log('[db] Mongoose connection established');
  });

  mongoose.connection.on('error', (err) => {
    console.error('[db] Mongoose connection error:', err.message);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[db] Mongoose disconnected');
  });
}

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

/**
 * Connects to MongoDB with startup validation and fail-fast error handling.
 * Never falls back silently to an in-memory mock database.
 */
async function connectDatabase() {
  if (!env.mongoUri || !/^mongodb(\+srv)?:\/\/.+/i.test(env.mongoUri)) {
    throw new Error(
      'Invalid or missing MONGODB_URI. Set a valid mongodb:// or mongodb+srv:// connection string in backend/.env.'
    );
  }

  attachConnectionListeners();
  mongoose.set('strictQuery', true);

  try {
    await mongoose.connect(env.mongoUri, {
      serverSelectionTimeoutMS: 10000,
    });
  } catch (err) {
    throw new Error(
      `Failed to connect to MongoDB at startup (${err.message}). Verify MONGODB_URI in backend/.env and network/Atlas IP access.`
    );
  }

  await detectTransactionSupport();
  console.log(
    `[db] Connected to MongoDB (${
      supportsTransactions ? 'transactions enabled' : 'standalone mode: atomic conditional locks active'
    })`
  );
}

async function disconnectDatabase() {
  await mongoose.disconnect();
}

/**
 * Runs an operation inside a MongoDB transaction when connected to a replica set
 * or mongos (e.g., MongoDB Atlas). On standalone MongoDB, runs with session = null
 * so atomic conditional findOneAndUpdate guards and compensating rollbacks remain active.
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
};
