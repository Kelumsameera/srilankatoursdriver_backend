import "server-only";
import { requireAccount } from "./accounts";
import { createProviderForAccount } from "./provider-factory";
import { sendEmail } from "./send";
import type { EmailAdmin } from "./auth";
import type { EmailAddress, SendEmailAttachment } from "./types";

export interface ResendCommand {
  accountId: string;
  messageId: string;
  folder?: string;
  to?: EmailAddress[] | string | string[];
  appendSignature?: boolean;
  confirmed: boolean;
  idempotencyKey: string;
}

/** Re-send an already-sent message from the provider mailbox, without using Express. */
export async function resendMessage(admin: EmailAdmin, command: ResendCommand) {
  const account = await requireAccount(command.accountId);
  const provider = await createProviderForAccount(command.accountId);
  try {
    const original = await provider.getMessage({ folder: command.folder ?? "Sent", id: command.messageId });
    const attachments: SendEmailAttachment[] = [];
    for (const meta of original.attachments) {
      try {
        const attachment = await provider.getAttachment({ folder: original.folder, messageId: original.id, attachmentId: meta.id ?? meta.providerAttachmentId ?? meta.filename });
        attachments.push({ filename: attachment.filename, contentType: attachment.contentType, content: attachment.content, ...(attachment.contentId ? { cid: attachment.contentId } : {}), ...(attachment.inline ? { inline: true } : {}) });
      } catch {
        // Skip attachments that cannot be re-downloaded; never invent content.
      }
    }
    return sendEmail(admin, {
      accountId: command.accountId,
      from: { address: account.emailAddress, name: account.displayName },
      to: command.to ?? original.to,
      cc: original.cc,
      bcc: [],
      subject: original.subject || "(no subject)",
      html: original.html,
      text: original.text,
      attachments,
      ...(original.messageId ? { references: [original.messageId] } : {}),
      ...(original.threadId ? { threadId: original.threadId } : {}),
      appendSignature: command.appendSignature ?? false,
      confirmed: command.confirmed,
      idempotencyKey: command.idempotencyKey,
    });
  } finally {
    await provider.close();
  }
}
