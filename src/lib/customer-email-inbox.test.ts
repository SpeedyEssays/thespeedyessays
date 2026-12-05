// @vitest-environment node
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { afterEach, expect, it, vi } from "vitest";
import { accessGmailInbox, sendGmail } from "./gmail-sender.server";
import { renderCustomerEmailReply } from "./order-email.server";

const script = readFileSync(
  new URL("../../scripts/gmail-sender/Code.gs", import.meta.url),
  "utf8",
);
const config = {
  url: "https://script.google.com/macros/s/demo/exec",
  secret: "a".repeat(64),
};
const mailbox = "info.speedypaper@gmail.com";
const customer = "customer@example.test";
const subject = "SpeedyEssays · Clarification needed for order SE-48001";
const threadId = "tracked-thread";

function message(
  id: string,
  from: string,
  text: string,
  extra: Record<string, string> = {},
) {
  return {
    id,
    internalDate: Date.parse("2026-12-05T00:00:00Z"),
    payload: {
      mimeType: "text/plain",
      headers: Object.entries({
        From: from,
        Subject: subject,
        "Message-ID": `<${id}@example.test>`,
        ...extra,
      }).map(([name, value]) => ({ name, value })),
      body: { data: Buffer.from(text).toString("base64url") },
    },
  };
}

function gmailFixture(owner = mailbox, hasGmail = true) {
  const saved = new Map([["SPEEDYESSAYS_EMAIL_SECRET", config.secret]]);
  const apiSend = vi
    .fn<(_email: { raw: string; threadId?: string }) => { threadId: string }>()
    .mockReturnValue({ threadId });
  const regularSend = vi.fn();
  const thread = {
    messages: [
      message("sent", mailbox, "Please clarify the citation style.", {
        To: customer,
        "X-SpeedyEssays-Order-Email": "1",
      }),
      message(
        "reply",
        customer,
        "Please use MLA.\n\nOn Friday Support wrote:\n>old email",
      ),
      message("unrelated", "other@example.test", "Unrelated content"),
    ],
  };
  const context = {
    Gmail: hasGmail
      ? {
          Users: {
            getProfile: () => ({ emailAddress: owner }),
            Messages: { list: () => ({ messages: [] }), send: apiSend },
            Threads: { get: () => thread },
          },
        }
      : undefined,
    Utilities: {
      Charset: { UTF_8: "UTF-8" },
      base64Encode: (value: string | Uint8Array) =>
        Buffer.from(value as string).toString("base64"),
      base64EncodeWebSafe: (value: string) =>
        Buffer.from(value).toString("base64url"),
      base64DecodeWebSafe: (value: string) => Buffer.from(value, "base64url"),
      computeHmacSha256Signature: (body: string, key: string) =>
        createHmac("sha256", key).update(body).digest(),
      newBlob: (value: Buffer) => ({
        getDataAsString: () => value.toString("utf8"),
      }),
      getUuid: () => "example-boundary",
    },
    ContentService: {
      createTextOutput: (output: string) => ({ setMimeType: () => output }),
      MimeType: { JSON: "json" },
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => true,
        releaseLock: () => undefined,
      }),
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (key: string) => saved.get(key),
        getProperties: () => Object.fromEntries(saved),
        setProperty: (key: string, value: string) => saved.set(key, value),
        deleteProperty: (key: string) => saved.delete(key),
      }),
    },
    MailApp: { getRemainingDailyQuota: () => 100, sendEmail: regularSend },
  };
  const doPost: (event: { postData: { contents: string } }) => string =
    runInNewContext(script + "\ndoPost", context);
  vi.stubGlobal(
    "fetch",
    async (_: unknown, options: RequestInit) =>
      new Response(doPost({ postData: { contents: String(options.body) } })),
  );
  return { apiSend, regularSend, thread };
}

afterEach(() => vi.unstubAllGlobals());

it("records the sent thread once, shows the customer’s reply, and sends a branded reply in that Gmail thread", async () => {
  const { apiSend } = gmailFixture();
  const orderEmail = {
    id: "order-email-example",
    to: customer,
    subject,
    text: "Please clarify the citation style.",
  };
  const record = vi.fn().mockResolvedValue(undefined);
  await expect(sendGmail(config, orderEmail, record)).resolves.toBe("queued");
  await expect(sendGmail(config, orderEmail, record)).resolves.toBe("queued");
  expect(record).toHaveBeenNthCalledWith(1, threadId);
  expect(record).toHaveBeenNthCalledWith(2, threadId);
  expect(apiSend).toHaveBeenCalledTimes(1);
  await expect(
    accessGmailInbox(config, {
      action: "inbox-thread",
      threadId,
      to: customer,
    }),
  ).resolves.toMatchObject({
    status: "ready",
    messages: [
      { from: "support", text: "Please clarify the citation style." },
      { from: "customer", text: "Please use MLA." },
    ],
  });
  const reply = renderCustomerEmailReply(
    {
      code: "SE-48001",
      note: "Thanks. We’ll use MLA.",
      supportName: "Debra",
    },
    "https://orders.example.test",
  );
  expect(reply.html).toContain("Debra Support:");
  expect(reply.html).toContain("A reply from SpeedyEssays Support");
  await expect(
    accessGmailInbox(config, {
      action: "inbox-reply",
      threadId,
      to: customer,
      id: "thread-reply-example",
      ...reply,
    }),
  ).resolves.toMatchObject({ status: "queued", threadId });
  const outgoing = apiSend.mock.calls[1][0];
  expect(outgoing.threadId).toBe(threadId);
  expect(Buffer.from(outgoing.raw, "base64url").toString()).toContain(
    "In-Reply-To: <reply@example.test>",
  );
  expect(Buffer.from(outgoing.raw, "base64url").toString()).toContain(
    "References: <reply@example.test>",
  );
});

it("leaves ordinary sending available when Gmail inbox access is absent", async () => {
  const { regularSend, apiSend } = gmailFixture(mailbox, false);
  const record = vi.fn();
  await expect(
    sendGmail(
      config,
      { id: "old-mail", to: customer, subject, text: "Hi" },
      record,
    ),
  ).resolves.toBe("queued");
  expect(regularSend).toHaveBeenCalledOnce();
  expect(apiSend).not.toHaveBeenCalled();
  expect(record).not.toHaveBeenCalled();
});

it("refuses unrelated Gmail threads and prevents the writer mailbox from reading the customer inbox", async () => {
  const { thread } = gmailFixture();
  thread.messages = thread.messages.slice(1);
  const request = { action: "inbox-thread", threadId, to: customer } as const;
  await expect(accessGmailInbox(config, request)).resolves.toMatchObject({
    status: "invalid",
  });
  gmailFixture("admin.writerswave@gmail.com");
  await expect(accessGmailInbox(config, request)).resolves.toMatchObject({
    status: "access-denied",
  });
});
