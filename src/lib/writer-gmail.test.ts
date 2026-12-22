// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { checkGmail } from "./gmail-sender.server";
import {
  getWriterGmailConnection,
  importWriterWorkerGmail,
  saveWriterGmailConnection,
  withWriterMailRuntime,
} from "./writer-gmail.server";

const { execute, transaction } = vi.hoisted(() => ({
  execute: vi.fn(),
  transaction: vi.fn(),
}));
vi.mock("../../db", () => ({
  getDb: () => ({ execute, transaction }),
  withWorkerDatabase: (_connection: string, callback: () => unknown) =>
    callback(),
}));
vi.mock("./gmail-sender.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./gmail-sender.server")>()),
  checkGmail: vi.fn(),
}));

const url = "https://script.google.com/a/macros/writers.example/s/wave/exec";
const secret = "f".repeat(64);
const writerEnv = {
  WRITERSWAVE_EMAIL_URL: url,
  WRITERSWAVE_EMAIL_SECRET: secret,
};

beforeEach(() => {
  vi.resetAllMocks();
  execute.mockResolvedValue({ rows: [] });
  vi.stubEnv("WRITERSWAVE_EMAIL_URL", "");
  vi.stubEnv("WRITERSWAVE_EMAIL_SECRET", "");
  vi.stubEnv(
    "SPEEDYESSAYS_EMAIL_URL",
    "https://script.google.com/macros/s/customer/exec",
  );
});
afterEach(() => vi.unstubAllEnvs());

it("checks the real Worker bindings and supports Workspace deployment URLs", async () => {
  await expect(
    withWriterMailRuntime(writerEnv, getWriterGmailConnection),
  ).resolves.toEqual({ config: { url, secret } });
  await expect(getWriterGmailConnection()).resolves.toMatchObject({
    issue: "missing-settings",
  });
  await expect(
    withWriterMailRuntime(
      { WRITERSWAVE_EMAIL_SECRET: secret },
      getWriterGmailConnection,
    ),
  ).resolves.toMatchObject({ issue: "missing-url" });
});

it("rejects a customer deployment in the writer connection", async () => {
  await expect(
    saveWriterGmailConnection(
      "https://script.google.com/a/macros/writers.example/s/customer/exec",
      secret,
    ),
  ).resolves.toBe("shared-deployment");
  expect(checkGmail).not.toHaveBeenCalled();
});

it("imports an existing connection on the Writer Worker only after Google verifies it", async () => {
  vi.mocked(checkGmail)
    .mockResolvedValueOnce("access-denied")
    .mockResolvedValueOnce("ready");
  await importWriterWorkerGmail(writerEnv);
  expect(transaction).not.toHaveBeenCalled();
  const write = vi.fn().mockResolvedValue({ rows: [] });
  transaction.mockImplementation((run) => run({ execute: write }));
  await importWriterWorkerGmail(writerEnv);
  expect(write).toHaveBeenCalledTimes(3);

  execute.mockResolvedValue({
    rows: [{ name: "writerswave_gmail_from_writer_worker", url, secret }],
  });
  await expect(getWriterGmailConnection()).resolves.toEqual({
    config: { url, secret },
  });
});
