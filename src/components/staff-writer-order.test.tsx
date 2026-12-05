import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { StaffWriterOrder } from "./staff-writer-order";

const actions = vi.hoisted(() => ({
  assignWriterOrder: vi.fn(),
  getStaffWriterOrder: vi.fn(),
  releaseWriterOrder: vi.fn(),
  reviewWriterExtension: vi.fn(),
}));
vi.mock("@/lib/writers.functions", () => actions);
vi.mock("@/components/staff-writer-finance", () => ({
  StaffWriterAdjustments: () => null,
}));

it("shows applicant workloads together and the selected writer's workload before an offer", async () => {
  const user = userEvent.setup();
  const offerSaved = vi.fn();
  const applicant = {
    writerId: "applicant",
    name: "Sample Applicant",
    status: "active",
    tier: "intermediate",
    offerCents: 2_250,
    workload: { inProgress: 2, onRevision: 0 },
  };
  const secondApplicant = {
    writerId: "another-applicant",
    name: "Second Applicant",
    status: "active",
    tier: "beginner",
    offerCents: 2_000,
    workload: { inProgress: 0, onRevision: 1 },
  };
  const directWriter = {
    id: "direct-writer",
    name: "Direct Writer",
    email: "writer@example.test",
    tier: "expert",
    offerCents: 2_750,
    workload: { inProgress: 3, onRevision: 1 },
  };
  actions.getStaffWriterOrder.mockResolvedValue({
    assigned: null,
    assignmentIssue: null,
    paid: true,
    overdue: false,
    applications: [applicant, secondApplicant],
    eligibleWriters: [
      { ...applicant, id: applicant.writerId, email: "applicant@example.test" },
      {
        ...secondApplicant,
        id: secondApplicant.writerId,
        email: "another@example.test",
      },
      directWriter,
    ],
    olderFiles: [],
    rejections: [],
  });
  actions.assignWriterOrder.mockResolvedValue({ assignmentId: "new-offer" });
  render(<StaffWriterOrder code="SE-48012" onDeliveryChange={offerSaved} />);

  const table = await screen.findByRole("table", {
    name: "Applicant workloads",
  });
  expect(
    within(table).getByRole("columnheader", { name: "In progress" }),
  ).toBeInTheDocument();
  expect(
    within(table).getByRole("columnheader", { name: "On revision" }),
  ).toBeInTheDocument();
  const applicantRow = within(table)
    .getByRole("rowheader", { name: "Sample Applicant" })
    .closest("tr")!;
  expect(
    within(applicantRow).getByRole("cell", { name: "2" }),
  ).toBeInTheDocument();
  expect(
    within(applicantRow).getByRole("cell", { name: "0" }),
  ).toBeInTheDocument();
  expect(within(applicantRow).getByText("$22.50")).toBeInTheDocument();
  const secondRow = within(table)
    .getByRole("rowheader", { name: "Second Applicant" })
    .closest("tr")!;
  expect(
    within(secondRow).getByRole("cell", { name: "1" }),
  ).toBeInTheDocument();

  const picker = screen.getByLabelText("Send an assignment offer");
  const offer = within(picker.closest("form")!).getByRole("button", {
    name: "Offer assignment",
  });
  expect(offer).toBeDisabled();
  await user.selectOptions(picker, directWriter.id);
  expect(screen.getByText("3 in progress")).toBeInTheDocument();
  expect(screen.getByText("1 on revision")).toBeInTheDocument();
  expect(screen.getByText("Expert · $27.50")).toBeInTheDocument();
  expect(actions.assignWriterOrder).not.toHaveBeenCalled();
  await user.click(offer);
  expect(actions.assignWriterOrder).toHaveBeenCalledWith({
    data: { code: "SE-48012", writerId: directWriter.id },
  });
  expect(offerSaved).toHaveBeenCalledOnce();
});
