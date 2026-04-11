import { connectToDatabase } from "../_lib/db.js";
import { Snippet } from "../_lib/snippetModel.js";

function sendJson(res, statusCode, payload) {
  res.status(statusCode).json(payload);
}

export default async function handler(req, res) {
  try {
    await connectToDatabase();
  } catch (error) {
    console.error("Database connection failed:", error);
    return sendJson(res, 500, {
      success: false,
      error: "Database connection failed",
    });
  }

  if (req.method === "GET") {
    try {
      const snippets = await Snippet.find().sort({ createdAt: -1 }).lean();

      return sendJson(res, 200, {
        success: true,
        count: snippets.length,
        data: snippets,
      });
    } catch (error) {
      console.error("Error fetching snippets:", error);
      return sendJson(res, 500, {
        success: false,
        error: "Server error in controller",
      });
    }
  }

  if (req.method === "POST") {
    try {
      const snippet = await Snippet.create(req.body);
      return sendJson(res, 201, { success: true, data: snippet });
    } catch (error) {
      if (error.name === "ValidationError") {
        return sendJson(res, 400, { success: false, error: error.message });
      }

      console.error("Error creating snippet:", error);
      return sendJson(res, 500, {
        success: false,
        error: "Server error while creating snippet",
      });
    }
  }

  res.setHeader("Allow", "GET, POST");
  return sendJson(res, 405, {
    success: false,
    error: `Method ${req.method} not allowed`,
  });
}
