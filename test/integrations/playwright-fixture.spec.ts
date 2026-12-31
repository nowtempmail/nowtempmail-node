/**
 * Real Playwright runner regression; no browser or live API needed.
 * Run from npm-package: npx playwright test test/integrations/playwright-fixture.spec.ts --workers=1
 */
import { test, expect } from "../../src/playwright/index.js";
import { MOCK_KEY, createMockApi } from "../helpers/mock-api.js";

const api = createMockApi({ now: () => Date.now() });
const sameSecond = Math.floor(Date.now() / 1_000) + 60;
let address: string;

test.use({ ntmOptions: { apiKey: MOCK_KEY, fetch: api.fetch } });
test.describe.configure({ mode: "serial" });

test("first shared inbox use follows fixture setup", async ({ inbox }) => {
  address = inbox.address;
  api.deliver(address, { verificationCodes: ["111111"], receivedAt: sameSecond });
  await expect(inbox.waitForCode()).resolves.toBe("111111");
});

test("auto setup excludes previous message IDs even with identical timestamps", async ({ inbox }) => {
  expect(inbox.address).toBe(address);
  // This is the first user action. A snapshot taken on first wait rather than
  // during fixture setup would erroneously suppress the code below.
  await expect(inbox.waitForCode({ timeoutMs: 100, pollIntervalMs: 10 }))
    .rejects.toMatchObject({ code: "timeout" });
  api.deliver(address, { verificationCodes: ["222222"], receivedAt: sameSecond });
  await expect(inbox.waitForCode()).resolves.toBe("222222");
});

let expiredMailbox: NonNullable<ReturnType<typeof api.state.mailboxes.get>>;

test("simulate shared mailbox expiry after a successful test", async ({ inbox }) => {
  expiredMailbox = api.state.mailboxes.get(inbox.address)!;
  api.state.mailboxes.delete(inbox.address);
});

test("unrelated tests continue even if shared baseline reads fail", () => {
  expect(api.state.mailboxes.has(address)).toBe(false);
});

test("freshInbox remains independent of a shared snapshot failure", async ({ freshInbox }) => {
  api.deliver(freshInbox.address, { verificationCodes: ["333333"] });
  await expect(freshInbox.waitForCode()).resolves.toBe("333333");
});

test("shared waits fail closed after a snapshot failure", async ({ inbox }) => {
  // Simulate recovery after setup failed. Timestamp-only fallback would now
  // accept old mail; the shared wrapper must still reject this test's waits.
  api.state.mailboxes.set(address, expiredMailbox);
  await expect(inbox.waitForCode({ timeoutMs: 100 })).rejects.toMatchObject({ code: "config_error" });
  await expect(inbox.waitForMessage({ timeoutMs: 100 })).rejects.toMatchObject({ code: "config_error" });
});

test("next test resets failure and captures a new successful baseline", async ({ inbox }) => {
  api.deliver(inbox.address, { verificationCodes: ["444444"], receivedAt: sameSecond });
  await expect(inbox.waitForCode()).resolves.toBe("444444");
});
