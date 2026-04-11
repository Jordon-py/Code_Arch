const mongoose = require("mongoose");

const { Schema } = mongoose;

const CATEGORIES = ["Functions & Components", "Logic & Flow"];

const ALLOWED_TAGS = ["react", "loop", "sort", "search"];

const TagSchema = new Schema(
  {
    label: { type: String, required: true, enum: ALLOWED_TAGS },
    color: { type: String, default: "#ffe992ff" },
  },
  { id: false }
);

const SnippetSchema = new Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 4,
      maxlength: 100,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 300,
    },
    code: { type: String, required: true },
    language: { type: String, default: "python" },
    category: { type: String, required: true, enum: CATEGORIES },
    subcategory: { type: String, required: true },
    tags: [TagSchema],
  },
  { timestamps: true }
);

const Snippet =
  mongoose.models.Snippet || mongoose.model("Snippet", SnippetSchema);

module.exports = { Snippet };
