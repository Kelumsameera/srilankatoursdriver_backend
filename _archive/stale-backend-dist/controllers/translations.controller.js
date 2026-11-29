import * as tr from "../services/translation/index.js";
import { logActivity } from "../services/activity.service.js";
import { ok } from "../utils/response.js";
import { LOCALE_META, SOURCE_LOCALE, TARGET_LOCALES } from "../config/locales.js";
import { env } from "../config/env.js";
export async function overview(req, res) {
    const { type } = req.validated?.query;
    return ok(res, {
        provider: env.TRANSLATION_PROVIDER,
        configured: tr.isTranslationConfigured(),
        sourceLocale: SOURCE_LOCALE,
        locales: TARGET_LOCALES.map((code) => ({ code, ...LOCALE_META[code] })),
        entityTypes: Object.entries(tr.TRANSLATABLE).map(([key, v]) => ({ key, label: v.label })),
        groups: await tr.getStatusOverview(type),
    });
}
export async function getEntity(req, res) {
    return ok(res, await tr.getEntityTranslations(String(req.params.entityType), String(req.params.entityId)));
}
export async function generate(req, res) {
    const body = req.validated?.body;
    const result = body.entityId
        ? await tr.generateTranslations({ entityType: body.entityType, entityId: body.entityId, locales: body.locales, force: body.force, userId: req.user?.id })
        : await tr.generateForType(body.entityType, body.locales, req.user?.id);
    await logActivity(req, {
        action: "translate",
        entity: body.entityType,
        entityId: body.entityId ?? "",
        summary: `${body.force ? "Regenerated" : "Generated"} translations${body.locales?.length ? ` (${body.locales.join(", ")})` : ""}`,
    });
    return ok(res, result, "Translation finished");
}
export async function save(req, res) {
    const { entityType, entityId, locale } = req.params;
    const row = await tr.saveManualTranslation(entityType, entityId, locale, req.validated?.body, req.user?.id);
    await logActivity(req, { action: "translate", entity: entityType, entityId, summary: `Edited ${locale} translation` });
    return ok(res, row, "Translation saved");
}
//# sourceMappingURL=translations.controller.js.map