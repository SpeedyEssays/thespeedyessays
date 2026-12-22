import { render, screen, within } from "@testing-library/react";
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
import { WritersWorkspace, writerWorkspaceSearch } from "./writers-workspace";
import { WriterOrder } from "./writer-order";
import {
  applyForWriterOrder,
  getWriterWorkOrder,
  getWriterWorkspace,
} from "@/lib/writers.functions";

vi.mock("@/lib/use-writer-finance-updates", () => ({
  useWriterFinanceUpdates: vi.fn(),
}));
vi.mock("@/lib/writer-presence.functions", () => ({
  recordWriterActivity: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/writers.functions", () => ({
  getWriterWorkspace: vi.fn().mockResolvedValue(null),
  getWriterWorkOrder: vi.fn(),
  applyForWriterOrder: vi.fn(),
  markWriterThreadRead: vi.fn(),
}));
vi.mock("@/components/writer-support", () => ({
  WriterSupportWidget: () => null,
}));
vi.mock("@/components/writer-chat", () => ({ WriterChat: () => null }));

const initial: Awaited<ReturnType<typeof getWriterWorkspace>> = {
  account: {
    name: "Taylor Reed",
    email: "writer@example.test",
    phone: "",
    phoneCountry: null,
    writerNumber: 40021,
    status: "active",
    tier: "advanced",
    tierRevision: 0,
  },
  work: {
    market: [
      {
        code: "SE-48023",
        topic: "Urban transport and inclusive planning",
        subject: "Urban studies",
        type: "essay",
        pages: 5,
        wordCount: 1_375,
        slideCount: null,
        feeCents: 7_900,
        turnaroundMs: 64_800_000,
        assignmentId: null,
        stage: null,
        writerDeadline: null,
        overdue: false,
        assignedAt: null,
      },
    ],
    applied: [],
    assigned: [],
    messages: [],
    messageCount: 0,
    feedback: [],
    announcements: [],
    balanceCents: 8_300,
    deliveredCents: 0,
    rating30: { count: 30, average: 4.5 },
  },
};

it("shows Rating 30 in the header and navigates the Writing Guide above Legal", async () => {
  const user = userEvent.setup();
  const root = createRootRoute({ component: Outlet });
  const route = createRoute({
    getParentRoute: () => root,
    path: "/writers",
    validateSearch: (search) => writerWorkspaceSearch.parse(search),
    component: () => (
      <WritersWorkspace signedIn initial={initial} search={route.useSearch()} />
    ),
  });
  const router = createRouter({
    routeTree: root.addChildren([route]),
    history: createMemoryHistory({ initialEntries: ["/writers"] }),
  });
  render(<RouterProvider router={router} />);

  const header = await screen.findByRole("banner");
  expect(within(header).getByText("Welcome, Taylor Reed")).toBeInTheDocument();
  expect(within(header).getByText("Writer ID WW-40021")).toBeInTheDocument();
  expect(within(header).getByText("Active")).toBeInTheDocument();
  const summary = within(header).getByLabelText("Writer account summary");
  expect(within(summary).getByText("Status")).toBeInTheDocument();
  expect(within(summary).getByText("Advanced")).toBeInTheDocument();
  expect(
    within(header).getByRole("link", { name: /USD\s83\.00/ }),
  ).toBeInTheDocument();
  expect(
    within(header).getByRole("link", { name: "4.5 / 5" }),
  ).toBeInTheDocument();
  expect(within(header).getByText("Rating 30")).toBeInTheDocument();
  expect(
    within(header).queryByText(/Rating 15|A30\/R30/),
  ).not.toBeInTheDocument();
  expect(screen.getAllByText("Welcome, Taylor Reed")).toHaveLength(1);
  const orderList = screen.getByRole("list", { name: "Available orders" });
  expect(
    within(orderList).getByRole("link", { name: /SE-48023.*Urban transport/ }),
  ).toHaveAttribute("href", expect.stringContaining("order=SE-48023"));
  expect(within(orderList).getByText("Price")).toBeInTheDocument();
  expect(within(orderList).getByText("Deadline")).toBeInTheDocument();

  const navigation = screen.getByRole("navigation", {
    name: "Writer workspace",
  });
  const writingGuide = within(navigation).getByRole("link", {
    name: "Writing Guide",
  });
  const legal = within(navigation).getByRole("link", { name: "Legal" });
  expect(
    writingGuide.compareDocumentPosition(legal) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  await user.click(writingGuide);
  expect(
    await screen.findByRole("heading", { name: "Avoid plagiarism" }),
  ).toBeInTheDocument();
  await user.click(
    within(navigation).getByRole("link", { name: "Formatting styles" }),
  );
  expect(
    await screen.findByRole("heading", { name: "Formatting styles" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: /In-text citations\s*APA Style/ }),
  ).toHaveAttribute(
    "href",
    "https://apastyle.apa.org/style-grammar-guidelines/citations",
  );
  await user.selectOptions(screen.getByLabelText("Topic"), "presentation-tips");
  expect(
    await screen.findByRole("heading", { name: "Presentation tips" }),
  ).toBeInTheDocument();
  expect(router.state.location.search).toMatchObject({
    view: "guide",
    guide: "presentation-tips",
  });
  expect(
    within(navigation).getByRole("link", { name: "Presentation tips" }),
  ).toHaveAttribute("aria-current", "page");
  await user.click(
    within(navigation).getByRole("button", {
      name: "Collapse Writing Guide topics",
    }),
  );
  expect(
    within(navigation).queryByRole("link", { name: "Presentation tips" }),
  ).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Menu" }));
  const menu = screen.getByRole("dialog", { name: "Writer workspace" });
  await user.click(within(menu).getByRole("link", { name: "Feedback" }));
  expect(
    await screen.findByRole("heading", { name: "Feedback", level: 1 }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("dialog", { name: "Writer workspace" }),
  ).not.toBeInTheDocument();
});

const detail = {
  ...initial.work.market[0],
  submitted: false,
  applied: false,
  tierRevision: 0,
  brief: {
    level: "Undergraduate",
    style: "APA",
    sources: 5,
    service: "writing",
    language: null,
    software: null,
    softwareDetails: null,
    instructions: "Review urban planning case studies.",
    speakerNotes: false,
    abstractPage: false,
    draftPreview: false,
  },
  extensions: [],
  documents: [],
  materials: [],
  supportFiles: [],
  filesVisible: false,
} as Awaited<ReturnType<typeof getWriterWorkOrder>>;

it("confirms an order application and stays on the open order in Available orders", async () => {
  const user = userEvent.setup();
  const order = initial.work.market[0];
  vi.mocked(getWriterWorkOrder).mockResolvedValue(detail);
  vi.mocked(applyForWriterOrder).mockImplementation(async () => {
    vi.mocked(getWriterWorkOrder).mockResolvedValue({
      ...detail,
      applied: true,
    });
    vi.mocked(getWriterWorkspace).mockResolvedValue({
      ...initial,
      work: { ...initial.work, market: [], applied: [order] },
    });
    return { applied: true };
  });
  const root = createRootRoute({ component: Outlet });
  const route = createRoute({
    getParentRoute: () => root,
    path: "/writers",
    validateSearch: (search) => writerWorkspaceSearch.parse(search),
    component: () => (
      <WritersWorkspace signedIn initial={initial} search={route.useSearch()} />
    ),
  });
  const router = createRouter({
    routeTree: root.addChildren([route]),
    history: createMemoryHistory({
      initialEntries: ["/writers?view=available"],
    }),
  });
  render(<RouterProvider router={router} />);
  await user.click(
    await screen.findByRole("link", { name: /SE-48023.*Urban transport/ }),
  );
  await user.click(await screen.findByRole("button", { name: "Apply" }));
  expect(
    await screen.findByRole("button", { name: "Applied!" }),
  ).toBeDisabled();
  expect(router.state.location.search).toMatchObject({
    view: "available",
    order: "SE-48023",
  });
  expect(applyForWriterOrder).toHaveBeenCalledWith({
    data: { code: "SE-48023", tierRevision: 0 },
  });
  vi.mocked(getWriterWorkspace).mockResolvedValue(null as never);
});

it.each(["approved", "revision"] as const)(
  "shows the appropriate file sections on a writer’s %s order",
  async (stage) => {
    vi.mocked(getWriterWorkOrder).mockResolvedValue({
      ...detail,
      stage,
      assignmentId: "assignment",
      filesVisible: stage === "revision",
      materials: [{ id: 41, name: "brief.pdf", size: 500 }],
      documents: [
        {
          id: "draft",
          kind: "draft",
          name: "draft.docx",
          size: 600,
          at: "2026-12-05T18:00:00Z",
        },
      ],
      supportFiles: [
        {
          id: "report",
          kind: "grammar",
          name: "feedback.pdf",
          size: 100,
          at: "2026-12-05T18:30:00Z",
          writerName: "Taylor Reed",
        },
      ],
    });
    render(
      <WriterOrder
        code={detail.code}
        tierRevision={0}
        onChange={vi.fn()}
        onApplied={vi.fn()}
        onDecline={vi.fn()}
      />,
    );
    await screen.findByRole("heading", { name: "Order brief" });
    if (stage === "approved") {
      expect(screen.queryByText("brief.pdf")).not.toBeInTheDocument();
      expect(screen.queryByText("draft.docx")).not.toBeInTheDocument();
      expect(screen.queryByText("feedback.pdf")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("heading", { name: "Support Files" }),
      ).not.toBeInTheDocument();
    } else {
      expect(screen.getByText("brief.pdf")).toBeInTheDocument();
      expect(
        within(
          screen.getByRole("region", { name: "Your submitted files" }),
        ).getByText("draft.docx"),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "Download feedback.pdf" }),
      ).toHaveAttribute("href", "/api/writer-private-files/support-report");
      expect(
        screen.getByRole("button", { name: "Submit to Support" }),
      ).toBeInTheDocument();
    }
  },
);

it.each([
  ["promotion", 8_690, "$86.90"],
  ["demotion", 6_320, "$63.20"],
] as const)(
  "lets the writer reapply at the updated price after a %s",
  async (_change, feeCents, price) => {
    const user = userEvent.setup();
    vi.mocked(getWriterWorkOrder).mockResolvedValue(detail);
    vi.mocked(applyForWriterOrder)
      .mockReset()
      .mockResolvedValue({ applied: true });
    const order = {
      code: detail.code,
      onChange: vi.fn(),
      onApplied: vi.fn(),
      onDecline: vi.fn(),
    };
    const { rerender } = render(<WriterOrder {...order} tierRevision={0} />);
    await user.click(await screen.findByRole("button", { name: "Apply" }));
    expect(
      await screen.findByRole("button", { name: "Applied!" }),
    ).toBeDisabled();
    expect(applyForWriterOrder).toHaveBeenLastCalledWith({
      data: { code: detail.code, tierRevision: 0 },
    });

    vi.mocked(getWriterWorkOrder).mockResolvedValue({
      ...detail,
      feeCents,
      tierRevision: 1,
    });
    rerender(<WriterOrder {...order} tierRevision={1} />);
    expect(await screen.findByText(price)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(applyForWriterOrder).toHaveBeenLastCalledWith({
      data: { code: detail.code, tierRevision: 1 },
    });
  },
);
