import { AsyncLocalStorage } from "node:async_hooks";
import { sql } from "drizzle-orm";
import { getDb, withWorkerDatabase } from "../../db";
import {
  appsScriptDeployment,
  checkGmail,
  emailSiteOrigin,
  isGmailSigningSecret,
  type SenderConfig,
} from "./gmail-sender.server";
import { defaultWriterOrigin, writerSiteOrigin } from "./writer-origin.server";

export type WriterMailEnvironment = {
  HYPERDRIVE?: { connectionString: string };
  DATABASE_URL?: string;
  REUSE_DATABASE_CONNECTIONS?: boolean;
  WRITERSWAVE_EMAIL_URL?: string;
  WRITERSWAVE_EMAIL_SECRET?: string;
  WRITERSWAVE_ORIGIN?: string;
  SPEEDYESSAYS_EMAIL_URL?: string;
};
const runtime = new AsyncLocalStorage<WriterMailEnvironment>();
const vaultName = "writerswave_gmail_sender";
const writerWorkerVaultName = "writerswave_gmail_from_writer_worker";

export function withWriterMailRuntime<T>(
  env: WriterMailEnvironment,
  run: () => Promise<T>,
) {
  return runtime.run(env, () =>
    withWorkerDatabase(
      env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL,
      run,
      env.REUSE_DATABASE_CONNECTIONS === true,
    ),
  );
}

export function writerMailOrigin() {
  const env = runtime.getStore() ?? process.env;
  const origin = writerSiteOrigin(env.WRITERSWAVE_ORIGIN);
  return origin &&
    origin !== emailSiteOrigin() &&
    origin !== "https://app.speedyessays.workers.dev"
    ? origin
    : defaultWriterOrigin;
}

type SetupIssue =
  | "missing-settings"
  | "missing-url"
  | "missing-secret"
  | "invalid-url"
  | "invalid-secret"
  | "shared-deployment"
  | "settings-unavailable";
type Connection =
  { config: SenderConfig; issue?: never } | { config: null; issue: SetupIssue };

function cleanValue(value: unknown) {
  return typeof value === "string"
    ? value
        .trim()
        .replace(/^(["'])(.*)\1$/, "$2")
        .trim()
    : "";
}

function validateConnection(
  rawUrl?: string | null,
  rawSecret?: string | null,
): Connection {
  if (rawUrl != null && typeof rawUrl !== "string")
    return { config: null, issue: "invalid-url" };
  if (rawSecret != null && typeof rawSecret !== "string")
    return { config: null, issue: "invalid-secret" };
  const value = cleanValue(rawUrl);
  const secret = cleanValue(rawSecret);
  if (!value && !secret) return { config: null, issue: "missing-settings" };
  if (!value) return { config: null, issue: "missing-url" };
  const deployment = appsScriptDeployment(value.replace(/\/$/, ""), true);
  if (!deployment) return { config: null, issue: "invalid-url" };
  const env = runtime.getStore() ?? process.env;
  const customer = appsScriptDeployment(
    cleanValue(
      env.SPEEDYESSAYS_EMAIL_URL ?? process.env.SPEEDYESSAYS_EMAIL_URL,
    ),
    true,
  );
  if (customer?.id === deployment.id)
    return { config: null, issue: "shared-deployment" };
  if (!secret) return { config: null, issue: "missing-secret" };
  if (!isGmailSigningSecret(secret))
    return { config: null, issue: "invalid-secret" };
  return { config: { url: deployment.url, secret } };
}

export async function getWriterGmailConnection(): Promise<Connection> {
  const env = runtime.getStore() ?? process.env;
  const configured = validateConnection(
    env.WRITERSWAVE_EMAIL_URL,
    env.WRITERSWAVE_EMAIL_SECRET,
  );
  try {
    const { rows } = await getDb().execute<{
      name: string;
      url: string | null;
      secret: string | null;
    }>(sql`
      select name, decrypted_secret::jsonb->>'url' as url,
        decrypted_secret::jsonb->>'secret' as secret
      from vault.decrypted_secrets
      where name in (${vaultName}, ${writerWorkerVaultName})
    `);
    const saved = rows.find((row) => row.name === vaultName);
    if (saved) return validateConnection(saved.url, saved.secret);
    const imported = rows.find((row) => row.name === writerWorkerVaultName);
    return configured.config || !imported
      ? configured
      : validateConnection(imported.url, imported.secret);
  } catch {
    return configured.config
      ? configured
      : { config: null, issue: "settings-unavailable" };
  }
}

async function writeConnection(
  name: string,
  config: SenderConfig,
  replace: boolean,
) {
  await getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${name}))`);
    const {
      rows: [saved],
    } = await tx.execute<{ id: string }>(sql`
      select id from vault.secrets where name = ${name}
    `);
    const value = JSON.stringify(config);
    if (!saved) {
      await tx.execute(
        sql`select vault.create_secret(${value}::text, ${name}::text)`,
      );
    } else if (replace) {
      await tx.execute(
        sql`select vault.update_secret(${saved.id}::uuid, ${value}::text)`,
      );
    }
  });
}

export async function saveWriterGmailConnection(url: string, secret: string) {
  const { config, issue } = validateConnection(url, secret);
  if (!config) return issue;
  const status = await checkGmail(config);
  if (status !== "ready" && status !== "quota") return status;
  try {
    await writeConnection(vaultName, config, true);
    return status === "quota" ? ("saved-quota" as const) : ("ready" as const);
  } catch {
    return "settings-unavailable" as const;
  }
}

export async function importWriterWorkerGmail(env: WriterMailEnvironment) {
  if (!env.WRITERSWAVE_EMAIL_URL || !env.WRITERSWAVE_EMAIL_SECRET) return;
  await withWriterMailRuntime(env, async () => {
    const { config } = validateConnection(
      env.WRITERSWAVE_EMAIL_URL,
      env.WRITERSWAVE_EMAIL_SECRET,
    );
    if (!config) return;
    const { rows } = await getDb().execute(sql`
      select 1 from vault.secrets where name in (${vaultName}, ${writerWorkerVaultName}) limit 1
    `);
    if (rows.length) return;
    const status = await checkGmail(config);
    if (status === "ready" || status === "quota")
      await writeConnection(writerWorkerVaultName, config, false);
  });
}
