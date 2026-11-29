/**
 * Aligns the already-imported destinations with https://srilankatoursdriver.com/destination-list/
 * (listing order, English name spelling, card image), using migration/zip/raw/destinations.json.
 *
 *   npx tsx migration/zip/scripts/align-destinations.ts            # dry run – reads MongoDB, prints the plan
 *   npx tsx migration/zip/scripts/align-destinations.ts --apply    # uploads changed images to Cloudinary and writes MongoDB
 *
 * Unlike a full `import.ts --apply`, only `order`, `name`, `heroMedia` and `seo.seoTitle` of existing
 * destinations are touched – descriptions, gallery, categories, slugs and other content stay as edited
 * in the admin. When the English name changes, the stored source hashes of up-to-date translations are
 * re-stamped so localized names keep showing (otherwise they would fall back to English as "outdated").
 */
import fs from "node:fs";
import path from "node:path";
import { connectDatabase, disconnectDatabase } from "../../../backend/src/config/db.js";
import { env } from "../../../backend/src/config/env.js";
import { Destination, Media, Translation } from "../../../backend/src/models/index.js";
import { uploadImage } from "../../../backend/src/services/cloudinary/index.js";
import { CACHE_TAGS, revalidateFrontend } from "../../../backend/src/services/revalidate.service.js";
import { TRANSLATABLE, extractFields } from "../../../backend/src/services/translation/registry.js";
import { hashFields, sha256, slugify } from "../../../backend/src/utils/helpers.js";

const APPLY = process.argv.includes("--apply");
const SITE = path.resolve("../migrate");
const RAW = path.resolve("migration/zip/raw");

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = Record<string, any>;
const DESTS: Any[] = JSON.parse(fs.readFileSync(path.join(RAW, "destinations.json"), "utf8")).en.TOURS;

/** Same deterministic public id as import.ts, so already-uploaded images are reused. */
async function media(src: string, alt: string): Promise<Any> {
  const name = `zip-${slugify(src.replace(/\.[a-z0-9]+$/i, ""))}`;
  const publicId = `${env.CLOUDINARY_ROOT_FOLDER}/destinations/${name}`;
  let doc: Any | null = await Media.findOne({ publicId }).lean();
  if (!doc) {
    if (!APPLY) return { publicId, alt };
    const file = path.join(SITE, "public", decodeURI(src));
    if (!fs.existsSync(file)) throw new Error(`missing file ${file}`);
    const asset = await uploadImage(file, "destinations", { publicId: name, originalName: path.basename(file) });
    doc = await Media.findOneAndUpdate(
      { publicId: asset.publicId },
      { $set: { ...asset, altText: alt, title: alt, tags: ["migrated", "destinations"] } },
      { upsert: true, returnDocument: "after" },
    ).lean();
  }
  return { mediaId: doc!._id, publicId: doc!.publicId, url: doc!.secureUrl, resourceType: doc!.resourceType, format: doc!.format, width: doc!.width, height: doc!.height, alt };
}

const decode = (k: string) => k.replace(/~/g, ".");
const encode = (k: string) => k.replace(/\./g, "~");
const toRecord = (m: unknown): Record<string, string> =>
  Object.fromEntries((m instanceof Map ? [...m.entries()] : Object.entries((m ?? {}) as Record<string, string>)).map(([k, v]) => [decode(String(k)), String(v)]));

await connectDatabase();
try {
  const fields = TRANSLATABLE.destination.fields;
  let changed = 0;
  for (const [i, d] of DESTS.entries()) {
    const slug = slugify(d.id);
    const current: Any | null = await Destination.findOne({ slug }).lean();
    if (!current) {
      console.log(`! ${slug}: not in the database – run import.ts first`);
      continue;
    }
    const heroMedia = await media(d.image, d.title);
    const set: Any = {};
    if (current.order !== i + 1) set.order = i + 1;
    if (current.name !== d.title) set.name = d.title;
    if (current.seo?.seoTitle !== d.title) set["seo.seoTitle"] = d.title;
    if (current.heroMedia?.publicId !== heroMedia.publicId) set.heroMedia = heroMedia;
    if (!Object.keys(set).length) {
      console.log(`= ${slug}`);
      continue;
    }
    changed++;
    const show = { ...set, ...(set.heroMedia ? { heroMedia: `${current.heroMedia?.publicId} → ${heroMedia.publicId}` } : {}) };
    if (set.order) show.order = `${current.order} → ${set.order}`;
    if (set.name) show.name = `${current.name} → ${set.name}`;
    console.log(`~ ${slug}`, JSON.stringify(show));

    // Re-stamp translations that were current for the old English text of the renamed fields.
    const before = extractFields(current, fields);
    const after = extractFields({ ...current, name: d.title, seo: { ...current.seo, seoTitle: d.title } }, fields);
    const renamed = Object.keys(after).filter((p) => before[p] !== undefined && before[p] !== after[p]);
    const rows: Any[] = renamed.length ? await Translation.find({ entityType: "destination", entityId: current._id }).lean() : [];
    for (const row of rows) {
      const hashes = toRecord(row.sourceHashes);
      const fresh = renamed.filter((p) => hashes[p] === sha256(before[p]));
      if (!fresh.length) continue;
      console.log(`    translation ${row.locale}: keep ${fresh.join(", ")}`);
      if (!APPLY) continue;
      const update: Any = { sourceHash: hashFields(after) };
      for (const p of fresh) update[`sourceHashes.${encode(p)}`] = sha256(after[p]);
      await Translation.updateOne({ _id: row._id }, { $set: update });
    }
    if (APPLY) await Destination.updateOne({ _id: current._id }, { $set: set }, { runValidators: true });
  }
  console.log(`\n${changed} destination(s) ${APPLY ? "updated" : "would change (dry run – pass --apply to write)"}`);
  if (APPLY && changed) {
    revalidateFrontend(CACHE_TAGS.destinations, CACHE_TAGS.translations);
    await new Promise((r) => setTimeout(r, 1500)); // let the debounced revalidation request go out
  }
} finally {
  await disconnectDatabase();
}
