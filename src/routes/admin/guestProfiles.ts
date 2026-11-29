import { Router, type Request } from "express";
import { z } from "zod";
import mongoose from "mongoose";
import { requirePermission as can } from "../../middleware/authenticate.js";
import { validate } from "../../middleware/validate.js";
import { Customer } from "../../models/Customer.js";
import { CrmContact } from "../../models/CrmContact.js";
import { customerProfileBody } from "../../validations/crm-workspace.js";
import { loadCrmHistory, resolveCrmMetadata } from "../../services/crm-profile.service.js";
import { logActivity } from "../../services/activity.service.js";
import { supportsTransactions } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { ok } from "../../utils/response.js";
export const guestProfiles = Router();
const params = validate({ params: z.object({ email: z.email() }) });
const emailOf = (req: Request) => String(req.params.email).toLowerCase();
guestProfiles.get(
  "/:email",
  can("customers:read"),
  params,
  async (req, res) => {
    const email = emailOf(req);
    const account = await Customer.findOne({ email })
      .select(
        "name email phone whatsapp country tags crmNotes aliases mergedInto crmProfileUpdatedAt",
      )
      .lean();
    const guest = await CrmContact.findOne({ email }).lean();
    const contact = account ? resolveCrmMetadata(account, guest) : guest;
    const profile = contact ?? {
      email,
      name: email,
      phone: "",
      whatsapp: "",
      country: "",
      tags: [],
      crmNotes: "",
      aliases: [],
    };
    const history = await loadCrmHistory(
      req.user!.permissions,
      [email, ...(profile.aliases ?? [])],
      account ? String(account._id) : undefined,
      profile.phone ?? undefined,
    );
    return ok(res, {
      customer: profile,
      accountId: account ? String(account._id) : undefined,
      ...history,
    });
  },
);
guestProfiles.patch(
  "/:email",
  can("customers:update"),
  params,
  validate({ body: customerProfileBody }),
  async (req, res) => {
    const email = emailOf(req);
    const payload = req.validated?.body as z.infer<typeof customerProfileBody>;
    const account = await Customer.findOne({ email }).select("_id").lean();
    if (account)
      await Customer.updateOne(
        { _id: account._id },
        { $set: { ...payload, crmProfileUpdatedAt: new Date() } },
        { runValidators: true },
      );
    else
      await CrmContact.findOneAndUpdate(
        { email },
        { $set: payload, $setOnInsert: { email } },
        { upsert: true, runValidators: true },
      );
    await logActivity(req, {
      action: "update",
      entity: "customer",
      summary: `Updated guest CRM profile ${email}`,
    });
    return ok(res, { saved: true });
  },
);
guestProfiles.post(
  "/:email/merge",
  can("customers:update", "customers:delete"),
  params,
  validate({ body: z.object({ source: z.email() }) }),
  async (req, res) => {
    const target = emailOf(req);
    const source = (
      req.validated?.body as { source: string }
    ).source.toLowerCase();
    if (source === target)
      throw ApiError.badRequest("Choose a different email address");
    if (!(await supportsTransactions()))
      throw ApiError.conflict(
        "Safe merging requires MongoDB replica-set transactions. No records changed.",
      );
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        if (await Customer.exists({ email: source }).session(session))
          throw ApiError.badRequest(
            "Use the registered customer's profile to merge website accounts",
          );
        const from = await CrmContact.findOne({ email: source }).session(
          session,
        );
        const account = await Customer.findOne({ email: target }).session(
          session,
        );
        const into =
          account ??
          (await CrmContact.findOne({ email: target }).session(session));
        if (
          !from ||
          !into ||
          from.mergedIntoEmail ||
          ("mergedIntoEmail" in into && into.mergedIntoEmail)
        )
          throw ApiError.badRequest(
            "Save both guest profiles first and choose unmerged profiles",
          );
        const digits = (value: string | null | undefined) =>
          (value ?? "").replace(/\D/g, "");
        if (!digits(from.phone) || digits(from.phone) !== digits(into.phone))
          throw ApiError.badRequest("Profiles must share a phone number");
        into.aliases = [
          ...new Set([
            ...(into.aliases ?? []),
            source,
            ...(from.aliases ?? []),
          ]),
        ];
        into.tags = [...new Set([...(into.tags ?? []), ...(from.tags ?? [])])];
        into.crmNotes = [into.crmNotes, from.crmNotes]
          .filter(Boolean)
          .join("\n")
          .slice(0, 10000);
        await into.save({ session });
        from.mergedIntoEmail = target;
        await from.save({ session });
      });
    } finally {
      await session.endSession();
    }
    await logActivity(req, {
      action: "update",
      entity: "customer",
      summary: `Merged guest CRM identity ${source} into ${target}; original requests retained`,
    });
    return ok(res, { target });
  },
);
