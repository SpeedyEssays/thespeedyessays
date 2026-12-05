import { beforeEach, expect, it, vi } from "vitest";
import { getWriterAccess } from "../../writerswave/access.functions";

const read = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({ handler: (run: () => unknown) => run }),
}));
vi.mock("./session.server", () => ({ readPortalSession: read }));

beforeEach(() => vi.resetAllMocks());

it("returns the blocked notice when the server session refuses access", async () => {
  read.mockResolvedValue({ user: null, problem: "blocked" });
  await expect(getWriterAccess()).resolves.toEqual({
    signedIn: false,
    status: "blocked",
  });
});

it.each(["active", "pending", "restricted"] as const)(
  "reports the writer's current access state (%s)",
  async (status) => {
    read.mockResolvedValue({ user: { isWriter: true, writerStatus: status } });
    await expect(getWriterAccess()).resolves.toEqual({
      signedIn: true,
      status,
    });
  },
);
