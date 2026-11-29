import "server-only";
import { getGmailRefreshToken, getTitanPassword, requireAccount } from "./accounts";
import { GmailEmailProvider } from "./gmail-provider";
import type { EmailProvider } from "./types";
import { TitanEmailProvider } from "./titan-provider";

export async function createProviderForAccount(accountId: string): Promise<EmailProvider> {
  const account = await requireAccount(accountId);
  if (account.provider === "titan") {
    const password = await getTitanPassword(account);
    return new TitanEmailProvider({ accountId: account._id, emailAddress: account.emailAddress, displayName: account.displayName, password, appendSent: account.appendSent === true });
  }
  const refreshToken = await getGmailRefreshToken(account);
  return new GmailEmailProvider({ accountId: account._id, emailAddress: account.emailAddress, displayName: account.displayName, refreshToken });
}
