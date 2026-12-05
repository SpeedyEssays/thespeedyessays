import { expect, it } from "vitest";
import { avaAnswers, avaTopics, findAvaTopic } from "./ava-help";
import { chatStillVisible, closedChatVisibilityMs } from "./website-chat";

it("recognizes on-site questions, reuses the last topic and forwards account-specific problems", () => {
  expect(findAvaTopic("Where can I use a coupon?")).toBe("discount");
  expect(findAvaTopic("Where do I click?", "discount")).toBe("discount");
  expect(findAvaTopic("Can I add speaker notes to my slides?")).toBe("notes");
  expect(
    findAvaTopic("I was charged twice for order SE-48001"),
  ).toBeUndefined();
  expect(
    findAvaTopic("Payment failed. Could you check it?", "payment"),
  ).toBeUndefined();
  expect(findAvaTopic("Something else entirely", "place")).toBeUndefined();
  expect(avaTopics).toHaveLength(new Set(avaTopics).size);
  expect(
    avaTopics.every((topic) => avaAnswers[topic].link[1].startsWith("/")),
  ).toBe(true);
});

it("hides a closed conversation at the twenty-minute boundary", () => {
  const closedAt = "2026-12-02T15:00:00.000Z";
  const expiry = Date.parse(closedAt) + closedChatVisibilityMs;
  expect(chatStillVisible(closedAt, expiry - 1)).toBe(true);
  expect(chatStillVisible(closedAt, expiry)).toBe(false);
  expect(chatStillVisible(null, expiry)).toBe(true);
});
