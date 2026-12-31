/** Internal integration-fixture creation: recover known mailboxes on setup failure. */
import type { NowTempMail } from "./client.js";
import { NowTempMailError } from "./errors.js";
import type { MailboxNotReadyError } from "./errors.js";
import type { Mailbox } from "./mailbox.js";
import type { CreateMailboxParams } from "./types.js";

export async function createFixtureMailbox(
  ntm: NowTempMail,
  params: CreateMailboxParams,
): Promise<Mailbox> {
  try {
    return await ntm.mailboxes.create(params);
  } catch (error) {
    // No fixture owns the handle yet. Never retry creation or mask the error.
    if (NowTempMailError.is(error) && error.code === "mailbox_not_ready") {
      const mailbox = (error as MailboxNotReadyError).mailbox;
      if (typeof mailbox?.delete === "function") {
        try {
          await mailbox.delete();
        } catch {
          // Cleanup is best-effort; preserve the original readiness failure.
        }
      }
    }
    throw error;
  }
}
