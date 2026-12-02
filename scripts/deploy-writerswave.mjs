import { spawnSync } from "node:child_process";
import console from "node:console";
import process from "node:process";

const customerAccountId = "7df8ba543d73f7488eb763f9a9789aea";

function connectedAccountId() {
  if (process.env.WORKERS_CI !== "1") return undefined;
  const identity = spawnSync("wrangler", ["whoami", "--json"], {
    encoding: "utf8",
    timeout: 20000,
  });
  if (identity.status !== 0) return undefined;
  try {
    const { accounts } = JSON.parse(identity.stdout);
    if (Array.isArray(accounts) && accounts.length === 1)
      return accounts[0]?.id;
  } catch {
    return undefined;
  }
}

const accountId = (
  process.env.WRITERSWAVE_ACCOUNT_ID?.trim() ||
  process.env.CLOUDFLARE_ACCOUNT_ID?.trim() ||
  connectedAccountId()
)?.toLowerCase();

if (
  !accountId ||
  !/^[0-9a-f]{32}$/.test(accountId) ||
  accountId === customerAccountId
) {
  console.error(
    "Set WRITERSWAVE_ACCOUNT_ID to the separate Cloudflare account for WritersWave.",
  );
  process.exit(1);
}

const result = spawnSync(
  "wrangler",
  ["deploy", "--config", "dist/writerswave/server/wrangler.json"],
  {
    env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: accountId },
    stdio: "inherit",
  },
);

if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
