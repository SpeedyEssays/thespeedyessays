import { expect, it } from "vitest";
import {
  formatMessageAge,
  formatPortalDeadlineInput,
  formatPortalTimestamp,
  parsePortalDeadlineInput,
} from "./portal-time";

it("formats New York dates and times in winter and summer", () => {
  expect(formatPortalTimestamp("2026-11-29T17:21:00Z")).toBe(
    "12:21 29/Nov/2026",
  );
  expect(formatPortalTimestamp("2026-11-29T05:04:00Z")).toBe(
    "00:04 29/Nov/2026",
  );
  expect(formatPortalTimestamp("2026-07-05T00:15:00Z")).toBe(
    "20:15 04/Jul/2026",
  );
});

it("round-trips a staff deadline through the displayed local date and time", () => {
  const instant = "2026-11-29T17:21:00.000Z";
  const input = formatPortalDeadlineInput(instant);
  expect(input).toBe("2026-11-29T12:21");
  expect(parsePortalDeadlineInput(input)).toBe(instant);
  expect(parsePortalDeadlineInput("2026-07-04T20:15")).toBe(
    "2026-07-05T00:15:00.000Z",
  );
});

it("handles staff deadlines on daylight saving transitions and invalid dates", () => {
  expect(parsePortalDeadlineInput("2026-03-08T02:30")).toBeNull();
  expect(parsePortalDeadlineInput("2026-03-08T03:30")).toBe(
    "2026-03-08T07:30:00.000Z",
  );
  expect(parsePortalDeadlineInput("2026-11-01T01:30")).toBe(
    "2026-11-01T05:30:00.000Z",
  );
  expect(formatPortalDeadlineInput("2026-11-01T06:30:45Z")).toBe(
    "2026-11-01T01:30",
  );
  expect(parsePortalDeadlineInput("2026-02-30T12:21")).toBeNull();
});

it("shows seconds, minutes and hours for chat messages through the first 24 hours", () => {
  const now = Date.parse("2026-11-29T17:21:00Z");
  expect(formatMessageAge(now, now)).toBe("Just now");
  expect(formatMessageAge(now - 1_000, now)).toBe("1 second ago");
  expect(formatMessageAge(now - 60_000, now)).toBe("1 minute ago");
  expect(formatMessageAge(now - 3_600_000, now)).toBe("1 hour ago");
  expect(formatMessageAge(now - 13 * 3_600_000, now)).toBe("13 hours ago");
  expect(formatMessageAge(now - 86_399_999, now)).toBe("23 hours ago");
  expect(formatMessageAge(now - 86_400_000, now)).toBeNull();
});
