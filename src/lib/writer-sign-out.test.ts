import { beforeEach, expect, it, vi } from "vitest";
import { signOutRequest } from "./session.server";

const session = vi.hoisted(() => ({
  writerDeployment: true,
  deleteCookie: vi.fn(),
  revoke: vi.fn(),
}));
const authCookie = "sb-project-ref-auth-token.0";
const origin = "https://app.writerswave.workers.dev";

vi.mock("@tanstack/react-start/server", () => ({
  getCookies: () => ({ [authCookie]: "test-session" }),
  deleteCookie: session.deleteCookie,
  setCookie: vi.fn(),
  setResponseHeader: vi.fn(),
}));
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth: { signOut: session.revoke } }),
}));
vi.mock("./supabase-config", () => ({
  useSupabase: true,
  get writersWaveDeployment() {
    return session.writerDeployment;
  },
  supabaseConfig: () => ({ url: "https://project-ref.supabase.co" }),
}));

function post(headers: HeadersInit) {
  return signOutRequest(
    new Request(origin + "/api/sign-out", {
      method: "POST",
      headers,
    }),
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  session.writerDeployment = true;
});

it.each<Record<string, string>>([
  { origin },
  { origin: "null", "sec-fetch-site": "same-origin" },
])(
  "clears the writer session and returns to sign-in with a notice",
  async (headers) => {
    const reply = await post(headers);
    expect(reply.status).toBe(303);
    expect(reply.headers.get("location")).toBe("/account?notice=expired");
    expect(reply.headers.get("cache-control")).toBe("private, no-store");
    expect(session.revoke).toHaveBeenCalledWith({ scope: "local" });
    expect(session.deleteCookie).toHaveBeenCalledWith(authCookie, {
      path: "/",
      secure: true,
      sameSite: "lax",
    });
  },
);

it.each<Record<string, string>>([
  { origin: "null" },
  { origin: "null", "sec-fetch-site": "same-site" },
  { origin: "https://another.example", "sec-fetch-site": "same-origin" },
])(
  "rejects a sign-out without trustworthy same-origin metadata",
  async (headers) => {
    expect((await post(headers)).status).toBe(403);
    expect(session.revoke).not.toHaveBeenCalled();
    expect(session.deleteCookie).not.toHaveBeenCalled();
  },
);

it("returns to sign-in even if revoking the upstream writer session fails", async () => {
  session.revoke.mockRejectedValueOnce(new Error("Connection lost"));
  const reply = await post({ origin });
  expect(reply.status).toBe(303);
  expect(reply.headers.get("location")).toBe("/account?notice=expired");
  expect(session.deleteCookie).toHaveBeenCalled();
});

it("retains the main site's original sign-out behavior", async () => {
  session.writerDeployment = false;
  expect(
    (await post({ origin: "null", "sec-fetch-site": "same-origin" })).status,
  ).toBe(403);
  expect((await post({ origin })).headers.get("location")).toBe("/");
});
