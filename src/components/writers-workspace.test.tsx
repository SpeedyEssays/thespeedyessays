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
import type { getWriterWorkspace } from "@/lib/writers.functions";

vi.mock("@/lib/use-writer-finance-updates", () => ({
  useWriterFinanceUpdates: vi.fn(),
}));
vi.mock("@/lib/writers.functions", () => ({
  getWriterWorkspace: vi.fn().mockResolvedValue(null),
  markWriterThreadRead: vi.fn(),
}));
vi.mock("@/components/writer-support", () => ({
  WriterSupportWidget: () => null,
}));

const initial: Awaited<ReturnType<typeof getWriterWorkspace>> = {
  account: {
    name: "Taylor Reed",
    email: "writer@example.test",
    phone: "",
    phoneCountry: null,
    writerNumber: 40021,
    status: "active",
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
    rating15: { count: 15, average: 4.6 },
    rating30: { count: 30, average: 4.5 },
    offerDecisions30: { accepted: 12, rejected: 2 },
  },
};

it("puts live account metrics in the header and navigates the Writing Guide above Legal", async () => {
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
  expect(
    within(header).getByRole("link", { name: /USD\s83\.00/ }),
  ).toBeInTheDocument();
  expect(
    within(header).getByRole("link", { name: "4.6 / 5" }),
  ).toBeInTheDocument();
  expect(
    within(header).getByText("12 accepted and 2 rejected"),
  ).toBeInTheDocument();
  expect(screen.getAllByText("Welcome, Taylor Reed")).toHaveLength(1);
  expect(
    screen.getByRole("table", { name: "Available orders" }),
  ).toBeInTheDocument();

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
});
