// controllers/snippetsController.js
//
// Controller boilerplate for handling CRUD logic for snippets.
// -----------------------------------------------------------
// Each exported function matches a REST endpoint:
//
//   getAllSnippets    -> GET    /api/snippets
//   createSnippet     -> POST   /api/snippets
//   getSnippetById    -> GET    /api/snippets/:id
//   updateSnippet     -> PUT    /api/snippets/:id
//   deleteSnippet     -> DELETE /api/snippets/:id
//
// Each function:
//   - Receives Express req/res
//   - Calls the canonical snippet service in `frontend/api/_lib`
//   - Sends JSON response (success or error) in a consistent format
// -----------------------------------------------------------

const {
  createSnippet: createSnippetRecord,
  deleteSnippet: deleteSnippetRecord,
  getSnippet: getSnippetRecord,
  listSnippets: listSnippetRecords,
  updateSnippet: updateSnippetRecord,
} = require("../../frontend/api/_lib/snippetService.cjs");

function getControllerError(err, fallbackMessage, defaultStatus = 500) {
  if (err.message === "Missing MONGO_URI environment variable") {
    return {
      status: 500,
      message: "Database connection failed",
    };
  }

  return {
    status: err.statusCode || defaultStatus,
    message: err.message || fallbackMessage,
  };
}

// --------------------------------------------------
// GET /api/snippets
// List all snippets (newest first)
// --------------------------------------------------

exports.getAllSnippets = async (req, res) => {
  try {
    const snippets = await listSnippetRecords();

    console.log(`Fetched ${snippets.length} snippets`);

    res.json({
      success: true,
      count: snippets.length,
      data: snippets
    });

  } catch (err) {
    console.error("Error fetching snippets:", err);
    const publicError = getControllerError(err, "Server error in controller");

    res.status(publicError.status).json({
      success: false,
      error: publicError.message
    });

  }
};
//      ----------------------------------- POST /api/snippets   ----------------------------------------------------->     ----- // Add a new snippet

exports.createSnippet = async (req, res) => {
  try {
    const snippet = await createSnippetRecord(req.body);
    res.status(201).json({ success: true, data: snippet });
  } catch (err) {
    if (err.name === "ValidationError") {
      return res.status(400).json({ success: false, error: err.message });
    }

    const publicError = getControllerError(
      err,
      "Server error while creating snippet"
    );

    res.status(publicError.status).json({
      success: false,
      error: publicError.message
    });
  }
};

// -----------------------------------------------------GET /api/snippets/:id -----

exports.getSnippetById = async (req, res) => {
  try {
    const snippet = await getSnippetRecord(req.params.id);
    if (!snippet)
      return res
        .status(404)
        .json({ success: false, error: "Snippet not found" });

    res.json({ success: true, data: snippet });
  } catch (err) {
    const publicError = getControllerError(err, "Invalid snippet ID", 400);

    res.status(publicError.status).json({
      success: false,
      error: publicError.message
    });
  }
};

// ----- PUT /api/snippets/:id -----
exports.updateSnippet = async (req, res) => {
  try {
    const snippet = await updateSnippetRecord(req.params.id, req.body);
    if (!snippet)
      return res
        .status(404)
        .json({ success: false, error: "Snippet not found" });
    res.json({ success: true, data: snippet });
  } catch (err) {
    const publicError = getControllerError(
      err,
      "Server error while updating snippet",
      400
    );

    res.status(publicError.status).json({
      success: false,
      error: publicError.message
    });
  }
};

// ----- DELETE /api/snippets/:id -----
exports.deleteSnippet = async (req, res) => {
  try {
    const snippet = await deleteSnippetRecord(req.params.id);
    if (!snippet)
      return res
        .status(404)
        .json({ success: false, error: "Snippet not found" });
    res.json({ success: true, message: "Snippet deleted." });
  } catch (err) {
    const publicError = getControllerError(err, "Invalid snippet ID", 400);

    res.status(publicError.status).json({
      success: false,
      error: publicError.message
    });
  }
};
