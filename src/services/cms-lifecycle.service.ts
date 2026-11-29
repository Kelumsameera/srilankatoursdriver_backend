import type { Model } from "mongoose";
import { ContentRevision } from "../models/ContentRevision.js";
import { ContentDraft } from "../models/ContentDraft.js";
import { Media } from "../models/Media.js";
import { ApiError } from "../utils/ApiError.js";
import { cleanHtml, HTML_MARKER } from "../utils/rich-text.js";
import { CMS, cmsModule } from "./cms-registry.js";
import { revalidateFrontend } from "./revalidate.service.js";
import { logger } from "../config/logger.js";
type Row = Record<string, unknown>;
export async function validatePublication(data: Row) {
  if (data.status === "scheduled" && (!data.scheduledAt || !Number.isFinite(new Date(String(data.scheduledAt)).getTime()))) throw ApiError.badRequest("Choose a publishing date and time (Asia/Colombo)");
  if (!["published", "scheduled"].includes(String(data.status))) return;
  const missing: string[] = [];
  const walk = async (value: unknown, path: string): Promise<void> => {
    if (typeof value === "string" && value.startsWith(HTML_MARKER)) {
      cleanHtml(value).replace(/<img\b[^>]*>/gi, tag => { if (!/\balt=["'][^"']*\S[^"']*["']/i.test(tag)) missing.push(path); return tag; });
    } else if (Array.isArray(value)) { for (const [i, item] of value.entries()) await walk(item, `${path}.${i}`); }
    else if (value && typeof value === "object" && !(value instanceof Date)) {
      const row = value as Row;
      if ((row.url || row.publicId) && row.resourceType !== "video") {
        const media = row.publicId ? await Media.findOne({ publicId: row.publicId }).select("altText").lean() : null;
        if (!String(row.alt || media?.altText || "").trim()) missing.push(path);
      }
      for (const [key, item] of Object.entries(row)) if (!["_id", "createdBy", "updatedBy"].includes(key)) await walk(item, path ? `${path}.${key}` : key);
    }
  };
  await walk(data, "");
  if (missing.length) throw ApiError.badRequest("Add image alt text before publishing", missing.map(path => ({ path, message: "Image alt text is required" })));
}
export async function recordRevision(modelName: string, snapshot: Row, author?: string, reason = "Saved") {
  const module = cmsModule(modelName);
  if (!module) return;
  await ContentRevision.create({ module, record: snapshot._id as any, version: Number(snapshot.contentVersion) || 0, snapshot, author: author as any, reason });
  const old = await ContentRevision.find({ module, record: snapshot._id as any }).sort({ version: -1 }).skip(20).select("_id").lean();
  if (old.length) await ContentRevision.deleteMany({ _id: { $in: old.map((row: any) => row._id) } });
}
export async function softDelete(model: Model<any>, id: string) {
  const doc = await model.findOne({ _id: id, deletedAt: null });
  if (!doc) throw ApiError.notFound("Content not found");
  if (doc.get("isSystem")) throw ApiError.badRequest("System pages cannot be trashed");
  const before = doc.toObject() as Row;
  doc.set({ deletedAt: new Date(), trashedStatus: before.status, ...(model.schema.path("status") ? { status: "archived" } : {}), ...(model.schema.path("enabled") ? { enabled: false } : {}) });
  doc.set("contentVersion", Number(doc.get("contentVersion") ?? 0) + 1);
  await doc.save();
  await recordRevision(model.modelName, doc.toObject() as Row, undefined, "Moved to Trash");
  return before;
}
let running = false;
export async function runCmsMaintenance(now = new Date()) {
  if (running) return;
  running = true;
  try {
    for (const [module, cfg] of Object.entries(CMS)) {
      // Model types differ by resource; runtime operations use their own schemas.
      const model = cfg.model as unknown as Model<unknown>;
      const due = await model.find({ status: "scheduled", deletedAt: null, scheduledAt: { $lte: now } });
      for (const doc of due) {
        try {
          await validatePublication(doc.toObject() as Row);
          const result = await model.findOneAndUpdate({ _id: doc._id, status: "scheduled", deletedAt: null, contentVersion: doc.get("contentVersion") }, { $set: { status: "published" }, $inc: { contentVersion: 1 } }, { returnDocument: "after" });
          if (result) { await recordRevision(model.modelName, result.toObject() as Row, undefined, "Scheduled publication"); revalidateFrontend(module); }
        } catch (error) { logger.error({ error, module, id: doc._id }, "Scheduled publication failed validation"); }
      }
      const days = Math.max(1, Math.min(3650, Number(process.env.CMS_TRASH_RETENTION_DAYS) || 30));
      const expired = await model.find({ deletedAt: { $lte: new Date(now.getTime() - days * 86400000) } }).select("_id");
      for (const doc of expired) {
        await model.deleteOne({ _id: doc._id, deletedAt: { $lte: new Date(now.getTime() - days * 86400000) } });
        await ContentRevision.deleteMany({ module, record: doc._id });
        await ContentDraft.deleteMany({ module, record: String(doc._id) });
      }
    }
  } finally { running = false; }
}
export function startCmsMaintenance() {
  void runCmsMaintenance().catch(error => logger.error({ error }, "CMS maintenance failed"));
  const timer = setInterval(() => void runCmsMaintenance().catch(error => logger.error({ error }, "CMS maintenance failed")), 60000);
  timer.unref();
  return () => clearInterval(timer);
}
