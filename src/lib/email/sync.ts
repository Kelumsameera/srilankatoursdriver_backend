import "server-only";
import { emailCollection, ensureEmailIndexes } from "./mongo";
import { createProviderForAccount } from "./provider-factory";
import { setAccountStatus, setAccountUnread } from "./accounts";

interface SyncStateDoc {
  accountId: string;
  folder: string;
  uidValidity?: string;
  lastUid?: string;
  historyId?: string;
  lastSyncAt?: Date;
  updatedAt: Date;
}

/** Manual + polling-safe synchronization. Short-lived provider connections; no serverless IMAP IDLE. */
export async function syncAccount(accountId: string): Promise<{ ok: boolean; message: string; unread: number }> {
  await ensureEmailIndexes();
  const provider = await createProviderForAccount(accountId);
  try {
    const test = await provider.testConnection();
    if (!test.ok) {
      await setAccountStatus(accountId, "error", test.message);
      return { ok: false, message: test.message, unread: 0 };
    }
    const folders = await provider.listFolders();
    const unread = folders.reduce((sum, folder) => sum + (folder.unread ?? 0), 0);
    const states = await emailCollection<SyncStateDoc>("email_sync_state");
    const now = new Date();
    for (const folder of folders) {
      await states.updateOne(
        { accountId, folder: folder.path },
        { $set: { accountId, folder: folder.path, ...(folder.uidValidity ? { uidValidity: folder.uidValidity } : {}), lastSyncAt: now, updatedAt: now } },
        { upsert: true },
      );
    }
    await setAccountUnread(accountId, unread);
    await setAccountStatus(accountId, "connected");
    return { ok: true, message: "Synchronization completed", unread };
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 240) : "Synchronization failed";
    await setAccountStatus(accountId, "error", message);
    return { ok: false, message, unread: 0 };
  } finally {
    await provider.close();
  }
}
