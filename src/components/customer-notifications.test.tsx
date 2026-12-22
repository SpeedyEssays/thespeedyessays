import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CustomerNotifications } from "./customer-notifications";
import {
  listMyNotifications,
  markNotificationsRead,
} from "@/lib/notifications.functions";

vi.mock("@/lib/notifications.functions", () => ({
  listMyNotifications: vi.fn(),
  markNotificationsRead: vi.fn(),
}));
vi.mock("@/lib/payments.functions", () => ({
  initializeCheckout: vi.fn(),
  isCheckoutAvailable: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => (
    <a href="/dashboard">{children}</a>
  ),
  useRouter: () => ({ invalidate: vi.fn() }),
}));

const offer = {
  id: "28baf774-f926-4d8a-a10b-be8665c41be2",
  kind: "offer" as const,
  title: "December offer",
  body: "The full promotion details go here.",
  senderName: "Dora",
  createdAt: "2026-12-02T13:30:00Z",
  readAt: null,
  orderCode: null,
  payment: null,
};

it("uses a paginated table and opens an offer without expanding the entire dashboard", async () => {
  vi.mocked(listMyNotifications).mockImplementation(
    async ({ data = { page: 0 } }) => ({
      page: data.page,
      filter: data.filter ?? "all",
      unreadOnly: data.unreadOnly ?? false,
      hasMore: data.page === 0 && data.filter === "all",
      entries: [data.page === 0 ? offer : { ...offer, title: "Earlier offer" }],
    }),
  );
  vi.mocked(markNotificationsRead).mockResolvedValue({ ok: true });
  const onRead = vi.fn();
  render(<CustomerNotifications unread={2} onRead={onRead} />);

  const table = await screen.findByRole("table");
  expect(within(table).queryByText(offer.body)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  expect(await screen.findByText("Earlier offer")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Category"), {
    target: { value: "offers" },
  });
  expect(await screen.findByText(offer.title)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /^Unread \(/ }));
  await waitFor(() =>
    expect(listMyNotifications).toHaveBeenLastCalledWith({
      data: { page: 0, filter: "offers", unreadOnly: true },
    }),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: /December offer/ }),
  );
  const dialog = await screen.findByRole("dialog", { name: offer.title });
  expect(within(dialog).getByText(offer.body)).toBeVisible();
  await waitFor(() =>
    expect(markNotificationsRead).toHaveBeenCalledWith({
      data: { id: offer.id },
    }),
  );
  expect(onRead).toHaveBeenCalled();
});
