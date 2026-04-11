const mongoose = require("mongoose");

const { connectToDatabase } = require("./db.cjs");
const { Snippet } = require("./snippetModel.cjs");

async function listSnippets() {
  await connectToDatabase();
  return Snippet.find().sort({ createdAt: -1 }).lean();
}

async function createSnippet(payload) {
  await connectToDatabase();
  return Snippet.create(payload);
}

async function getSnippet(id) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    const error = new Error("Invalid snippet ID");
    error.statusCode = 400;
    throw error;
  }

  await connectToDatabase();
  return Snippet.findById(id).lean();
}

async function updateSnippet(id, payload) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    const error = new Error("Invalid snippet ID");
    error.statusCode = 400;
    throw error;
  }

  await connectToDatabase();
  return Snippet.findByIdAndUpdate(id, payload, {
    new: true,
    runValidators: true,
  }).lean();
}

async function deleteSnippet(id) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    const error = new Error("Invalid snippet ID");
    error.statusCode = 400;
    throw error;
  }

  await connectToDatabase();
  return Snippet.findByIdAndDelete(id).lean();
}

module.exports = {
  connectToDatabase,
  createSnippet,
  deleteSnippet,
  getSnippet,
  listSnippets,
  updateSnippet,
};
