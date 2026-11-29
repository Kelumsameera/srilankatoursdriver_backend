import mongoose from "mongoose";
import { env } from "./env.js";
import { logger } from "./logger.js";
mongoose.set("strictQuery", true);
export async function connectDatabase(uri = env.MONGODB_URI) {
    mongoose.connection.on("disconnected", () => logger.warn("MongoDB disconnected"));
    mongoose.connection.on("reconnected", () => logger.info("MongoDB reconnected"));
    const conn = await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 10_000,
        maxPoolSize: 20,
    });
    logger.info({ db: conn.connection.name }, "MongoDB connected");
    return conn;
}
export async function disconnectDatabase() {
    await mongoose.disconnect();
}
/** True when the connected deployment supports multi-document transactions (replica set / sharded). */
export async function supportsTransactions() {
    try {
        const admin = mongoose.connection.db?.admin();
        if (!admin)
            return false;
        const hello = (await admin.command({ hello: 1 }));
        return Boolean(hello.setName) || hello.msg === "isdbgrid";
    }
    catch {
        return false;
    }
}
/**
 * Runs `fn` in a transaction when the deployment supports it, otherwise runs it directly.
 * Standalone MongoDB (common in local development) does not support transactions.
 */
export async function withOptionalTransaction(fn) {
    if (!(await supportsTransactions()))
        return fn(null);
    const session = await mongoose.startSession();
    try {
        let result;
        await session.withTransaction(async () => {
            result = await fn(session);
        });
        return result;
    }
    finally {
        await session.endSession();
    }
}
//# sourceMappingURL=db.js.map