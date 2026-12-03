import { beforeEach, expect, it, vi } from "vitest";
import { getWriterAccess } from "../../writerswave/access.functions";

const portal = vi.hoisted(() => ({
  read: vi.fn(),
  profile: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({ handler: (run: () => unknown) => run }),
}));
vi.mock("./session.server", () => ({
  readPortalSession: portal.read,
  signOutBrowserSession: portal.signOut,
}));
vi.mock("./writers.server", () => ({ getWriterProfile: portal.profile }));

beforeEach(() => {
  vi.resetAllMocks();
  portal.read.mockResolvedValue({ user: { id: "writer-1", isWriter: true } });
  portal.signOut.mockResolvedValue(undefined);
});

it("denies a blocked writer and clears their browser session", async () => {
  portal.profile.mockResolvedValue({ status: "blocked" });
  await expect(getWriterAccess()).resolves.toEqual({
    signedIn: false,
    status: "blocked",
  });
  expect(portal.signOut).toHaveBeenCalledOnce();
});

it("denies a blocked writer even when token revocation fails", async () => {
  portal.profile.mockResolvedValue({ status: "blocked" });
  portal.signOut.mockRejectedValue(new Error("Unable to revoke refresh token"));
  await expect(getWriterAccess()).resolves.toEqual({
    signedIn: false,
    status: "blocked",
  });
});

it("continues to admit active and pending writers", async () => {
  portal.profile
    .mockResolvedValueOnce({ status: "active" })
    .mockResolvedValueOnce({ status: "pending" });
  await expect(getWriterAccess()).resolves.toEqual({
    signedIn: true,
    status: "active",
  });
  await expect(getWriterAccess()).resolves.toEqual({
    signedIn: true,
    status: "pending",
  });
  expect(portal.signOut).not.toHaveBeenCalled();
});
