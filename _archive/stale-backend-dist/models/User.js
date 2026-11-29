import { Schema, model } from "mongoose";
const refreshTokenSchema = new Schema({
    tokenHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    createdAt: { type: Date, default: Date.now },
    userAgent: { type: String, default: "" },
    ip: { type: String, default: "" },
}, { _id: false });
const userSchema = new Schema({
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, trim: true, lowercase: true, unique: true, maxlength: 254 },
    passwordHash: { type: String, required: true, select: false },
    role: { type: Schema.Types.ObjectId, ref: "Role", required: true, index: true },
    status: { type: String, enum: ["active", "suspended"], default: "active", index: true },
    avatar: { type: String, default: "" },
    lastLoginAt: Date,
    passwordChangedAt: Date,
    failedLoginAttempts: { type: Number, default: 0, select: false },
    lockUntil: { type: Date, select: false },
    tokenVersion: { type: Number, default: 0, select: false },
    refreshTokens: { type: [refreshTokenSchema], default: [], select: false },
}, {
    timestamps: true,
    toJSON: {
        transform(_doc, ret) {
            delete ret.passwordHash;
            delete ret.refreshTokens;
            delete ret.tokenVersion;
            delete ret.failedLoginAttempts;
            delete ret.lockUntil;
            delete ret.__v;
            return ret;
        },
    },
});
export const User = model("User", userSchema);
//# sourceMappingURL=User.js.map