import * as pages from "../services/pages.service.js";
import { logActivity } from "../services/activity.service.js";
import { CACHE_TAGS, revalidateFrontend } from "../services/revalidate.service.js";
import { created, noContent, ok } from "../utils/response.js";
const changed = () => revalidateFrontend(CACHE_TAGS.pages);
const pid = (req) => String(req.params.id);
const sid = (req) => String(req.params.sectionId);
export async function list(_req, res) {
    return ok(res, await pages.listPages());
}
export async function get(req, res) {
    return ok(res, await pages.getPageWithSections(pid(req)));
}
export async function create(req, res) {
    const page = await pages.createPage(req.validated?.body, req.user?.id);
    await logActivity(req, { action: "create", entity: "page", entityId: String(page._id), summary: `Created page ${page.title}` });
    changed();
    return created(res, page, "Page created");
}
export async function update(req, res) {
    const page = await pages.updatePage(pid(req), req.validated?.body, req.user?.id);
    await logActivity(req, { action: "update", entity: "page", entityId: String(page._id), summary: `Updated page ${page.title}` });
    changed();
    return ok(res, page, "Page saved");
}
export async function remove(req, res) {
    const page = await pages.deletePage(pid(req));
    await logActivity(req, { action: "delete", entity: "page", entityId: String(page._id), summary: `Deleted page ${page.title}` });
    changed();
    return noContent(res, "Page deleted");
}
export async function createSection(req, res) {
    const s = await pages.createSection(pid(req), req.validated?.body);
    await logActivity(req, { action: "create", entity: "pageSection", entityId: String(s._id), summary: `Added ${s.type} section` });
    changed();
    return created(res, s, "Section added");
}
export async function updateSection(req, res) {
    const s = await pages.updateSection(pid(req), sid(req), req.validated?.body);
    await logActivity(req, { action: "update", entity: "pageSection", entityId: String(s._id), summary: `Updated ${s.type} section` });
    changed();
    return ok(res, s, "Section saved");
}
export async function deleteSection(req, res) {
    const s = await pages.deleteSection(pid(req), sid(req));
    await logActivity(req, { action: "delete", entity: "pageSection", entityId: String(s._id), summary: `Deleted ${s.type} section` });
    changed();
    return noContent(res, "Section deleted");
}
export async function duplicateSection(req, res) {
    const s = await pages.duplicateSection(pid(req), sid(req));
    await logActivity(req, { action: "create", entity: "pageSection", entityId: String(s._id), summary: `Duplicated ${s.type} section` });
    changed();
    return created(res, s, "Section duplicated (disabled until you enable it)");
}
export async function reorderSections(req, res) {
    const { items } = req.validated?.body;
    await pages.reorderSections(pid(req), items);
    await logActivity(req, { action: "reorder", entity: "pageSection", entityId: pid(req), summary: "Reordered sections" });
    changed();
    return ok(res, null, "Order saved");
}
//# sourceMappingURL=pages.controller.js.map