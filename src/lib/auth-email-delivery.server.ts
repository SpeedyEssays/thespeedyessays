import { AsyncLocalStorage } from "node:async_hooks";
import {
  gmailSenderConfig,
  sendGmail,
  type GmailMessage,
} from "./gmail-sender.server";
import {
  getWriterGmailConnection,
  withWriterMailRuntime,
  type WriterMailEnvironment,
} from "./writer-gmail.server";

const maxWait = 10 * 60 * 1000;
const retryDelay = 60 * 1000;
const jobKey = "account-email";

function isWriterMessage(message: GmailMessage) {
  // Older queued writer confirmations can have the brand in the subject only.
  return (
    message.sender === "writerswave" ||
    (message.sender === undefined && /\bWritersWave\b/.test(message.subject))
  );
}

export type AuthEmailBinding = {
  getByName(id: string): { fetch(request: Request): Promise<Response> };
};

const binding = new AsyncLocalStorage<AuthEmailBinding | undefined>();

export function withAuthEmailBinding<T>(
  env: AuthEmailBinding | undefined,
  run: () => T,
) {
  return binding.run(env, run);
}

export async function queueAccountEmails(
  id: string,
  messages: GmailMessage[],
  env = binding.getStore(),
) {
  if (!env) throw new Error("Account email delivery is unavailable.");
  const saved = await env.getByName(id).fetch(
    new Request("https://auth-email.internal/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(messages),
    }),
  );
  if (!saved.ok) throw new Error("Account email could not be queued.");
}

type Delivery = { messages: GmailMessage[]; createdAt: number };
type StoredDelivery = Delivery | "done";
type StorageTransaction = {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
  setAlarm(time: number): Promise<void>;
};
type DeliveryStorage = StorageTransaction & {
  delete(key: string): Promise<boolean>;
  transaction<T>(
    apply: (transaction: StorageTransaction) => Promise<T>,
  ): Promise<T>;
};

// Each signed Supabase webhook has its own private Durable Object.
export class AuthEmailDelivery {
  private readonly storage: DeliveryStorage;

  constructor(
    state: { storage: DeliveryStorage },
    private readonly env?: WriterMailEnvironment,
  ) {
    this.storage = state.storage;
  }

  async fetch(request: Request) {
    const messages = (await request.json()) as GmailMessage[];
    await this.storage.transaction(async (transaction) => {
      if (await transaction.get(jobKey)) return;
      const createdAt = Date.now();
      await transaction.put(jobKey, { messages, createdAt });
      await transaction.setAlarm(createdAt);
    });
    return new Response(null, { status: 204 });
  }

  async alarm() {
    const delivery = await this.storage.get<StoredDelivery>(jobKey);
    if (delivery === "done") {
      await this.storage.delete(jobKey);
      return;
    }
    if (!delivery) return;

    const welcome = delivery.messages.some(
      (message) =>
        message.id.startsWith("welcome:google:") ||
        message.id.startsWith("auth:writer-approved:"),
    );
    if (
      Date.now() - delivery.createdAt >=
      (welcome ? 48 * 60 * 60 * 1000 : maxWait)
    ) {
      console.warn("An account email expired while waiting for Gmail.");
      await this.updateDelivery(null);
      return;
    }

    const pending: GmailMessage[] = [];
    const writerConnection = await (this.env
      ? withWriterMailRuntime(this.env, getWriterGmailConnection)
      : getWriterGmailConnection());
    const customerConfig =
      writerConnection.issue === "shared-deployment"
        ? null
        : gmailSenderConfig();
    for (const message of delivery.messages) {
      const config = isWriterMessage(message)
        ? writerConnection.config
        : customerConfig;
      const result = config ? await sendGmail(config, message) : "unavailable";
      if (result !== "queued") {
        pending.push(message);
        console.warn(
          `Account email is waiting for Gmail delivery (${result}).`,
        );
      }
    }
    await this.updateDelivery(
      pending.length
        ? { messages: pending, createdAt: delivery.createdAt }
        : null,
      welcome ? 15 * retryDelay : retryDelay,
    );
  }

  private async updateDelivery(delivery: Delivery | null, retry = retryDelay) {
    await this.storage.transaction(async (transaction) => {
      await transaction.put(jobKey, delivery ?? "done");
      await transaction.setAlarm(Date.now() + (delivery ? retry : maxWait));
    });
  }
}
