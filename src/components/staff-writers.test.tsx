import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { StaffWriters } from "./staff-writers";

const actions = vi.hoisted(() => ({
  listStaffWriters: vi.fn(),
  promoteStaffWriter: vi.fn(),
}));

vi.mock("@/lib/staff-writer-accounts.functions", () => ({
  ...actions,
  changeWriterStatus: vi.fn(),
  editStaffWriterProfile: vi.fn(),
  retryWriterDecisionEmail: vi.fn(),
}));
vi.mock("@/components/staff-writer-activity", () => ({
  StaffWriterActivity: () => null,
}));
vi.mock("@/components/staff-writer-gmail", () => ({
  StaffWriterGmail: () => null,
}));

it("shows the writer level to Support and gives managers the promotion control", async () => {
  const user = userEvent.setup();
  const writer = {
    id: "33333333-3333-4333-8333-333333333333",
    writerNumber: 40021,
    name: "Taylor Reed",
    email: "writer@example.test",
    status: "active",
    tier: "beginner",
    verified: true,
    assessment: "approved",
    submitted: true,
  };
  actions.listStaffWriters.mockResolvedValue([writer]);
  actions.promoteStaffWriter.mockImplementation(async () => {
    actions.listStaffWriters.mockResolvedValue([
      { ...writer, tier: "advanced" },
    ]);
    return { tier: "advanced" };
  });

  const onOrderRead = vi.fn();
  const { rerender } = render(
    <StaffWriters
      canManageStaff={false}
      activityOrder={null}
      onOrderRead={onOrderRead}
    />,
  );
  await user.click(screen.getByRole("tab", { name: "Writer accounts" }));
  expect(await screen.findByText("Beginner · 40%")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Promote writer" }),
  ).not.toBeInTheDocument();

  rerender(
    <StaffWriters
      canManageStaff
      activityOrder={null}
      onOrderRead={onOrderRead}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Promote writer" }));
  const dialog = screen.getByRole("dialog", { name: "Promote Taylor Reed" });
  const newLevel = within(dialog).getByRole("combobox", {
    name: "New writer level",
  });
  expect(
    within(dialog).getByRole("option", { name: "Intermediate · 45%" }),
  ).toBeInTheDocument();
  expect(
    within(dialog).getByRole("option", { name: "Expert · 55%" }),
  ).toBeInTheDocument();
  await user.selectOptions(newLevel, "advanced");
  await user.click(
    within(dialog).getByRole("button", { name: "Promote writer" }),
  );
  expect(await screen.findByText("Advanced · 50%")).toBeInTheDocument();
  expect(actions.promoteStaffWriter).toHaveBeenCalledWith({
    data: { writerId: writer.id, currentTier: "beginner", tier: "advanced" },
  });
});
