import { describe, expect, it } from "vitest";
import { writerOrderSummary } from "./writers.server";
import {
  assignedWriterDeadline,
  writerFeeCents,
  writerOrderTab,
  writerTurnaroundMs,
} from "./writers";

const now = new Date("2026-12-02T09:00:00.000Z");
const customerDueAt = new Date("2026-12-02T19:00:00.000Z");

describe("WritersWave order projection", () => {
  it("calculates the fee in cents and gives the writer one fifth of the time remaining at assignment", () => {
    expect(writerFeeCents(10_003)).toBe(2_001);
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
      clientEmail: "private@example.test",
      clientName: "Customer Name",
    };
    const offer = writerOrderSummary(order, now);
    expect(offer.feeCents).toBe(2_001);
    expect(offer.turnaroundMs).toBe(7_200_000);
    expect(offer).not.toHaveProperty("clientEmail");
    expect(offer).not.toHaveProperty("clientName");
    expect(offer).not.toHaveProperty("priceCents");
    expect(offer).not.toHaveProperty("dueAt");

    const assigned = writerOrderSummary({ ...order, priceCents: 20_000 }, now, {
      id: "assignment",
      orderId: order.id,
      writerId: "writer",
      assignedBy: "staff",
      feeCents: 2_001,
      dueAt: assignedWriterDeadline(customerDueAt, now),
      assignedAt: now,
      releasedAt: null,
    });
    expect(assigned).toMatchObject({
      stage: "active",
      feeCents: 2_001,
      writerDeadline: "2026-12-02T11:00:00.000Z",
      turnaroundMs: null,
    });
  });

  it("distinguishes submitted files, client deliveries, revisions, and removed assignments", () => {
    expect(writerOrderTab("in-progress", false, true)).toBe("review");
    expect(writerOrderTab("revision", false, true)).toBe("revision");
    expect(writerOrderTab("completed", false, true)).toBe("delivered");
    expect(writerOrderTab("approved", false, true)).toBe("approved");
    expect(writerOrderTab("approved", true, true)).toBe("closed");
  });
});
