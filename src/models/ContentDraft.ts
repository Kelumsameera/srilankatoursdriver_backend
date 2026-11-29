import { Schema, model } from "mongoose";
const schema = new Schema({ module: String, record: String, author: { type: Schema.Types.ObjectId, ref: "User" }, payload: Schema.Types.Mixed, baseVersion: Number }, { timestamps: true });
schema.index({ module: 1, record: 1, author: 1 }, { unique: true });
export const ContentDraft = model("ContentDraft", schema);
