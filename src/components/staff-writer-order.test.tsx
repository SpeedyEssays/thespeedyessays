import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { StaffWriterOrder } from "./staff-writer-order";

const actions = vi.hoisted(() => ({
  assignWriterOrder: vi.fn(),
  getStaffWriterOrder: vi.fn(),
  releaseWriterOrder: vi.fn(),
  reviewWriterExtension: vi.fn(),
  shareWriterSupportFile: vi.fn(),
}));
const upload = vi.hoisted(() => vi.fn());
vi.mock("@/lib/writers.functions", () => actions);
vi.mock("@/lib/writer-file-upload", () => ({
  uploadPrivateWriterFile: upload,
}));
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
    tierRevision: 1,
    offerCents: 2_250,
    workload: { inProgress: 2, onRevision: 0 },
  };
  const secondApplicant = {
    writerId: "another-applicant",
    name: "Second Applicant",
    status: "active",
    tier: "beginner",
    tierRevision: 0,
    offerCents: 2_000,
    workload: { inProgress: 0, onRevision: 1 },
  };
  const directWriter = {
    id: "direct-writer",
    name: "Direct Writer",
    email: "writer@example.test",
    tier: "expert",
    tierRevision: 3,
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
    supportFiles: [],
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
    data: { code: "SE-48012", writerId: directWriter.id, tierRevision: 3 },
  });
  expect(offerSaved).toHaveBeenCalledOnce();
});

it("keeps Support files available to staff on an approved order and shares revision instructions privately", async () => {
  const user = userEvent.setup();
  const assignmentId = "33333333-3333-4333-8333-333333333333";
  const report = {
    id: "44444444-4444-4444-8444-444444444444",
    name: "inspection.pdf",
    size: 200,
  };
  actions.getStaffWriterOrder.mockResolvedValue({
    assigned: {
      id: assignmentId,
      name: "Sample Writer",
      decision: "accepted",
      canMessage: true,
      feeCents: 2500,
      deadline: "2026-12-06T16:00:00Z",
    },
    documents: [],
    extensions: [],
    applications: [],
    eligibleWriters: [],
    priceIncreases: [],
    rejections: [],
    olderFiles: [],
    releaseAllowed: false,
    filesVisibleToWriter: false,
    supportFiles: [
      {
        ...report,
        kind: "inspection",
        at: "2026-12-05T18:00:00Z",
        writerName: "Sample Writer",
      },
    ],
  });
  const newReport = {
    id: "55555555-5555-4555-8555-555555555555",
    name: "grammar.pdf",
    size: 8,
  };
  upload.mockResolvedValue(newReport);
  actions.shareWriterSupportFile.mockResolvedValue(undefined);
  render(<StaffWriterOrder code="SE-48012" onDeliveryChange={vi.fn()} />);

  const section = await screen.findByRole("region", { name: "Support Files" });
  expect(
    within(section).getByRole("link", { name: "Download inspection.pdf" }),
  ).toHaveAttribute("href", "/api/writer-private-files/support-" + report.id);
  await user.click(within(section).getByText("Share a file with the writer"));
  await user.selectOptions(
    within(section).getByLabelText("Report type"),
    "grammar",
  );
  await user.upload(
    within(section).getByLabelText("File · up to 20 MB"),
    new File(["test PDF"], newReport.name, { type: "application/pdf" }),
  );
  await user.type(
    within(section).getByLabelText("Note or revision instructions (optional)"),
    "Please revise the highlighted paragraphs.",
  );
  const share = within(section).getByRole("button", { name: "Share file" });
  expect(share).toBeEnabled();
  await user.click(share);
  await waitFor(() =>
    expect(actions.shareWriterSupportFile).toHaveBeenCalledWith({
      data: {
        assignmentId,
        file: newReport,
        kind: "grammar",
        note: "Please revise the highlighted paragraphs.",
      },
    }),
  );
  expect(await within(section).findByRole("status")).toHaveTextContent(
    "File saved",
  );
});
