import snippetService from "../_lib/snippetService.cjs";

const { createSnippet, listSnippets } = snippetService;

function sendJson(res, statusCode, payload) {
  res.status(statusCode).json(payload);
}

function getPublicError(error, fallbackMessage) {
  if (error.message === "Missing MONGO_URI environment variable") {
    return {
      statusCode: 500,
      message: "Database connection failed",
    };
  }

  return {
    statusCode: error.statusCode || 500,
    message: error.message || fallbackMessage,
  };
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    try {
      const snippets = await listSnippets();

      return sendJson(res, 200, {
        success: true,
        count: snippets.length,
        data: snippets,
      });
    } catch (error) {
      console.error("Error fetching snippets:", error);
      const publicError = getPublicError(
        error,
        "Server error while fetching snippets"
      );

      return sendJson(res, publicError.statusCode, {
        success: false,
        error: publicError.message,
      });
    }
  }

  if (req.method === "POST") {
    try {
      const snippet = await createSnippet(req.body);
      return sendJson(res, 201, { success: true, data: snippet });
    } catch (error) {
      if (error.name === "ValidationError") {
        return sendJson(res, 400, { success: false, error: error.message });
      }

      console.error("Error creating snippet:", error);
      const publicError = getPublicError(
        error,
        "Server error while creating snippet"
      );

      return sendJson(res, 500, {
        success: false,
        error: publicError.message,
      });
    }
  }

  res.setHeader("Allow", "GET, POST");
  return sendJson(res, 405, {
    success: false,
    error: `Method ${req.method} not allowed`,
  });
}
