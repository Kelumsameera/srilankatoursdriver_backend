import { Schema, model } from "mongoose";
const schema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: "User", required: true },
  key: { type: String, required: true },
  readAt: { type: Date, default: Date.now },
});
schema.index({ user: 1, key: 1 }, { unique: true });
export const NotificationRead = model("NotificationRead", schema);
