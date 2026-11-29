import { Schema, model } from "mongoose";
export const CrmContact = model(
  "CrmContact",
  new Schema(
    {
      email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true,
      },
      name: { type: String, trim: true, default: "", maxlength: 120 },
      phone: { type: String, trim: true, default: "", maxlength: 30 },
      whatsapp: { type: String, trim: true, default: "", maxlength: 30 },
      country: { type: String, trim: true, default: "", maxlength: 80 },
      tags: { type: [String], default: [] },
      crmNotes: { type: String, maxlength: 10000, default: "" },
      aliases: { type: [String], default: [] },
      mergedIntoEmail: { type: String, lowercase: true },
    },
    { timestamps: true },
  ),
);
