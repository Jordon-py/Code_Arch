import mongoose from "mongoose";

const globalMongoose = globalThis.__codeArchMongoose ?? {
  connection: null,
  promise: null,
};

globalThis.__codeArchMongoose = globalMongoose;

export async function connectToDatabase() {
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
