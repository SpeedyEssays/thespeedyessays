import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { OrderPanel } from "./order-panel";
import type { OrderView } from "@/lib/orders";

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useRouter: () => ({ invalidate: vi.fn() }),
}));
vi.mock("@/components/staff-writer-order", () => ({
  StaffWriterOrder: () => null,
}));
vi.mock("@/components/chat-thread", () => ({ ChatThread: () => null }));
vi.mock("@/components/order-file-upload", () => ({
  AddFilePreview: () => null,
  OrderFileUpload: () => null,
}));

const order = {
  code: "SE-48012",
  title: "Research paper",
  status: "in-progress",
  service: "writing",
  type: "essay",
  subject: "History",
  level: "college",
  style: "APA",
  pages: 4,
  sources: 2,
  price: 40,
  paidAt: "2026-12-04T11:00:00Z",
  dueAt: "2026-12-07T12:00:00Z",
  files: [],
} as unknown as OrderView;

it("collapses long order instructions for Support and shows the full text on demand", async () => {
  const user = userEvent.setup();
  const end = "Include the source list in the final copy.";
  const instructions =
    Array.from({ length: 8 }, () => "Follow the brief for each section.").join(
      "\n",
    ) +
    "\n" +
    end;
  const { rerender } = render(
    <OrderPanel order={{ ...order, instructions }} now={null} staff />,
  );
  const expand = screen.getByRole("button", { name: "Show more" });
  expect(expand).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByText(new RegExp(end))).not.toBeInTheDocument();

  await user.click(expand);
  expect(screen.getByText(new RegExp(end))).toBeInTheDocument();
  const collapse = screen.getByRole("button", { name: "Show less" });
  expect(collapse).toHaveAttribute("aria-expanded", "true");
  await user.click(collapse);
  expect(screen.queryByText(new RegExp(end))).not.toBeInTheDocument();

  rerender(
    <OrderPanel order={{ ...order, instructions: end }} now={null} staff />,
  );
  expect(screen.getByText(end)).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Show more" }),
  ).not.toBeInTheDocument();
});
