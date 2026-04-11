import snippetService from "../_lib/snippetService.cjs";

const { deleteSnippet, getSnippet, updateSnippet } = snippetService;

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
  const { id } = req.query;

  if (req.method === "GET") {
    try {
      const snippet = await getSnippet(id);

      if (!snippet) {
        return sendJson(res, 404, {
          success: false,
          error: "Snippet not found",
        });
      }

      return sendJson(res, 200, { success: true, data: snippet });
    } catch (error) {
      console.error("Error fetching snippet:", error);
      const publicError = getPublicError(
        error,
        "Server error while fetching snippet"
      );

      return sendJson(res, publicError.statusCode, {
        success: false,
        error: publicError.message,
      });
    }
  }

  if (req.method === "PUT") {
    try {
      const snippet = await updateSnippet(id, req.body);

      if (!snippet) {
        return sendJson(res, 404, {
          success: false,
          error: "Snippet not found",
        });
      }

      return sendJson(res, 200, { success: true, data: snippet });
    } catch (error) {
      console.error("Error updating snippet:", error);
      const publicError = getPublicError(
        error,
        "Server error while updating snippet"
      );

      return sendJson(res, publicError.statusCode, {
        success: false,
        error: publicError.message,
      });
    }
  }

  if (req.method === "DELETE") {
    try {
      const snippet = await deleteSnippet(id);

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
      const publicError = getPublicError(
        error,
        "Server error while deleting snippet"
      );

      return sendJson(res, publicError.statusCode, {
        success: false,
        error: publicError.message,
      });
    }
  }

  res.setHeader("Allow", "GET, PUT, DELETE");
  return sendJson(res, 405, {
    success: false,
    error: `Method ${req.method} not allowed`,
  });
}
