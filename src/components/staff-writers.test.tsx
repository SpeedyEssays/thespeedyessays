import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { StaffWriters } from "./staff-writers";

const actions = vi.hoisted(() => ({
  listStaffWriters: vi.fn(),
  changeStaffWriterTier: vi.fn(),
  inviteWriter: vi.fn(),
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
vi.mock("@/lib/writer-invitations.functions", () => ({
  inviteWriter: actions.inviteWriter,
}));

it("shows Support lower levels and offers Staff Managers both directions", async () => {
  const user = userEvent.setup();
  const writer = {
    id: "33333333-3333-4333-8333-333333333333",
    writerNumber: 40021,
    name: "Taylor Reed",
    email: "writer@example.test",
    status: "active",
    tier: "advanced",
    tierRevision: 0,
    verified: true,
    assessment: "approved",
    submitted: true,
  };
  actions.listStaffWriters.mockResolvedValue([writer]);
  actions.changeStaffWriterTier.mockImplementation(
    async ({ data: { tier, currentTierRevision } }) => {
      actions.listStaffWriters.mockResolvedValue([
        { ...writer, tier, tierRevision: currentTierRevision + 1 },
      ]);
      return { tier };
    },
  );

  const onOrderRead = vi.fn();
  const { rerender } = render(
    <StaffWriters
      canManageStaff={false}
      activityOrder={null}
      onOrderRead={onOrderRead}
    />,
  );
  await user.click(screen.getByRole("tab", { name: "Writer accounts" }));
  expect(
    await screen.findByText("Advanced", { selector: "span" }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Downgrade" }));
  const downgrade = screen.getByRole("dialog", {
    name: "Downgrade Taylor Reed",
  });
  const lowerLevels = within(downgrade).getByRole("combobox", {
    name: "New writer level",
  });
  expect(
    within(lowerLevels).getByRole("option", { name: "Beginner · 40%" }),
  ).toBeInTheDocument();
  expect(
    within(lowerLevels).queryByRole("option", { name: "Expert · 55%" }),
  ).not.toBeInTheDocument();
  await user.selectOptions(lowerLevels, "intermediate");
  await user.click(
    within(downgrade).getByRole("button", { name: "Save level" }),
  );
  expect(
    await screen.findByText("Intermediate", { selector: "span" }),
  ).toBeInTheDocument();
  expect(actions.changeStaffWriterTier).toHaveBeenCalledWith({
    data: {
      writerId: writer.id,
      currentTier: "advanced",
      currentTierRevision: 0,
      tier: "intermediate",
    },
  });

  rerender(
    <StaffWriters
      canManageStaff
      activityOrder={null}
      onOrderRead={onOrderRead}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Change level" }));
  const dialog = screen.getByRole("dialog", {
    name: "Change level for Taylor Reed",
  });
  const newLevel = within(dialog).getByRole("combobox", {
    name: "New writer level",
  });
  expect(
    within(dialog).getByRole("option", { name: "Beginner · 40%" }),
  ).toBeInTheDocument();
  expect(
    within(dialog).getByRole("option", { name: "Expert · 55%" }),
  ).toBeInTheDocument();
  await user.selectOptions(newLevel, "expert");
  await user.click(within(dialog).getByRole("button", { name: "Save level" }));
  expect(
    await screen.findByText("Expert", { selector: "span" }),
  ).toBeInTheDocument();
  expect(actions.changeStaffWriterTier).toHaveBeenLastCalledWith({
    data: {
      writerId: writer.id,
      currentTier: "intermediate",
      currentTierRevision: 1,
      tier: "expert",
    },
  });
});

it("allows Support to queue a writer invitation from Writer accounts", async () => {
  const user = userEvent.setup();
  actions.listStaffWriters.mockResolvedValue([]);
  actions.inviteWriter.mockResolvedValue(undefined);
  render(
    <StaffWriters
      canManageStaff={false}
      activityOrder={null}
      onOrderRead={vi.fn()}
    />,
  );
  await user.click(screen.getByRole("tab", { name: "Writer accounts" }));
  await user.click(screen.getByRole("button", { name: "Invite writer" }));
  const dialog = screen.getByRole("dialog", { name: "Invite a writer" });
  await user.type(within(dialog).getByLabelText("Full name"), "Taylor Reed");
  await user.type(
    within(dialog).getByLabelText("Email address"),
    "writer@example.test",
  );
  await user.click(
    within(dialog).getByRole("button", { name: "Send invitation" }),
  );
  expect(actions.inviteWriter).toHaveBeenCalledWith({
    data: { name: "Taylor Reed", email: "writer@example.test" },
  });
  expect(
    screen.queryByRole("dialog", { name: "Invite a writer" }),
  ).not.toBeInTheDocument();
});
