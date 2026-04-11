const mongoose = require("mongoose");

const globalMongoose = global.__codeArchMongoose ?? {
  connection: null,
  promise: null,
};

global.__codeArchMongoose = globalMongoose;

async function connectToDatabase() {
  const mongoUri = process.env.MONGO_URI;

  if (!mongoUri) {
    throw new Error("Missing MONGO_URI environment variable");
  }

  if (globalMongoose.connection) {
    return globalMongoose.connection;
  }

  if (!globalMongoose.promise) {
    globalMongoose.promise = mongoose
      .connect(mongoUri, {
        bufferCommands: false,
      })
      .then((mongooseInstance) => mongooseInstance.connection);
  }

  globalMongoose.connection = await globalMongoose.promise;
  return globalMongoose.connection;
}

module.exports = { connectToDatabase };
