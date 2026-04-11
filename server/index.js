// index.js - Main backend entry for Code Archive
require("dotenv").config(); // Loads .env variables

const express = require("express");
const cors = require("cors");
const { connectToDatabase } = require("../frontend/api/_lib/db.cjs");

const app = express();
const PORT = process.env.PORT || 5000;

//  ------------------------------------------------------------------------------------->
// --------------------> 1. Middlewares: CORS and JSON body parsing
// ------------------------------------------------------------------------------------->

app.use(cors()); // Allow frontend to connect
app.use(express.json()); // Parse JSON payloads

//  --------------------------------------------------------------------->
// -------------------2. Connect to MongoDB with Mongoose
// ---------------------------------------------------------------------->

// The Express server is a local runtime adapter over the same canonical
// database connection used by the deployed Vercel API.

//  ------------------------------------------------------------------------------------->
// ------------------------------------------------------>
// ---------------------> 3. Mount API routes (only snippets for now)

const snippetRoutes = require("./routes/snippets");
app.use("/api/snippets", snippetRoutes);

//  ------------------------------------------------------------------------------------->
// 4. Health check endpoint (optional)

app.get("/", (req, res) => res.send("🚀 Code Archive API is running!"));

//  ------------------------------------------------------------------------------------->
// --------------------->
// 5. Start the server

async function startServer() {
  try {
    await connectToDatabase();
    console.log("✅ MongoDB connected");

    app.listen(PORT, () => {
      console.log(`🚀 Backend server running at http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error("❌ MongoDB connection error:", err);
    console.error(
      "🔎 Check your MONGO_URI, username, password, and database permissions."
    );
    process.exit(1);
  }
}

startServer();
