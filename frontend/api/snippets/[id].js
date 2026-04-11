import mongoose from "mongoose";

import { connectToDatabase } from "../_lib/db.js";
import { Snippet } from "../_lib/snippetModel.js";

function sendJson(res, statusCode, payload) {
  res.status(statusCode).json(payload);
}

export default async function handler(req, res) {
  const { id } = req.query;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return sendJson(res, 400, {
      success: false,
      error: "Invalid snippet ID",
    });
  }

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
      const snippet = await Snippet.findById(id).lean();

      if (!snippet) {
        return sendJson(res, 404, {
          success: false,
          error: "Snippet not found",
        });
      }

      return sendJson(res, 200, { success: true, data: snippet });
    } catch (error) {
      console.error("Error fetching snippet:", error);
      return sendJson(res, 500, {
        success: false,
        error: "Server error while fetching snippet",
      });
    }
  }

  if (req.method === "PUT") {
    try {
      const snippet = await Snippet.findByIdAndUpdate(id, req.body, {
        new: true,
        runValidators: true,
      }).lean();

      if (!snippet) {
        return sendJson(res, 404, {
          success: false,
          error: "Snippet not found",
        });
      }

      return sendJson(res, 200, { success: true, data: snippet });
    } catch (error) {
      console.error("Error updating snippet:", error);
      return sendJson(res, 400, {
        success: false,
        error: error.message,
      });
    }
  }

  if (req.method === "DELETE") {
    try {
      const snippet = await Snippet.findByIdAndDelete(id).lean();

      if (!snippet) {
        return sendJson(res, 404, {
          success: false,
          error: "Snippet not found",
        });
      }

      return sendJson(res, 200, {
        success: true,
        message: "Snippet deleted.",
      });
    } catch (error) {
      console.error("Error deleting snippet:", error);
      return sendJson(res, 500, {
        success: false,
        error: "Server error while deleting snippet",
      });
    }
  }

  res.setHeader("Allow", "GET, PUT, DELETE");
  return sendJson(res, 405, {
    success: false,
    error: `Method ${req.method} not allowed`,
  });
}
