import { pathToFileURL } from "node:url";
import { Booking } from "../models/Booking.js";
import { connectDatabase, disconnectDatabase } from "../config/db.js";

/** Backfills only legacy status/price fields. The marker makes apply idempotent and rollback conditional on no later edits. */
export async function backfillCrmV2(apply = false, rollback = false) {
  let eligible = 0;
  let changed = 0;
  let skipped = 0;
  const cursor = Booking.collection.find(
    rollback
      ? { "crmMigration.version": 2 }
      : { "crmMigration.version": { $ne: 2 } },
  );
  for await (const row of cursor) {
    if (rollback) {
      const backup = row.crmMigration as {
        baseVersion: number;
        previousStatus: string;
        addedTotal: boolean;
      };
      if ((row.__v ?? 0) !== backup.baseVersion + 1) {
        skipped += 1;
        continue;
      }
      eligible += 1;
      if (apply) {
        const unset: Record<string, string> = { crmMigration: "" };
        if (backup.addedTotal) unset.totalPrice = "";
        const result = await Booking.collection.updateOne(
          { _id: row._id, __v: backup.baseVersion + 1 },
          {
            $set: { status: backup.previousStatus },
            $unset: unset,
            $inc: { __v: 1 },
          },
        );
        changed += result.modifiedCount;
      }
    } else {
      eligible += 1;
      if (apply) {
        const baseVersion = row.__v ?? 0;
        const addedTotal =
          row.totalPrice == null && typeof row.quotedAmount === "number";
        const result = await Booking.collection.updateOne(
          {
            _id: row._id,
            "crmMigration.version": { $ne: 2 },
            ...(row.__v === undefined
              ? { __v: { $exists: false } }
              : { __v: baseVersion }),
          },
          {
            $set: {
              ...(row.status === "pending" ? { status: "quoted" } : {}),
              ...(addedTotal ? { totalPrice: row.quotedAmount } : {}),
              crmMigration: {
                version: 2,
                baseVersion,
                previousStatus: row.status,
                addedTotal,
                appliedAt: new Date(),
              },
            },
            $inc: { __v: 1 },
          },
        );
        changed += result.modifiedCount;
        if (!result.modifiedCount) skipped += 1;
      }
    }
  }
  return { dryRun: !apply, rollback, eligible, changed, skipped };
}
async function main() {
  await connectDatabase();
  try {
    console.log(
      JSON.stringify(
        await backfillCrmV2(
          process.argv.includes("--apply"),
          process.argv.includes("--rollback"),
        ),
      ),
    );
  } finally {
    await disconnectDatabase();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  void main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Migration failed");
    process.exitCode = 1;
  });
