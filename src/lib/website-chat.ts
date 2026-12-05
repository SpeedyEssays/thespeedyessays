export const closedChatVisibilityMs = 20 * 60_000;

export function chatStillVisible(closedAt: string | null, now = Date.now()) {
  return (
    closedAt === null || Date.parse(closedAt) + closedChatVisibilityMs > now
  );
}
