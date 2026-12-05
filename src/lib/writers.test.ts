import {
  extendWriterDeadline,
  writerExtensionMaximum,
  writerExtensionMinimum,
} from "./writer-extension";
import { describe, expect, it, vi } from "vitest";
import {
  writerOrderSummary,
  writerThreadAccess,
  type WriterDb,
} from "./writers.server";
import {
  assignedWriterDeadline,
  greetWriter,
  writerFeeCents,
  writerTierOptions,
  writerRating30,
  writerOrderTab,
  writerTurnaroundMs,
} from "./writers";

const now = new Date("2026-12-02T09:00:00.000Z");
const customerDueAt = new Date("2026-12-02T19:00:00.000Z");

describe("WritersWave order projection", () => {
  it.each([
    ["beginner", 4_001],
    ["intermediate", 4_501],
    ["advanced", 5_002],
    ["expert", 5_502],
  ] as const)("rounds the %s share to cents", (tier, expected) => {
    expect(writerFeeCents(10_003, tier)).toBe(expected);
  });

  it("allows every Support role to lower tiers and limits promotions to Staff Managers", () => {
    expect(writerTierOptions("beginner", false)).toEqual([]);
    expect(writerTierOptions("advanced", false)).toEqual([
      "beginner",
      "intermediate",
    ]);
    expect(writerTierOptions("expert", false)).toEqual([
      "beginner",
      "intermediate",
      "advanced",
    ]);
    expect(writerTierOptions("beginner", true)).toEqual([
      "intermediate",
      "advanced",
      "expert",
    ]);
    expect(writerTierOptions("intermediate", true)).toEqual([
      "beginner",
      "advanced",
      "expert",
    ]);
    expect(writerTierOptions("expert", true)).toEqual([
      "beginner",
      "intermediate",
      "advanced",
    ]);
  });

  it("gives the writer one fifth of the time remaining at assignment", () => {
    expect(writerTurnaroundMs(customerDueAt, now)).toBe(7_200_000);
    expect(assignedWriterDeadline(customerDueAt, now).toISOString()).toBe(
      "2026-12-02T11:00:00.000Z",
    );
    expect(assignedWriterDeadline(customerDueAt, customerDueAt)).toEqual(
      customerDueAt,
    );
  });

  it("omits client contact information, the customer price, and the customer due date", () => {
    const order = {
      id: 1,
      topic: "Research brief",
      subject: "History",
      type: "Essay",
      status: "in-progress",
      pages: 2,
      wordCount: null,
      slideCount: null,
      dueAt: customerDueAt,
      agreedDueAt: null,
      priceCents: 10_003,
      paidAt: null,
      clientEmail: "private@example.test",
      clientName: "Customer Name",
    };
    const offer = writerOrderSummary(order, now, "expert");
    expect(offer.feeCents).toBe(5_502);
    expect(offer).not.toHaveProperty("paidAt");
    expect(offer.turnaroundMs).toBe(7_200_000);
    expect(offer).not.toHaveProperty("clientEmail");
    expect(offer).not.toHaveProperty("clientName");
    expect(offer).not.toHaveProperty("priceCents");
    expect(offer).not.toHaveProperty("dueAt");

    const assignment = {
      id: "assignment",
      orderId: order.id,
      writerId: "writer",
      assignedBy: "staff",
      feeCents: 1_000,
      sharePercent: 40,
      feeIncreaseCents: 500,
      dueAt: assignedWriterDeadline(customerDueAt, now),
      assignedAt: now,
      releasedAt: null,
      decision: "accepted" as const,
      decidedAt: null,
      rejectionReason: null,
      revisionStartedAt: null,
    };
    const assigned = writerOrderSummary(
      { ...order, priceCents: 20_000 },
      now,
      "expert",
      assignment,
    );
    const pending = writerOrderSummary(
      order,
      new Date(now.getTime() + 60_000),
      "expert",
      { ...assignment, decision: "offered" },
    );
    expect(pending.writerDeadline).toBe(assigned.writerDeadline);
    expect(pending.stage).toBe("offer");
    expect(assigned).toMatchObject({
      stage: "active",
      feeCents: 1_500,
      writerDeadline: "2026-12-02T11:00:00.000Z",
      turnaroundMs: null,
    });
  });

  it("keeps open orders overdue before and after a writer accepts the assignment", () => {
    const missedDeadline = new Date("2026-12-02T08:00:00.000Z");
    const order = {
      id: 2,
      topic: "Overdue brief",
      subject: "History",
      type: "Essay",
      status: "awaiting-payment",
      pages: 2,
      wordCount: null,
      slideCount: null,
      dueAt: customerDueAt,
      agreedDueAt: missedDeadline,
      priceCents: 10_000,
    };
    expect(writerOrderSummary(order, now, "beginner")).toMatchObject({
      overdue: true,
      stage: null,
    });
    expect(assignedWriterDeadline(missedDeadline, now)).toEqual(missedDeadline);
    const assignment = {
      id: "assignment",
      orderId: order.id,
      writerId: "writer",
      assignedBy: "staff",
      feeCents: 4_000,
      sharePercent: 40,
      feeIncreaseCents: 0,
      dueAt: assignedWriterDeadline(missedDeadline, now),
      assignedAt: now,
      releasedAt: null,
      decision: "accepted" as const,
      decidedAt: now,
      rejectionReason: null,
      revisionStartedAt: null,
    };
    expect(
      writerOrderSummary(order, now, "beginner", assignment),
    ).toMatchObject({
      overdue: true,
      stage: "active",
      writerDeadline: missedDeadline.toISOString(),
    });
    expect(
      writerOrderSummary(
        { ...order, status: "approved" },
        now,
        "beginner",
        assignment,
      ).overdue,
    ).toBe(false);
  });

  it("distinguishes submitted files, client deliveries, revisions, and removed assignments", () => {
    expect(writerOrderTab("in-progress", false, false, "offered")).toBe(
      "offer",
    );
    expect(writerOrderTab("in-progress", true, false, "rejected")).toBe(
      "closed",
    );
    expect(writerOrderTab("in-progress", false, true)).toBe("review");
    expect(writerOrderTab("revision", false, true)).toBe("revision");
    expect(writerOrderTab("completed", false, true)).toBe("delivered");
    expect(writerOrderTab("approved", false, true)).toBe("approved");
    expect(writerOrderTab("approved", true, true)).toBe("closed");
  });
});

it.each([
  ["approved", "client", false],
  ["completed", "client", true],
  ["revision", "client", true],
  ["approved", "team", true],
] as const)(
  "checks %s order access on the %s channel before sending",
  async (status, channel, writable) => {
    function rows<T>(value: T) {
      const response = Promise.resolve([value]);
      return {
        from: () => ({
          where: () => Object.assign(response, { for: () => response }),
        }),
      };
    }
    const db = {
      select: vi
        .fn()
        .mockReturnValueOnce(rows({ orderId: 1 }))
        .mockReturnValueOnce(rows({ status }))
        .mockReturnValueOnce(
          rows({ writerId: "writer", releasedAt: null, decision: "accepted" }),
        )
        .mockReturnValueOnce(rows({ status: "active" })),
    } as unknown as WriterDb;
    const actor = await writerThreadAccess(
      db,
      {
        id: "writer",
        email: "writer@example.test",
        name: "Writer",
        isWriter: true,
        isAdmin: false,
        canManageStaff: false,
        supportName: null,
      },
      "assignment",
      channel,
      true,
    );
    expect(actor).toMatchObject({
      sender: "writer",
      writable,
      readReceipt: true,
      filesVisible: status !== "approved",
    });
  },
);

describe("WritersWave feedback and messages", () => {
  it("averages up to 30 recent rated orders and keeps zero ratings", () => {
    expect(writerRating30([])).toEqual({ count: 0, average: null });
    expect(writerRating30([5])).toEqual({ count: 1, average: 5 });
    expect(writerRating30([1, 5])).toEqual({ count: 2, average: 3 });
    expect(writerRating30([...Array<number>(29).fill(5), 0, 1])).toEqual({
      count: 30,
      average: 145 / 30,
    });
  });

  it("adds a single Dear Writer greeting to Support replies", () => {
    expect(greetWriter("The new deadline is tomorrow.")).toBe(
      "Dear Writer,\n\nThe new deadline is tomorrow.",
    );
    expect(
      greetWriter("dear writer,\nDear Writer,\nPlease check your assignment."),
    ).toBe("Dear Writer,\n\nPlease check your assignment.");
  });
});

it("extends the writer deadline from the present if overdue and from the deadline if still open", () => {
  const now = new Date("2026-12-03T09:00:00Z");
  expect(
    extendWriterDeadline(
      new Date("2026-12-03T08:15:00Z"),
      now,
      writerExtensionMinimum,
    ).toISOString(),
  ).toBe("2026-12-03T09:20:00.000Z");
  expect(
    extendWriterDeadline(
      new Date("2026-12-03T11:00:00Z"),
      now,
      writerExtensionMaximum,
    ).toISOString(),
  ).toBe("2026-12-17T11:00:00.000Z");
});
