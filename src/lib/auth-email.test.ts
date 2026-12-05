// @vitest-environment node
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AuthEmailDelivery } from "./auth-email-delivery.server";
import { receiveAuthEmail } from "./auth-email.server";
import { customerWelcomeMessage } from "./customer-welcome.server";
import type { GmailMessage } from "./gmail-sender.server";
import {
  writerApprovalMessage,
  writerBlockMessage,
  writerDeclineMessage,
} from "./writer-account-email.server";

const db = vi.hoisted(() => ({ execute: vi.fn() }));
vi.mock("../../db", () => ({ getDb: () => db }));

const signingKey = Buffer.alloc(32, 9);
const firstHash = "pkce_" + "a".repeat(56);
const secondHash = "b".repeat(56);
const accountId = "4549c525-b7a6-4a46-bd75-f2eea29e2f65";
const writerScript = "https://script.google.com/macros/s/writer/exec";
const customerScript = "https://script.google.com/macros/s/sample/exec";

beforeEach(() => {
  db.execute.mockReset().mockResolvedValue({ rows: [] });
  vi.stubEnv("SITE_ORIGIN", "https://orders.example.test");
  vi.stubEnv("SPEEDYESSAYS_EMAIL_URL", customerScript);
  vi.stubEnv("SPEEDYESSAYS_EMAIL_SECRET", "f".repeat(64));
  vi.stubEnv(
    "SUPABASE_EMAIL_HOOK_SECRET",
    `v1,whsec_${signingKey.toString("base64")}`,
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function connectWriterFixture(url = writerScript) {
  vi.stubEnv("WRITERSWAVE_ORIGIN", "https://app.writerswave.example.test");
  vi.stubEnv("WRITERSWAVE_EMAIL_URL", url);
  vi.stubEnv("WRITERSWAVE_EMAIL_SECRET", "b".repeat(64));
}

function eventRequest(
  action: string,
  signed = true,
  userMetadata?: unknown,
  {
    roles,
    redirect = "https://untrusted.example.test/",
    userId,
    invitedAt,
  }: {
    roles?: string[];
    redirect?: string | null;
    userId?: string;
    invitedAt?: string;
  } = {},
) {
  const id = "msg_test";
  const timestamp = Math.floor(Date.now() / 1000);
  const body = JSON.stringify({
    user: {
      id: userId,
      invited_at: invitedAt,
      email: "old@example.test",
      new_email: "new@example.test",
      user_metadata: userMetadata,
      app_metadata: roles ? { roles } : undefined,
    },
    email_data: {
      email_action_type: action,
      token_hash: firstHash,
      token_hash_new: secondHash,
      redirect_to: redirect ?? undefined,
    },
  });
  const signature = createHmac("sha256", signed ? signingKey : "wrong")
    .update(`${id}.${timestamp}.${body}`)
    .digest("base64");
  return new Request("https://orders.example.test/api/auth-email", {
    method: "POST",
    headers: {
      "webhook-id": id,
      "webhook-timestamp": String(timestamp),
      "webhook-signature": `v1,${signature}`,
    },
    body,
  });
}

async function runQueuedDelivery(_id: string, messages: GmailMessage[]) {
  const saved = new Map<string, unknown>();
  const storage = {
    get: async <T>(key: string) => saved.get(key) as T | undefined,
    put: async (key: string, value: unknown) => {
      saved.set(key, value);
    },
    setAlarm: vi
      .fn<(time: number) => Promise<void>>()
      .mockResolvedValue(undefined),
  };
  const delivery = new AuthEmailDelivery({
    storage: {
      ...storage,
      delete: async (key) => saved.delete(key),
      transaction: async (apply) => apply(storage),
    },
  });
  await delivery.fetch(
    new Request("https://auth-email.internal/", {
      method: "POST",
      body: JSON.stringify(messages),
    }),
  );
  await delivery.alarm();
}

it("queues a branded confirmation from the dedicated writer sender with the writer site's link", async () => {
  vi.stubEnv("WRITERSWAVE_ORIGIN", "https://app.writerswave.example.test");
  vi.stubEnv(
    "WRITERSWAVE_EMAIL_URL",
    "https://script.google.com/macros/s/writer/exec",
  );
  vi.stubEnv("WRITERSWAVE_EMAIL_SECRET", "b".repeat(64));
  const enqueue =
    vi.fn<(id: string, messages: GmailMessage[]) => Promise<void>>();
  const response = await receiveAuthEmail(
    eventRequest(
      "signup",
      true,
      { full_name: "Morgan" },
      { roles: ["writer"] },
    ),
    enqueue,
  );
  expect(response.status).toBe(200);
  const mail = enqueue.mock.calls[0][1][0];
  expect(mail).toMatchObject({
    subject: "Welcome to WritersWave",
    sender: "writerswave",
  });
  expect(mail.text).toContain(
    "https://app.writerswave.example.test/account#token_hash=" +
      firstHash +
      "&type=signup",
  );
  expect(mail.html).toContain("What happens next");
  expect(JSON.stringify(mail)).not.toMatch(
    /SpeedyEssays|untrusted\.example\.test|Customer Portal/,
  );
});

it("uses the writer recovery link and preserves the main site link for a staff recovery", async () => {
  vi.stubEnv("WRITERSWAVE_ORIGIN", "https://app.writerswave.example.test");
  vi.stubEnv(
    "WRITERSWAVE_EMAIL_URL",
    "https://script.google.com/macros/s/writer/exec",
  );
  vi.stubEnv("WRITERSWAVE_EMAIL_SECRET", "b".repeat(64));
  const enqueue =
    vi.fn<(id: string, messages: GmailMessage[]) => Promise<void>>();
  const writer = await receiveAuthEmail(
    eventRequest("recovery", true, {}, { roles: ["writer"] }),
    enqueue,
  );
  const staff = await receiveAuthEmail(
    eventRequest(
      "recovery",
      true,
      { registration_portal: "writerswave" },
      { roles: ["admin"] },
    ),
    enqueue,
  );
  expect([writer.status, staff.status]).toEqual([200, 200]);
  expect(enqueue.mock.calls[0][1][0].text).toContain(
    "https://app.writerswave.example.test/account#token_hash=",
  );
  expect(enqueue.mock.calls[1][1][0].text).toContain(
    "https://orders.example.test/account#token_hash=",
  );
  expect(enqueue.mock.calls[1][1][0].sender).toBe("speedyessays");
});

it.each(["invite", "signup"])(
  "queues a WritersWave password setup link for a writer invitation (%s)",
  async (action) => {
    connectWriterFixture();
    const enqueue =
      vi.fn<(id: string, messages: GmailMessage[]) => Promise<void>>();
    const response = await receiveAuthEmail(
      eventRequest(
        action,
        true,
        { registration_portal: "writerswave", full_name: "Taylor Reed" },
        {
          redirect: "https://app.writerswave.example.test/account",
          userId: accountId,
          invitedAt: action === "signup" ? "2026-12-05T16:50:40Z" : undefined,
        },
      ),
      enqueue,
    );
    expect(response.status).toBe(200);
    const mail = enqueue.mock.calls[0][1][0];
    expect(mail).toMatchObject({
      subject: "Your WritersWave invitation",
      sender: "writerswave",
    });
    expect(mail.text).toContain("Set your password");
    expect(mail.text).toContain(
      "https://app.writerswave.example.test/account#token_hash=" +
        firstHash +
        "&type=invite",
    );
    expect(mail.text).toContain("three writing samples");
    expect(mail.html).not.toContain("SpeedyEssays");
  },
);

it.each([
  null,
  "",
  "https://orders.example.test/",
  "https://another.example.test/account",
  "https://app.writerswave.example.test/account",
])(
  "brands a new writer signup before its role is visible (redirect %s)",
  async (redirect) => {
    connectWriterFixture();
    const enqueue =
      vi.fn<(id: string, messages: GmailMessage[]) => Promise<void>>();
    const response = await receiveAuthEmail(
      eventRequest(
        "signup",
        true,
        { registration_portal: "writerswave" },
        { redirect, userId: accountId },
      ),
      enqueue,
    );
    expect(response.status).toBe(200);
    const mail = enqueue.mock.calls[0][1][0];
    expect(mail).toMatchObject({
      sender: "writerswave",
      subject: "Welcome to WritersWave",
    });
    expect(mail.text).toContain(
      "https://app.writerswave.example.test/account#",
    );
    expect(JSON.stringify(mail)).not.toMatch(
      /SpeedyEssays|orders\.example\.test/,
    );
  },
);

it("uses the stored writer role for a roleless password reset event", async () => {
  connectWriterFixture();
  db.execute.mockResolvedValueOnce({ rows: [{ audience: "writerswave" }] });
  const enqueue =
    vi.fn<(id: string, messages: GmailMessage[]) => Promise<void>>();
  const response = await receiveAuthEmail(
    eventRequest("recovery", true, {}, { userId: accountId, redirect: null }),
    enqueue,
  );
  expect(response.status).toBe(200);
  expect(enqueue.mock.calls[0][1][0]).toMatchObject({
    sender: "writerswave",
    subject: "Reset your WritersWave password",
  });
});

it("does not email either brand when an existing customer account is submitted as a new writer signup", async () => {
  connectWriterFixture();
  db.execute.mockResolvedValueOnce({ rows: [{ audience: "speedyessays" }] });
  const enqueue = vi.fn();
  const response = await receiveAuthEmail(
    eventRequest(
      "signup",
      true,
      { registration_portal: "writerswave" },
      { userId: accountId, redirect: null },
    ),
    enqueue,
  );
  expect(response.status).toBe(400);
  expect(enqueue).not.toHaveBeenCalled();
});

it("does not send a customer password reset from a request on the writer portal", async () => {
  connectWriterFixture();
  db.execute.mockResolvedValueOnce({ rows: [{ audience: "speedyessays" }] });
  const enqueue = vi.fn();
  const response = await receiveAuthEmail(
    eventRequest(
      "recovery",
      true,
      {},
      {
        userId: accountId,
        redirect: "https://app.writerswave.example.test/account?recovery=true",
      },
    ),
    enqueue,
  );
  expect(response.status).toBe(400);
  expect(enqueue).not.toHaveBeenCalled();
});

it("hands signup confirmations to separate Gmail deployments with their own branding", async () => {
  connectWriterFixture();
  const send = vi
    .fn<typeof fetch>()
    .mockImplementation(async () => Response.json({ status: "queued" }));
  vi.stubGlobal("fetch", send);
  const writer = await receiveAuthEmail(
    eventRequest(
      "signup",
      true,
      { registration_portal: "writerswave" },
      { userId: accountId, redirect: "https://orders.example.test/" },
    ),
    runQueuedDelivery,
  );
  const customer = await receiveAuthEmail(
    eventRequest("signup", true, {}, { userId: accountId, redirect: null }),
    runQueuedDelivery,
  );
  expect([writer.status, customer.status]).toEqual([200, 200]);
  expect(send.mock.calls.map(([url]) => url)).toEqual([
    writerScript,
    customerScript,
  ]);
  const payloads = send.mock.calls.map(([, request]) =>
    JSON.parse(JSON.parse(String(request?.body)).payload),
  );
  expect(payloads[0]).toMatchObject({
    action: "send",
    sender: "writerswave",
    subject: "Welcome to WritersWave",
  });
  expect(payloads[0].text).not.toContain("SpeedyEssays");
  expect(payloads[0].text).toContain(
    "https://app.writerswave.example.test/account#",
  );
  expect(payloads[1]).toMatchObject({
    action: "send",
    sender: "speedyessays",
    subject: "Welcome to SpeedyEssays — confirm your email",
  });
  expect(payloads[1].text).not.toContain("WritersWave");
  expect(payloads[1].text).toContain("https://orders.example.test/account#");
});

it("does not send account email if the two portals reference the same Gmail deployment", async () => {
  connectWriterFixture(customerScript);
  const send = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", send);
  const writer = await receiveAuthEmail(
    eventRequest("signup", true, {}, { roles: ["writer"] }),
    runQueuedDelivery,
  );
  await receiveAuthEmail(eventRequest("signup"), runQueuedDelivery);
  expect(writer.status).toBe(503);
  expect(send).not.toHaveBeenCalled();
});

it("keeps the writer account link on WritersWave if the configured origin is the customer site", async () => {
  connectWriterFixture();
  vi.stubEnv("WRITERSWAVE_ORIGIN", "https://orders.example.test");
  const enqueue =
    vi.fn<(id: string, messages: GmailMessage[]) => Promise<void>>();
  const response = await receiveAuthEmail(
    eventRequest("email", true, {}, { roles: ["writer"] }),
    enqueue,
  );
  expect(response.status).toBe(200);
  const mail = enqueue.mock.calls[0][1][0];
  expect(mail.subject).toBe("Sign in to WritersWave");
  expect(mail.text).toContain("https://app.writerswave.workers.dev/account#");
  expect(mail.text).not.toContain("orders.example.test");
});

it("uses the dedicated sender and public WritersWave link when the writer origin setting is absent", async () => {
  vi.stubEnv("WRITERSWAVE_ORIGIN", "");
  vi.stubEnv(
    "WRITERSWAVE_EMAIL_URL",
    "https://script.google.com/macros/s/writer/exec",
  );
  vi.stubEnv("WRITERSWAVE_EMAIL_SECRET", "b".repeat(64));
  vi.stubEnv("SPEEDYESSAYS_EMAIL_URL", "");
  const enqueue =
    vi.fn<(id: string, messages: GmailMessage[]) => Promise<void>>();
  const response = await receiveAuthEmail(
    eventRequest(
      "signup",
      true,
      { registration_portal: "writerswave" },
      {
        redirect: "https://app.writerswave.workers.dev/account",
      },
    ),
    enqueue,
  );
  expect(response.status).toBe(200);
  const mail = enqueue.mock.calls[0][1][0];
  expect(mail.sender).toBe("writerswave");
  expect(mail.text).toContain("https://app.writerswave.workers.dev/account#");
});

it("rejects a missing writer sender without interrupting the SpeedyEssays signup hook", async () => {
  vi.stubEnv("WRITERSWAVE_ORIGIN", "");
  vi.stubEnv("WRITERSWAVE_EMAIL_URL", "");
  vi.stubEnv("WRITERSWAVE_EMAIL_SECRET", "");
  const enqueue =
    vi.fn<(id: string, messages: GmailMessage[]) => Promise<void>>();
  const writer = await receiveAuthEmail(
    eventRequest("signup", true, {}, { roles: ["writer"] }),
    enqueue,
  );
  expect(writer.status).toBe(503);
  expect(enqueue).not.toHaveBeenCalled();

  const customer = await receiveAuthEmail(eventRequest("signup"), enqueue);
  expect(customer.status).toBe(200);
  const mail = enqueue.mock.calls[0][1][0];
  expect(mail.sender).toBe("speedyessays");
  expect(mail.subject).toBe("Welcome to SpeedyEssays — confirm your email");
});

it("rejects a request with an invalid Supabase signature", async () => {
  const enqueue = vi.fn();
  const response = await receiveAuthEmail(
    eventRequest("signup", false),
    enqueue,
  );
  expect(response.status).toBe(401);
  expect(enqueue).not.toHaveBeenCalled();
});

it("uses the Google welcome design for signup while keeping email confirmation", async () => {
  const enqueue =
    vi.fn<(id: string, messages: GmailMessage[]) => Promise<void>>();
  const response = await receiveAuthEmail(
    eventRequest("signup", true, { full_name: "  Alex& Taylor " }),
    enqueue,
  );
  expect(response.status).toBe(200);
  const [id, [mail]] = enqueue.mock.calls[0];
  expect(id).toBe("msg_test");
  expect(mail).toMatchObject({
    id: "auth:msg_test",
    to: "old@example.test",
    sender: "speedyessays",
    subject: "Welcome to SpeedyEssays — confirm your email",
  });
  const googleMail = customerWelcomeMessage(
    { id: "welcome:google:test", to: mail.to, name: "Alex Taylor" },
    "https://orders.example.test",
  );
  for (const copy of [
    ">Welcome to SpeedyEssays</h1>",
    "Find everything for your order in one place",
    "The SpeedyEssays team",
  ]) {
    expect(mail.html).toContain(copy);
    expect(googleMail.html).toContain(copy);
  }
  const link = `https://orders.example.test/account#token_hash=${firstHash}&type=signup`;
  const escapedLink = link.replace("&", "&amp;");
  expect(mail.html).toContain(">Hi Alex&amp;,</p>");
  expect(mail.html).toContain(
    `href="${escapedLink}" style="display:inline-block`,
  );
  expect(mail.html).toContain(">Confirm email address</a>");
  expect(mail.html).toContain(
    `href="${escapedLink}" style="color:#192a50">${escapedLink}</a>`,
  );
  expect(mail.text).toContain(`Confirm email address: ${link}`);
  expect(`${mail.html}${mail.text}`).not.toContain("untrusted.example.test");
  expect(googleMail.text).toContain(
    "Open your Customer Portal: https://orders.example.test/dashboard",
  );
});

it.each([
  ["invite", "Accept invitation"],
  ["recovery", "Reset password"],
  ["magiclink", "Sign in to SpeedyEssays"],
])(
  "queues a branded %s email with a button and a fallback link",
  async (action, label) => {
    const enqueue =
      vi.fn<(id: string, messages: GmailMessage[]) => Promise<void>>();
    const response = await receiveAuthEmail(eventRequest(action), enqueue);
    expect(response.status).toBe(200);
    const [id, [mail]] = enqueue.mock.calls[0];
    expect(id).toBe("msg_test");
    expect(mail.to).toBe("old@example.test");
    const link = `https://orders.example.test/account#token_hash=${firstHash}&type=${action}`;
    expect(mail.text).toContain(`${label}: ${link}`);
    expect(mail.text.startsWith("Dear Customer,\n\n")).toBe(true);
    expect(mail.html).toContain(">Dear Customer,</p>");
    const escapedLink = link.replace("&", "&amp;");
    expect(mail.html).toContain(`href="${escapedLink}"`);
    expect(mail.html).toContain(`>${label}</a>`);
    expect(mail.html).toContain(`>${escapedLink}</a>`);
    expect(mail.html).toContain("SpeedyEssays");
    expect(`${mail.html}${mail.text}`).not.toContain("untrusted.example.test");
  },
);

it("matches the two email-change links to their respective addresses", async () => {
  const enqueue =
    vi.fn<(id: string, messages: GmailMessage[]) => Promise<void>>();
  const response = await receiveAuthEmail(
    eventRequest("email_change"),
    enqueue,
  );
  expect(response.status).toBe(200);
  const [next, current] = enqueue.mock.calls[0][1];
  expect(next.to).toBe("new@example.test");
  expect(next.text).toContain(firstHash);
  expect(current.to).toBe("old@example.test");
  expect(current.text).toContain(secondHash);
});

const applicant = {
  id: "writer-id",
  name: "<Morgan> Lee",
  email: "applicant@example.test",
};

it("welcomes approved writers with their WritersWave sign-in link and a stable message ID", () => {
  const origin = "https://app.writerswave.workers.dev";
  const message = writerApprovalMessage(applicant, origin);
  expect(message).toMatchObject({
    id: "auth:writer-approved:writer-id",
    sender: "writerswave",
    subject: "Your WritersWave application is approved",
    to: applicant.email,
  });
  expect(message.html).toContain('href="' + origin + '/account"');
  expect(message.text).toContain(origin + "/account");
  expect(message.html).toContain("Hi &lt;Morgan&gt;,");
  expect(message.html).not.toContain("Hi <Morgan>");
  expect(message.html).not.toContain("SpeedyEssays");
});

it("keeps individual decline reasons confidential and invites reapplication after one year", () => {
  const message = writerDeclineMessage(applicant);
  expect(message).toMatchObject({
    id: "auth:writer-declined:writer-id",
    sender: "writerswave",
    to: applicant.email,
  });
  for (const content of [message.text, message.html]) {
    expect(content).toContain("review details are confidential");
    expect(content).toContain("apply again in one year");
    expect(content).not.toContain("SpeedyEssays");
  }
  expect(message.html).not.toContain("/account");
});

it("emails a blocked writer the chosen reason and a route to raise a support ticket", () => {
  const message = writerBlockMessage(
    applicant,
    "Quality concerns with <sample>.",
  );
  expect(message.id).toBe("auth:writer-blocked:writer-id");
  expect(message.sender).toBe("writerswave");
  expect(message.text).toContain("Quality concerns with <sample>.");
  expect(message.html).toContain("Quality concerns with &lt;sample&gt;.");
  expect(message.text).toContain("This decision is final.");
  expect(message.text).toContain("ask Writer Support to open a ticket");
});
