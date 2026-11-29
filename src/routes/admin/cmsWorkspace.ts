import { Router, type Request } from "express";
import { z } from "zod";
import type { Model } from "mongoose";
import { CMS, type CmsModule, editorHref } from "../../services/cms-registry.js";
import { ContentRevision } from "../../models/ContentRevision.js";
import { ContentDraft } from "../../models/ContentDraft.js";
import { Page, PageSection, Tour } from "../../models/index.js";
import { RESOURCES } from "../../config/resources.js";
import { CrudService } from "../../services/crud/crud.service.js";
import { pageUpdate } from "../../validations/content.js";
import { updatePage } from "../../services/pages.service.js";
import { requirePermission as can } from "../../middleware/authenticate.js";
import { hasPermission } from "../../config/permissions.js";
import { validate } from "../../middleware/validate.js";
import { objectId } from "../../validations/common.js";
import { sanitizeContent } from "../../utils/rich-text.js";
import { logActivity } from "../../services/activity.service.js";
import { recordRevision } from "../../services/cms-lifecycle.service.js";
import { revalidateFrontend } from "../../services/revalidate.service.js";
import { signPreviewToken, verifyPreviewToken } from "../../services/auth.service.js";
import { ApiError } from "../../utils/ApiError.js";
import { ok } from "../../utils/response.js";
type Row = Record<string, unknown>;
export const cmsWorkspace = Router();
const params = validate({ params: z.object({ id: objectId }) });
const empty = validate({ body: z.object({}).strict() });
const isSuper = (req: Request) => req.user?.roleName === "Super Admin";
export async function purgeCmsContent(module: CmsModule, id: string) {
  const cfg = CMS[module];
  const model = cfg.model as unknown as Model<Row>;
  const doc = await model.findOne({ _id: id, deletedAt: { $ne: null } }).lean();
  if (!doc) throw ApiError.notFound("Trashed content not found");
  if (module === "pages") await PageSection.deleteMany({ page: id });
  else await (RESOURCES as Record<string, any>)[module]?.onDelete?.(id);
  const { deleteTranslationsFor } = await import("../../services/translation/translation.service.js");
  const type = module === "pages" ? "page" : (RESOURCES as Record<string, any>)[module]?.translatable;
  if (type) await deleteTranslationsFor(type, id);
  await model.deleteOne({ _id: id, deletedAt: { $ne: null } });
  await ContentRevision.deleteMany({ module, record: id });
  await ContentDraft.deleteMany({ module, record: id });
}
cmsWorkspace.get("/cms/trash", async (req, res) => {
  const items = [];
  for (const [module, cfg] of Object.entries(CMS)) {
    if (!hasPermission(req.user!.permissions, `${cfg.permission}:read`)) continue;
    const rows = await (cfg.model as unknown as Model<Row>).find({ deletedAt: { $ne: null } }).sort({ deletedAt: -1 }).limit(200).select(`${cfg.title} slug deletedAt status`).lean();
    items.push(...rows.map(row => ({ ...row, module, label: row[cfg.title], href: editorHref(module, String(row._id), String(row.slug ?? "")) })));
  }
  return ok(res, items);
});
for (const module of Object.keys(CMS) as CmsModule[]) {
  const cfg = CMS[module];
  const model = cfg.model as unknown as Model<Row>;
  const base = `/cms/${module}`;
  const updateSchema = module === "pages" ? pageUpdate : RESOURCES[module].updateSchema;
  const save = (id: string, payload: Row, author: string) => module === "pages" ? updatePage(id, payload, author) : new CrudService(RESOURCES[module]).update(id, payload, author).then(result => result.after);
  cmsWorkspace.get(`${base}/:id/revisions`, can(`${cfg.permission}:read`), params, async (req, res) => ok(res, await ContentRevision.find({ module, record: req.params.id }).sort({ version: -1 }).limit(20).lean()));
  cmsWorkspace.post(`${base}/:id/revisions/:revision/restore`, can(`${cfg.permission}:update`), validate({ params: z.object({ id: objectId, revision: objectId }), body: z.object({}).strict() }), async (req, res) => {
    const revision = await ContentRevision.findOne({ _id: req.params.revision, module, record: req.params.id }).lean();
    if (!revision) throw ApiError.notFound("Revision not found");
    const payload = updateSchema.parse(JSON.parse(JSON.stringify(revision.snapshot))) as Row;
    // Restoring never accidentally republishes an old version.
    payload.status = "draft"; payload.scheduledAt = null;
    const doc = await save(String(req.params.id), payload, req.user!.id);
    await logActivity(req, { action: "update", entity: module, entityId: String(req.params.id), summary: `Restored revision ${revision.version} as draft` });
    revalidateFrontend(module);
    return ok(res, doc);
  });
  const draftParams = validate({ params: z.object({ id: z.union([objectId, z.literal("new")]) }) });
  cmsWorkspace.get(`${base}/:id/draft`, can(`${cfg.permission}:read`), draftParams, async (req, res) => ok(res, await ContentDraft.findOne({ module, record: req.params.id, author: req.user!.id }).lean()));
  cmsWorkspace.put(`${base}/:id/draft`, can(`${cfg.permission}:update`), draftParams, validate({ body: z.object({ payload: z.record(z.string(), z.unknown()), baseVersion: z.number().int().min(0) }) }), async (req, res) => {
    const input = req.validated!.body as { payload: Row; baseVersion: number };
    const payload = sanitizeContent(updateSchema.parse(input.payload) as Row);
    const draft = await ContentDraft.findOneAndUpdate({ module, record: req.params.id, author: req.user!.id }, { $set: { payload, baseVersion: input.baseVersion } }, { upsert: true, returnDocument: "after" });
    return ok(res, draft);
  });
  cmsWorkspace.delete(`${base}/:id/draft`, can(`${cfg.permission}:update`), draftParams, async (req, res) => { await ContentDraft.deleteOne({ module, record: req.params.id, author: req.user!.id }); return ok(res, null); });
  cmsWorkspace.post(`${base}/:id/restore`, can(`${cfg.permission}:delete`), params, empty, async (req, res) => {
    const doc = await model.findOneAndUpdate({ _id: req.params.id, deletedAt: { $ne: null } }, { $set: { deletedAt: null, status: "draft", scheduledAt: null }, $inc: { contentVersion: 1 } }, { returnDocument: "after" });
    if (!doc) throw ApiError.notFound("Trashed content not found");
    await recordRevision(model.modelName, doc.toObject(), req.user!.id, "Restored from Trash");
    await logActivity(req, { action: "update", entity: module, entityId: String(req.params.id), summary: "Restored content from Trash as draft" });
    return ok(res, doc);
  });
  cmsWorkspace.delete(`${base}/:id/permanent`, can(`${cfg.permission}:delete`), params, async (req, res) => {
    if (!isSuper(req)) throw ApiError.forbidden("Only Super Admin can permanently delete content");
    await purgeCmsContent(module, String(req.params.id));
    await logActivity(req, { action: "delete", entity: module, entityId: String(req.params.id), summary: "Permanently deleted trashed content" });
    revalidateFrontend(module); return ok(res, null);
  });
  cmsWorkspace.post(`${base}/:id/preview`, can(`${cfg.permission}:read`), params, empty, async (req, res) => {
    if (!(await model.exists({ _id: req.params.id, deletedAt: null }))) throw ApiError.notFound("Content not found");
    return ok(res, { token: signPreviewToken(req.user!.id, `cms/${module}/${req.params.id}`), expiresInMinutes: 10 });
  });
}
export const cmsPreview = Router();
cmsPreview.get("/cms-preview/:module/:id", validate({ params: z.object({ module: z.enum(Object.keys(CMS) as [CmsModule, ...CmsModule[]]), id: objectId }), query: z.object({ token: z.string().max(2000) }) }), async (req, res) => {
  const { module, id } = req.validated!.params as { module: CmsModule; id: string };
  const { token } = req.validated!.query as { token: string };
  if (!verifyPreviewToken(token, `cms/${module}/${id}`)) throw ApiError.unauthorized("Invalid or expired preview link");
  const doc = await (CMS[module].model as unknown as Model<Row>).findOne({ _id: id, deletedAt: null }).lean();
  if (!doc) throw ApiError.notFound("Content not found");
  res.set("Cache-Control", "private, no-store"); res.set("Referrer-Policy", "no-referrer");
  return ok(res, { ...doc, ...(module === "pages" ? { sections: await PageSection.find({ page: id }).sort({ order: 1 }).lean() } : {}) });
});
const bulkBody = z.object({ items: z.array(z.object({ id: objectId, price: z.number().min(0).nullable(), groupPrices: z.array(z.object({ persons: z.number().int().min(1).max(100), vehicle: z.string().max(80).optional(), price: z.number().min(0) })).max(100), updatedAt: z.coerce.date() })).min(1).max(100) });
cmsWorkspace.post("/cms/tour-prices/bulk", can("tours:update"), validate({ body: bulkBody }), async (req, res) => {
  const { items } = req.validated!.body as z.infer<typeof bulkBody>;
  // Check the entire preview against current values before making any updates.
  for (const item of items) if (!(await Tour.exists({ _id: item.id, updatedAt: item.updatedAt, deletedAt: null }))) throw ApiError.conflict("A tour changed since preview. Reload and review prices again.");
  for (const item of items) await new CrudService(RESOURCES.tours).update(item.id, { price: item.price, groupPrices: item.groupPrices }, req.user!.id);
  await logActivity(req, { action: "update", entity: "tour", summary: `Bulk price update for ${items.length} tours (preview confirmed)` });
  revalidateFrontend("tours"); return ok(res, { updated: items.length });
});
