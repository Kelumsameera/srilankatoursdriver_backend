import { Schema, model } from "mongoose";
export const ContentRevision = model("ContentRevision", new Schema({
  module: { type: String, required: true, index: true },
  record: { type: Schema.Types.ObjectId, required: true, index: true },
  version: { type: Number, required: true },
  snapshot: { type: Schema.Types.Mixed, required: true },
  author: { type: Schema.Types.ObjectId, ref: "User" },
  reason: String,
}, { timestamps: true }));
ContentRevision.schema.index({ module: 1, record: 1, version: 1 }, { unique: true });
