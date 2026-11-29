import { Schema, model } from "mongoose";
import { mediaAssetSchema } from "./schemas/common.js";
export const Driver = model(
  "Driver",
  new Schema(
    {
      name: { type: String, required: true, trim: true, maxlength: 120 },
      phone: { type: String, trim: true, maxlength: 30 },
      whatsapp: { type: String, trim: true, maxlength: 30 },
      languages: { type: [String], default: [] },
      licenseNumber: { type: String, trim: true, maxlength: 80 },
      photo: mediaAssetSchema,
      active: { type: Boolean, default: true, index: true },
    },
    { timestamps: true },
  ),
);
