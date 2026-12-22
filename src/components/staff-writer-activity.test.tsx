import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { expect, it, vi } from "vitest";
import { StaffWriterActivity } from "./staff-writer-activity";
import type { StaffWriterSection } from "./staff-writer-order";
import type { AdminOrderView } from "@/lib/orders";

const api = vi.hoisted(() => ({ listStaffWriterActivity: vi.fn() }));
vi.mock("@/lib/staff-writer-activity.functions", () => api);
vi.mock("./staff-order-workspace", () => ({
  StaffOrderWorkspace: ({
    writerSection,
    onRead,
  }: {
    writerSection?: StaffWriterSection;
    onRead: () => void;
  }) => <button onClick={onRead}>Read in {writerSection}</button>,
}));

it("shows shared order activity and opens the writer thread inside the queue", async () => {
  const user = userEvent.setup();
  const onRead = vi.fn();
  let unread = 2;
  const active = {
    code: "SE-48012",
    topic: "Research paper",
    status: "in-progress",
    writer: "Sample Writer",
    decision: "accepted",
    review: "final",
    extension: true,
    applicants: 0,
    deadline: "2026-12-04T17:00:00Z",
    updatedAt: "2026-12-04T15:00:00Z",
  };
  const delivered = {
    ...active,
    code: "SE-48013",
    topic: "Delivered order",
    status: "completed",
    review: null,
    extension: false,
    unread: 0,
  };
  api.listStaffWriterActivity.mockImplementation(({ data }) =>
    Promise.resolve({
      rows:
        data.filter === "review"
          ? [{ ...active, unread }]
          : [{ ...active, unread }, delivered],
      hasNext: false,
    }),
  );

  const root = createRootRoute({ component: Outlet });
  const admin = createRoute({
    getParentRoute: () => root,
    path: "/admin",
    validateSearch: (search: Record<string, unknown>) => ({
      order: typeof search.order === "string" ? search.order : undefined,
      writerSection:
        search.writerSection === "messages" ? ("messages" as const) : undefined,
    }),
    component: () => {
      const { order, writerSection } = admin.useSearch();
      const selectedOrder = order
        ? ({ code: order, title: active.topic } as AdminOrderView)
        : null;
      return (
        <StaffWriterActivity
          selectedCode={order}
          selectedOrder={selectedOrder}
          selectedSection={writerSection}
          onRead={onRead}
        />
      );
    },
  });
  const router = createRouter({
    routeTree: root.addChildren([admin]),
    history: createMemoryHistory({ initialEntries: ["/admin?tab=writers"] }),
  });
  render(<RouterProvider router={router} />);

  const table = await screen.findByRole("table", {
    name: "WritersWave order activity",
  });
  const row = within(table)
    .getByRole("rowheader", { name: /SE-48012/ })
    .closest("tr")!;
  expect(within(row).getByText("Sample Writer")).toBeInTheDocument();
  expect(
    within(row).getByText("Awaiting Support approval"),
  ).toBeInTheDocument();
  expect(within(row).getByText("Extension requested")).toBeInTheDocument();
  expect(within(table).getByText("Delivered to customer")).toBeInTheDocument();

  await user.click(
    within(row).getByRole("link", {
      name: "Read 2 unread writer messages for SE-48012",
    }),
  );
  const dialog = await screen.findByRole("dialog", { name: "Order SE-48012" });
  expect(router.state.location.search).toMatchObject({
    order: "SE-48012",
    writerSection: "messages",
  });
  unread = 0;
  await user.click(
    within(dialog).getByRole("button", { name: "Read in messages" }),
  );
  expect(onRead).toHaveBeenCalledOnce();
  await user.click(within(dialog).getByRole("button", { name: "Close" }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(screen.queryByText("2 unread")).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Needs review" }));
  await waitFor(() =>
    expect(screen.queryByText("Delivered to customer")).not.toBeInTheDocument(),
  );
  expect(
    await screen.findByText("Awaiting Support approval"),
  ).toBeInTheDocument();
});
