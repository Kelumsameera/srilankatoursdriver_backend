import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { cookieSecure, env } from "../config/env.js";
import { User } from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { sha256 } from "../utils/helpers.js";
export const ACCESS_COOKIE = "sltd_at";
export const REFRESH_COOKIE = "sltd_rt";
const REFRESH_PATH = "/api/auth";
const MAX_SESSIONS = 10;
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
const BCRYPT_ROUNDS = 12;
let dummyHash;
export async function hashPassword(plain) {
    return bcrypt.hash(plain, BCRYPT_ROUNDS);
}
export async function verifyPassword(plain, hash) {
    return bcrypt.compare(plain, hash);
}
export function signAccessToken(userId, tokenVersion) {
    const payload = { sub: userId, tv: tokenVersion, typ: "access" };
    return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
        algorithm: "HS256",
        expiresIn: env.ACCESS_TOKEN_TTL,
    });
}
export function verifyAccessToken(token) {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ["HS256"] });
    if (decoded.typ !== "access")
        throw new Error("Wrong token type");
    return decoded;
}
function signRefreshToken(userId, tokenVersion, jti) {
    const payload = { sub: userId, tv: tokenVersion, jti, typ: "refresh" };
    return jwt.sign(payload, env.JWT_REFRESH_SECRET, {
        algorithm: "HS256",
        expiresIn: `${env.REFRESH_TOKEN_TTL_DAYS}d`,
    });
}
function verifyRefreshToken(token) {
    const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET, { algorithms: ["HS256"] });
    if (decoded.typ !== "refresh")
        throw new Error("Wrong token type");
    return decoded;
}
/** httpOnly (never readable by JS), Secure per COOKIE_SECURE, SameSite per COOKIE_SAMESITE, optional shared domain. */
export function baseCookie() {
    return {
        httpOnly: true,
        secure: cookieSecure,
        sameSite: env.COOKIE_SAMESITE,
        ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
    };
}
/** Cookie lifetime matches the token's own expiry, so the browser drops it when the JWT is no longer valid. */
function msUntilExpiry(token, fallbackMs) {
    const decoded = jwt.decode(token);
    return decoded?.exp ? Math.max(0, decoded.exp * 1000 - Date.now()) : fallbackMs;
}
export function setAuthCookies(res, accessToken, refreshToken) {
    res.cookie(ACCESS_COOKIE, accessToken, { ...baseCookie(), path: "/", maxAge: msUntilExpiry(accessToken, 15 * 60 * 1000) });
    res.cookie(REFRESH_COOKIE, refreshToken, {
        ...baseCookie(),
        path: REFRESH_PATH,
        maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    });
}
export function clearAuthCookies(res) {
    res.clearCookie(ACCESS_COOKIE, { ...baseCookie(), path: "/" });
    res.clearCookie(REFRESH_COOKIE, { ...baseCookie(), path: REFRESH_PATH });
}
function issueTokens(userId, tokenVersion, meta) {
    const jti = crypto.randomUUID();
    const session = {
        tokenHash: sha256(jti),
        expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000),
        createdAt: new Date(),
        userAgent: meta.userAgent ?? "",
        ip: meta.ip ?? "",
    };
    return { session, accessToken: signAccessToken(userId, tokenVersion), refreshToken: signRefreshToken(userId, tokenVersion, jti) };
}
/** Unexpired sessions (minus `drop`), plus `add`, capped at MAX_SESSIONS. */
function nextSessions(current, opts) {
    const now = Date.now();
    const kept = (current ?? [])
        .filter((t) => new Date(t.expiresAt).getTime() > now && t.tokenHash !== opts.drop)
        .map((t) => ({ tokenHash: t.tokenHash, expiresAt: t.expiresAt, createdAt: t.createdAt, userAgent: t.userAgent, ip: t.ip }));
    if (opts.add)
        kept.push(opts.add);
    return kept.slice(-MAX_SESSIONS);
}
/** Creates a new refresh-token session for the user and returns both tokens. */
async function createSession(userId, tokenVersion, meta) {
    const { session, accessToken, refreshToken } = issueTokens(userId, tokenVersion, meta);
    const user = await User.findById(userId).select("+refreshTokens");
    if (!user)
        throw ApiError.unauthorized();
    user.set("refreshTokens", nextSessions(user.refreshTokens, { add: session }));
    await user.save();
    return { accessToken, refreshToken };
}
export async function login(email, password, meta) {
    const user = await User.findOne({ email: email.toLowerCase() }).select("+passwordHash +failedLoginAttempts +lockUntil +tokenVersion");
    // Constant-ish time: always run bcrypt even if the user doesn't exist.
    dummyHash ??= await bcrypt.hash(crypto.randomUUID(), BCRYPT_ROUNDS);
    const hash = user?.passwordHash ?? dummyHash;
    const valid = await verifyPassword(password, hash);
    if (!user)
        throw ApiError.unauthorized("Invalid email or password");
    if (user.lockUntil && user.lockUntil.getTime() > Date.now()) {
        throw new ApiError(423, "Account temporarily locked after too many failed attempts. Try again later.", [], "LOCKED");
    }
    if (!valid) {
        const attempts = (user.failedLoginAttempts ?? 0) + 1;
        user.failedLoginAttempts = attempts >= MAX_FAILED_ATTEMPTS ? 0 : attempts;
        if (attempts >= MAX_FAILED_ATTEMPTS)
            user.lockUntil = new Date(Date.now() + LOCK_MINUTES * 60 * 1000);
        await user.save();
        throw ApiError.unauthorized("Invalid email or password");
    }
    if (user.status !== "active")
        throw ApiError.forbidden("Account is suspended");
    user.failedLoginAttempts = 0;
    user.lockUntil = undefined;
    user.lastLoginAt = new Date();
    await user.save();
    const tokens = await createSession(String(user._id), user.tokenVersion ?? 0, meta);
    return { user, ...tokens };
}
/** Rotates the refresh token. Reuse of an already-rotated token revokes every session (theft detection). */
export async function refresh(refreshToken, meta) {
    if (!refreshToken)
        throw ApiError.unauthorized("No refresh token");
    let payload;
    try {
        payload = verifyRefreshToken(refreshToken);
    }
    catch {
        throw ApiError.unauthorized("Invalid refresh token");
    }
    const user = await User.findById(payload.sub).select("+tokenVersion +refreshTokens").lean();
    if (!user || user.status !== "active")
        throw ApiError.unauthorized("Account unavailable");
    if ((user.tokenVersion ?? 0) !== payload.tv)
        throw new ApiError(401, "Session revoked", [], "TOKEN_REVOKED");
    // Rotate atomically: the write only succeeds while the presented token is still stored, so of two
    // concurrent requests with the same token exactly one wins (compare-and-set on the array).
    const hash = sha256(payload.jti);
    const { session, accessToken, refreshToken: newRefreshToken } = issueTokens(String(user._id), payload.tv, meta);
    const sessions = (user.refreshTokens ?? []);
    const stillStored = sessions.some((t) => t.tokenHash === hash);
    const rotated = stillStored
        ? await User.updateOne({ _id: user._id, status: "active", tokenVersion: payload.tv, "refreshTokens.tokenHash": hash }, { $set: { refreshTokens: nextSessions(sessions, { drop: hash, add: session }) } })
        : null;
    if (!rotated || rotated.modifiedCount !== 1) {
        // A valid, unexpired token that is no longer stored was already rotated → it was replayed (likely stolen).
        // Revoke every session, including access tokens still in flight (tokenVersion bump).
        await User.updateOne({ _id: user._id }, { $set: { refreshTokens: [] }, $inc: { tokenVersion: 1 } });
        throw new ApiError(401, "Refresh token reuse detected – all sessions revoked", [], "TOKEN_REUSED");
    }
    return { user, accessToken, refreshToken: newRefreshToken };
}
export async function logout(refreshToken) {
    if (!refreshToken)
        return null;
    try {
        const payload = verifyRefreshToken(refreshToken);
        const hash = sha256(payload.jti);
        const user = await User.findById(payload.sub).select("+refreshTokens").lean();
        if (user) {
            await User.updateOne({ _id: user._id, "refreshTokens.tokenHash": hash }, { $set: { refreshTokens: nextSessions(user.refreshTokens, { drop: hash }) } });
        }
        return payload.sub;
    }
    catch {
        return null;
    }
}
export async function changePassword(userId, currentPassword, newPassword, meta) {
    const user = await User.findById(userId).select("+passwordHash +tokenVersion +refreshTokens");
    if (!user)
        throw ApiError.notFound("User not found");
    if (!(await verifyPassword(currentPassword, user.passwordHash))) {
        throw ApiError.badRequest("Current password is incorrect", [{ path: "currentPassword", message: "Incorrect password" }]);
    }
    user.passwordHash = await hashPassword(newPassword);
    user.passwordChangedAt = new Date();
    user.tokenVersion = (user.tokenVersion ?? 0) + 1; // revokes all other sessions
    user.set("refreshTokens", []);
    await user.save();
    return createSession(String(user._id), user.tokenVersion, meta);
}
/** Returns a safe, serialisable view of the user with role & permissions. */
export async function getProfile(userId) {
    const user = await User.findById(userId).populate("role").lean();
    if (!user)
        throw ApiError.notFound("User not found");
    return {
        id: String(user._id),
        name: user.name,
        email: user.email,
        status: user.status,
        lastLoginAt: user.lastLoginAt,
        role: user.role ? { id: String(user.role._id), name: user.role.name } : null,
        permissions: user.role?.permissions ?? [],
    };
}
/** Short-lived token allowing the Next.js preview route to render disabled/draft sections. */
export function signPreviewToken(userId) {
    return jwt.sign({ sub: userId, typ: "preview" }, env.JWT_ACCESS_SECRET, { algorithm: "HS256", expiresIn: "30m" });
}
export function verifyPreviewToken(token) {
    try {
        const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ["HS256"] });
        return decoded.typ === "preview";
    }
    catch {
        return false;
    }
}
//# sourceMappingURL=auth.service.js.map