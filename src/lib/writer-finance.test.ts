import { describe, expect, it } from "vitest";
import { writerFineCap, writerPayoutSchedule } from "./writer-finance";
import { normalizeWriterPhone } from "./writer-phone";
import { formatWriterDeadlineDistance } from "./writers";

describe("WritersWave payout calendar", () => {
  it("uses the New York date across midnight even when UTC is already the fourth", () => {
    expect(
      writerPayoutSchedule(new Date("2026-12-04T04:59:59Z")),
    ).toMatchObject({
      open: false,
      nextOn: "2026-12-04",
    });
    expect(writerPayoutSchedule(new Date("2026-12-04T05:00:00Z"))).toEqual({
      open: true,
      nextOn: "2026-12-18",
      expectedOn: "2026-12-11",
    });
  });

  it("opens again on the eighteenth and rolls the next date into a new year", () => {
    expect(writerPayoutSchedule(new Date("2026-12-18T16:00:00Z"))).toEqual({
      open: true,
      nextOn: "2027-01-04",
      expectedOn: "2026-12-25",
    });
    expect(writerPayoutSchedule(new Date("2027-04-04T04:00:00Z")).open).toBe(
      true,
    );
  });

  it("rounds permitted fines down and limits refund fines to the verified loss", () => {
    expect(writerFineCap("late", 1519, 0)).toBe(379);
    expect(writerFineCap("conduct", 60, 0)).toBe(60);
    expect(writerFineCap("refund", 1500, 987)).toBe(987);
    expect(writerFineCap("refund", 1500, 9000)).toBe(1500);
    expect(writerFineCap("refund", 1500, 0)).toBe(0);
  });
});

it("shows seconds as an assigned deadline ticks down", () => {
  expect(formatWriterDeadlineDistance(1_200_000)).toBe("20m 0s");
  expect(formatWriterDeadlineDistance(1_199_000)).toBe("19m 59s");
  expect(formatWriterDeadlineDistance(12_000)).toBe("12s");
});

it("normalizes a writer's number using the selected country's calling code", () => {
  expect(normalizeWriterPhone("0712 345 678", "KE")).toEqual({
    phone: "+254712345678",
    country: "KE",
  });
  expect(normalizeWriterPhone("020 7946 0958", "GB")).toEqual({
    phone: "+442079460958",
    country: "GB",
  });
  expect(normalizeWriterPhone("+442079460958", "KE")).toBeNull();
  expect(normalizeWriterPhone("")).toEqual({ phone: null, country: null });
});
