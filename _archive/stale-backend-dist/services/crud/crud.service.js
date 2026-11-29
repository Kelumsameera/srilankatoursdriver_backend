import { ApiError } from "../../utils/ApiError.js";
import { assertObjectId, escapeRegex, slugify } from "../../utils/helpers.js";
import { deleteTranslationsFor } from "../translation/translation.service.js";
export class CrudService {
    cfg;
    constructor(cfg) {
        this.cfg = cfg;
    }
    get model() {
        return this.cfg.model;
    }
    buildFilter(q) {
        const filter = {};
        if (q.search && this.cfg.searchFields.length) {
            const rx = new RegExp(escapeRegex(q.search), "i");
            filter.$or = this.cfg.searchFields.map((f) => ({ [f]: rx }));
        }
        for (const [queryKey, field] of Object.entries(this.cfg.filters ?? {})) {
            const value = q[queryKey];
            if (value === undefined || value === "" || !field)
                continue;
            if (queryKey === "featured")
                filter[field] = value === "true";
            else if (queryKey === "from")
                filter[field] = { ...filter[field], $gte: value };
            else if (queryKey === "to")
                filter[field] = { ...filter[field], $lte: value };
            else
                filter[field] = value;
        }
        return filter;
    }
    parseSort(sort) {
        if (!sort)
            return this.cfg.defaultSort;
        const desc = sort.startsWith("-");
        const field = desc ? sort.slice(1) : sort;
        // Only allow sorting on top-level schema paths to avoid arbitrary field probing.
        if (!this.model.schema.path(field) && field !== "createdAt" && field !== "updatedAt")
            return this.cfg.defaultSort;
        return { [field]: desc ? -1 : 1, _id: -1 };
    }
    async list(q) {
        const page = q.page ?? 1;
        const limit = q.limit ?? 20;
        const filter = this.buildFilter(q);
        let query = this.model
            .find(filter)
            .sort(this.parseSort(q.sort))
            .skip((page - 1) * limit)
            .limit(limit);
        if (this.cfg.listSelect)
            query = query.select(this.cfg.listSelect);
        for (const p of this.cfg.populate ?? [])
            query = query.populate(p);
        const [items, total] = await Promise.all([query.lean(), this.model.countDocuments(filter)]);
        return { items: items, meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } };
    }
    async getById(id) {
        assertObjectId(id);
        const doc = await this.model.findById(id).lean();
        if (!doc)
            throw ApiError.notFound(`${this.cfg.label} item not found`);
        return doc;
    }
    async uniqueSlug(base, data, excludeId) {
        const root = slugify(base);
        const scope = Object.fromEntries((this.cfg.slugScope ?? []).map((k) => [k, data[k]]));
        let candidate = root;
        for (let i = 2; i < 500; i++) {
            const clash = await this.model.exists({ ...scope, slug: candidate, ...(excludeId ? { _id: { $ne: excludeId } } : {}) });
            if (!clash)
                return candidate;
            candidate = `${root}-${i}`;
        }
        throw ApiError.conflict("Could not generate a unique slug");
    }
    async create(input, userId) {
        const data = { ...input };
        if (this.cfg.slugFrom) {
            const explicit = typeof data.slug === "string" && data.slug.length > 0;
            data.slug = await this.uniqueSlug(explicit ? String(data.slug) : String(data[this.cfg.slugFrom] ?? ""), data);
        }
        if (this.model.schema.path("createdBy") && userId) {
            data.createdBy = userId;
            data.updatedBy = userId;
        }
        if (data.order === undefined && this.model.schema.path("order")) {
            const last = await this.model.findOne({}).sort({ order: -1 }).select("order").lean();
            data.order = (last?.order ?? 0) + 1;
        }
        const doc = await this.model.create(data);
        return doc.toObject();
    }
    async update(id, input, userId) {
        assertObjectId(id);
        const doc = await this.model.findById(id);
        if (!doc)
            throw ApiError.notFound(`${this.cfg.label} item not found`);
        const before = doc.toObject();
        const data = { ...input };
        if (this.cfg.slugFrom && "slug" in data) {
            const desired = typeof data.slug === "string" && data.slug ? String(data.slug) : String(data[this.cfg.slugFrom] ?? doc.get(this.cfg.slugFrom));
            data.slug = desired === doc.get("slug") ? desired : await this.uniqueSlug(desired, { ...before, ...data }, id);
        }
        if (this.model.schema.path("updatedBy") && userId)
            data.updatedBy = userId;
        doc.set(data);
        await doc.save();
        return { before, after: doc.toObject() };
    }
    async remove(id) {
        assertObjectId(id);
        const doc = await this.model.findById(id).lean();
        if (!doc)
            throw ApiError.notFound(`${this.cfg.label} item not found`);
        await this.cfg.beforeDelete?.(doc);
        await this.model.deleteOne({ _id: id });
        if (this.cfg.translatable)
            await deleteTranslationsFor(this.cfg.translatable, id);
        await this.cfg.onDelete?.(id);
        return doc;
    }
    async duplicate(id, userId) {
        const source = await this.getById(id);
        const copy = { ...source };
        delete copy._id;
        delete copy.createdAt;
        delete copy.updatedAt;
        delete copy.__v;
        const titleField = this.cfg.duplicateTitleField ?? this.cfg.slugFrom;
        if (titleField && typeof copy[titleField] === "string")
            copy[titleField] = `${copy[titleField]} (Copy)`;
        if ("slug" in copy)
            copy.slug = "";
        if (this.cfg.publishField === "status" && "status" in copy)
            copy.status = "draft";
        if (this.cfg.publishField === "enabled" && "enabled" in copy)
            copy.enabled = false;
        if ("featured" in copy)
            copy.featured = false;
        delete copy.order;
        return this.create(copy, userId);
    }
    async reorder(items) {
        if (!this.model.schema.path("order"))
            throw ApiError.badRequest("This content type cannot be reordered");
        await this.model.bulkWrite(items.map((i) => ({ updateOne: { filter: { _id: i.id }, update: { $set: { order: i.order } } } })));
    }
    async setStatus(id, input, userId) {
        const patch = {};
        if (input.status !== undefined) {
            const allowed = this.model.schema.path("status")?.enumValues;
            if (!allowed)
                throw ApiError.badRequest("This content type has no status");
            if (!allowed.includes(input.status))
                throw ApiError.badRequest(`Status must be one of: ${allowed.join(", ")}`);
            patch.status = input.status;
        }
        if (input.enabled !== undefined) {
            if (!this.model.schema.path("enabled"))
                throw ApiError.badRequest("This content type cannot be enabled/disabled");
            patch.enabled = input.enabled;
        }
        if (input.featured !== undefined) {
            if (!this.model.schema.path("featured"))
                throw ApiError.badRequest("This content type cannot be featured");
            patch.featured = input.featured;
        }
        if (Object.keys(patch).length === 0)
            throw ApiError.badRequest("Nothing to update");
        return this.update(id, patch, userId);
    }
}
//# sourceMappingURL=crud.service.js.map