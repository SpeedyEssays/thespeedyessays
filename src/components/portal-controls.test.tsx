import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";

import type { AdminOrderView, OrderView } from "@/lib/orders";
import { CustomerNotifications } from "./customer-notifications";
import { CustomerOrderTable } from "./customer-order-table";
import { CustomerOrderRequests } from "./customer-order-requests";
import { CustomerWallet } from "./customer-wallet";
import { OrderDeadline } from "./order-deadline";
import { OrderFeedbackForm } from "./order-feedback-form";
import { OrderFileUpload } from "./order-file-upload";
import { OrderPanel } from "./order-panel";
import { OrderPayment } from "./order-payment";
import { OrderTip } from "./order-tip";
import { StaffCampaigns } from "./staff-campaigns";
import { StaffNotifications } from "./staff-notifications";
import { StaffOrderDetails } from "./staff-order-details";
import { StaffOrderPrice } from "./staff-order-price";
import { StaffOrderStatus } from "./staff-order-status";
import { StaffPaymentReminder } from "./staff-payment-reminder";

const stubs = vi.hoisted(() => ({
  saveOrderFeedback: vi.fn(),
  updateOrderStatus: vi.fn(),
  updateStaffOrderDetails: vi.fn(),
  listStaffCustomers: vi.fn(),
  getStaffCustomer: vi.fn(),
  getOfferCampaignProgress: vi.fn(),
  queueOfferCampaign: vi.fn(),
  sendOfferEmail: vi.fn(),
  sendCustomerNotification: vi.fn(),
  broadcastCustomerNotification: vi.fn(),
  offerOrderPrice: vi.fn(),
  sendPaymentReminder: vi.fn(),
  listMyNotifications: vi.fn(),
  startCheckout: vi.fn(),
  approveOrder: vi.fn(),
  requestRevision: vi.fn(),
  requestOrderChange: vi.fn(),
  listCustomerOrderRequests: vi.fn(),
  payOrderFromWallet: vi.fn(),
  payOrderTipFromWallet: vi.fn(),
  uploadOrderFile: vi.fn(),
  prepareDeliveryPreview: vi.fn(),
  invalidate: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ invalidate: stubs.invalidate }),
  Link: ({
    to,
    search,
    hash,
    "aria-label": label,
    children,
  }: {
    to: string;
    search: Record<string, string>;
    hash?: string;
    "aria-label"?: string;
    children: ReactNode;
  }) => (
    <a
      aria-label={label}
      href={`${to}?${new URLSearchParams(search)}${hash ? `#${hash}` : ""}`}
    >
      {children}
    </a>
  ),
}));
vi.mock("@/components/chat-thread", () => ({ ChatThread: () => null }));
vi.mock("@/lib/order-edit.functions", () => ({
  getOrderEditRequest: vi.fn().mockResolvedValue(null),
  requestOrderEdit: vi.fn(),
  reviewOrderEdit: vi.fn(),
  saveCustomerOrderEdit: vi.fn(),
}));
vi.mock("@/lib/feedback.functions", () => ({
  saveOrderFeedback: stubs.saveOrderFeedback,
}));
vi.mock("@/lib/orders.functions", () => ({
  updateOrderStatus: stubs.updateOrderStatus,
  updateStaffOrderDetails: stubs.updateStaffOrderDetails,
  approveOrder: stubs.approveOrder,
  requestRevision: stubs.requestRevision,
  offerOrderPrice: stubs.offerOrderPrice,
}));
vi.mock("@/lib/order-requests.functions", () => ({
  requestOrderChange: stubs.requestOrderChange,
  listCustomerOrderRequests: stubs.listCustomerOrderRequests,
}));
vi.mock("@/lib/payments.functions", () => ({
  refreshPayment: vi.fn(),
  startCheckout: stubs.startCheckout,
}));
vi.mock("@/lib/wallet.functions", () => ({
  payOrderFromWallet: stubs.payOrderFromWallet,
  refreshWalletTopUp: vi.fn(),
  startWalletTopUp: vi.fn(),
}));
vi.mock("@/lib/order-tips.functions", () => ({
  checkOrderTip: vi.fn(),
  payOrderTipFromWallet: stubs.payOrderTipFromWallet,
  startOrderTipCheckout: vi.fn(),
}));
vi.mock("@/lib/files.functions", () => ({
  uploadOrderFile: stubs.uploadOrderFile,
  addOrderFilePreview: vi.fn(),
}));
vi.mock("@/lib/delivery-preview", () => ({
  canRenderFilePreview: (name: string) => /\.pdf$/i.test(name),
  prepareDeliveryPreview: stubs.prepareDeliveryPreview,
}));
vi.mock("@/lib/customers.functions", () => ({
  listStaffCustomers: stubs.listStaffCustomers,
  getStaffCustomer: stubs.getStaffCustomer,
}));
vi.mock("@/lib/notifications.functions", () => ({
  listMyNotifications: stubs.listMyNotifications,
  markNotificationsRead: vi.fn(),
  sendCustomerNotification: stubs.sendCustomerNotification,
  broadcastCustomerNotification: stubs.broadcastCustomerNotification,
  sendPaymentReminder: stubs.sendPaymentReminder,
}));
vi.mock("@/lib/discount-codes.functions", () => ({
  createDiscountCode: vi.fn(),
  setDiscountCodeActive: vi.fn(),
}));
vi.mock("@/lib/offer-email.functions", () => ({
  getOfferCampaignProgress: stubs.getOfferCampaignProgress,
  queueOfferCampaign: stubs.queueOfferCampaign,
  resumeOfferCampaign: vi.fn(),
  sendOfferEmail: stubs.sendOfferEmail,
}));

beforeEach(() => {
  vi.resetAllMocks();
  stubs.listCustomerOrderRequests.mockResolvedValue([]);
});

it("shows the USD wallet, invitation link, and referral credit", () => {
  render(
    <CustomerWallet
      checkoutClosed={false}
      wallet={{
        balanceCents: 300,
        referralCode: "sample",
        referralUrl: "https://example.test/refer/sample",
        canTopUp: false,
        topUps: [],
        entries: [
          {
            id: "award",
            kind: "referral-reward",
            amountCents: 300,
            description: "A friend you referred approved an order.",
            createdAt: "2026-11-27T08:00:00Z",
          },
        ],
      }}
    />,
  );
  expect(screen.getByText("Referral reward")).toBeInTheDocument();
  expect(screen.getByText("+$3.00 USD")).toBeInTheDocument();
  expect(screen.getByLabelText("Your invitation link")).toHaveValue(
    "https://example.test/refer/sample",
  );
  expect(screen.getByRole("button", { name: "Top Up" })).toBeDisabled();
});

it("calculates percentage tips and charges the selected custom tip separately", async () => {
  const user = userEvent.setup();
  stubs.payOrderTipFromWallet.mockResolvedValue({ ok: true });
  render(
    <OrderTip
      code="SE-48014"
      priceCents={4000}
      tip={null}
      walletBalanceCents={500}
      canPayOnline
    />,
  );
  await user.click(screen.getByRole("button", { name: "10% · $4.00" }));
  expect(
    screen.getByRole("button", { name: "Tip $4.00 from wallet" }),
  ).toBeEnabled();
  expect(stubs.payOrderTipFromWallet).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText("Custom tip in USD"), "0.75");
  expect(
    screen.getByRole("button", { name: "Tip $0.75 online" }),
  ).toBeDisabled();
  await user.click(
    screen.getByRole("button", { name: "Tip $0.75 from wallet" }),
  );
  expect(stubs.payOrderTipFromWallet).toHaveBeenCalledExactlyOnceWith({
    data: { code: "SE-48014", amountCents: 75 },
  });
  expect(stubs.payOrderFromWallet).not.toHaveBeenCalled();
});

it("uses the displayed price for wallet checkout", async () => {
  const user = userEvent.setup();
  stubs.payOrderFromWallet.mockResolvedValue({ ok: true });
  render(
    <OrderPayment
      code="SE-48014"
      wallet={{ balanceCents: 300, priceCents: 200 }}
    />,
  );
  await user.click(
    screen.getByRole("button", { name: "Pay $2.00 from wallet" }),
  );
  await waitFor(() =>
    expect(stubs.payOrderFromWallet).toHaveBeenCalledExactlyOnceWith({
      data: { code: "SE-48014", expectedCents: 200 },
    }),
  );
});

it.each([
  {
    paidAt: null,
    status: "awaiting-payment",
    button: "Cancel order",
    action: "Confirm cancellation",
    label: "Reason for cancellation",
    kind: "cancellation",
    result: "approved",
  },
  {
    paidAt: "2026-11-27T10:00:00Z",
    status: "in-progress",
    button: "Request a refund",
    action: "Send request",
    label: "Reason for refund",
    kind: "refund",
    result: "pending",
  },
])(
  "collects a reason and submits a customer $kind request",
  async ({ paidAt, status, button, action, label, kind, result }) => {
    const user = userEvent.setup();
    const order = {
      code: "SE-48014",
      status,
      paidAt,
      deliveredAt: null,
      price: 20,
      refundedCents: 0,
    } as OrderView;
    stubs.requestOrderChange.mockResolvedValue({ status: result });
    render(<CustomerOrderRequests order={order} />);
    await user.click(screen.getByText("Cancellation and refund options"));
    await user.click(screen.getByRole("button", { name: button }));
    expect(screen.getByRole("button", { name: action })).toBeDisabled();
    await user.type(
      screen.getByLabelText(label),
      "My project schedule has changed.",
    );
    await user.click(screen.getByRole("button", { name: action }));
    await waitFor(() =>
      expect(stubs.requestOrderChange).toHaveBeenCalledExactlyOnceWith({
        data: {
          code: "SE-48014",
          kind,
          reason: "My project schedule has changed.",
          requestId: expect.any(String),
        },
      }),
    );
  },
);

it("keeps individual campaign email and can queue an offer for all customers", async () => {
  const user = userEvent.setup();
  stubs.getOfferCampaignProgress.mockResolvedValue(null);
  stubs.queueOfferCampaign.mockResolvedValue({ total: 3 });
  render(<StaffCampaigns codes={[]} />);
  expect(screen.getByRole("radio", { name: "One customer" })).toBeChecked();
  expect(
    screen.getByRole("button", { name: "Send offer email" }),
  ).toBeDisabled();
  await user.click(screen.getByRole("radio", { name: "All customers" }));
  await user.type(screen.getByLabelText("Offer headline"), "A November offer");
  await user.type(
    screen.getByLabelText("Message"),
    "Save on your next project.",
  );
  await user.click(
    screen.getByRole("button", { name: "Send offer to all customers" }),
  );
  expect(
    await screen.findByText("Campaign queued for 3 customers."),
  ).toBeInTheDocument();
  expect(stubs.queueOfferCampaign).toHaveBeenCalledExactlyOnceWith({
    data: {
      requestId: expect.any(String),
      headline: "A November offer",
      message: "Save on your next project.",
      discountCode: undefined,
    },
  });
  expect(stubs.sendOfferEmail).not.toHaveBeenCalled();
});

it("allows a customer to rate an approved order without a comment, then edit the feedback", async () => {
  const user = userEvent.setup();
  const code = "SE-48001";
  stubs.saveOrderFeedback.mockImplementation(async ({ data }) => ({
    rating: data.rating,
    comment: data.comment,
    createdAt: "2026-11-25T12:00:00.000Z",
    updatedAt: "2026-11-25T12:00:00.000Z",
  }));
  render(<OrderFeedbackForm code={code} feedback={null} />);

  expect(screen.getByRole("button", { name: "Save feedback" })).toBeDisabled();
  await user.click(screen.getByRole("radio", { name: "0 stars" }));
  await user.click(screen.getByRole("button", { name: "Save feedback" }));
  await screen.findByText("Feedback saved.");
  expect(stubs.saveOrderFeedback).toHaveBeenLastCalledWith({
    data: { code, rating: 0, comment: "" },
  });

  await user.click(screen.getByRole("radio", { name: "4 stars" }));
  await user.type(
    screen.getByLabelText("Comment (optional)"),
    "More charts would help.",
  );
  await user.click(screen.getByRole("button", { name: "Update feedback" }));
  expect(stubs.saveOrderFeedback).toHaveBeenLastCalledWith({
    data: { code, rating: 4, comment: "More charts would help." },
  });
});

it("lets staff reopen the same cancelled order without selecting customer approval or unverified payment", async () => {
  const user = userEvent.setup();
  const order = {
    code: "SE-48001",
    status: "cancelled",
    checkoutStarted: false,
    paidAt: null,
    dueAt: new Date(Date.now() + 3_600_000).toISOString(),
    deliveryVersion: 0,
    files: [],
  } as unknown as AdminOrderView;
  const onSaved = vi.fn().mockResolvedValue(undefined);
  stubs.updateOrderStatus.mockResolvedValue({ ok: true });
  render(<StaffOrderStatus order={order} now={Date.now()} onSaved={onSaved} />);

  expect(
    screen.queryByRole("option", { name: "Approved" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("option", { name: "Paid" }),
  ).not.toBeInTheDocument();
  expect(screen.getByLabelText("Change order status")).toHaveValue(
    "awaiting-payment",
  );
  await user.click(screen.getByRole("button", { name: "Reopen order" }));
  expect(stubs.updateOrderStatus).toHaveBeenCalledWith({
    data: {
      code: order.code,
      status: "awaiting-payment",
      currentStatus: "cancelled",
      deliveryVersion: 0,
    },
  });
  expect(onSaved).toHaveBeenCalledWith("Order reopened.");
});

it("requires a new deadline when staff reopens an overdue order", async () => {
  const user = userEvent.setup();
  const now = Date.now();
  const order = {
    code: "SE-48001",
    status: "cancelled",
    checkoutStarted: false,
    paidAt: null,
    dueAt: new Date(now - 3_600_000).toISOString(),
    deliveryVersion: 0,
    files: [],
  } as unknown as AdminOrderView;
  stubs.updateOrderStatus.mockResolvedValue({ ok: true });
  render(<StaffOrderStatus order={order} now={now} onSaved={vi.fn()} />);
  const reopen = screen.getByRole("button", { name: "Reopen order" });
  expect(reopen).toBeDisabled();
  await user.selectOptions(screen.getByLabelText("Unit"), "days");
  const duration = screen.getByLabelText("Time allowed");
  await user.type(duration, "15");
  expect(reopen).toBeDisabled();
  await user.clear(duration);
  await user.type(duration, "14");
  await user.click(reopen);
  expect(stubs.updateOrderStatus).toHaveBeenCalledExactlyOnceWith({
    data: {
      code: order.code,
      status: "awaiting-payment",
      currentStatus: "cancelled",
      deliveryVersion: 0,
      deadlineHours: 336,
    },
  });
});

it("requires staff to select a delivery type and a review PDF for a Word final", async () => {
  const user = userEvent.setup();
  const original = new File(["word"], "Final.docx");
  const pdf = new File(["PDF export"], "Final.pdf", {
    type: "application/pdf",
  });
  const preview = new File(["protected preview"], "preview.pdf", {
    type: "application/pdf",
  });
  stubs.prepareDeliveryPreview.mockResolvedValue(preview);
  stubs.uploadOrderFile.mockResolvedValue({ ok: true });
  render(<OrderFileUpload code="SE-48001" staff />);

  const upload = screen.getByLabelText("Choose files for this customer");
  expect(upload).toBeDisabled();
  await user.selectOptions(screen.getByLabelText("Delivery type"), "final");
  await user.upload(upload, original);
  expect(screen.getByRole("button", { name: "Upload files" })).toBeDisabled();
  await user.upload(screen.getByLabelText("Preview PDF for Final.docx"), pdf);
  await user.click(screen.getByRole("button", { name: "Upload files" }));
  await screen.findByText(
    "Files prepared. Mark the order delivered to share the previews.",
  );
  expect(stubs.prepareDeliveryPreview).toHaveBeenCalledWith(pdf, "SE-48001");
  const data = stubs.uploadOrderFile.mock.calls[0][0].data as FormData;
  expect(data.get("kind")).toBe("final");
  expect(data.get("file")).toBe(original);
  expect(data.get("preview")).toBe(preview);
});

function deliveredOrder() {
  const deliveredAt = new Date().toISOString();
  return {
    id: 1,
    code: "SE-48001",
    title: "Delivery test",
    type: "Essay",
    service: "writing",
    pages: 1,
    price: 12,
    dueAt: deliveredAt,
    deliveredAt,
    updatedAt: deliveredAt,
    deliveryVersion: 3,
    status: "completed",
    revisionStatus: "available",
    files: [
      {
        id: 42,
        kind: "final",
        name: "Final.docx",
        size: 7000,
        access: "preview",
        hasPreview: true,
        createdAt: deliveredAt,
      },
      {
        id: 43,
        kind: "report",
        name: "Report.pdf",
        size: 2500,
        access: "original",
        hasPreview: false,
        createdAt: deliveredAt,
      },
    ],
  } as OrderView;
}

it.each([
  { staff: false, deliveries: "Files from support", uploads: "Your uploads" },
  {
    staff: true,
    deliveries: "Files for customer",
    uploads: "Customer uploads",
  },
])(
  "identifies revised files by upload time with the newest at the top under $deliveries",
  async ({ staff, deliveries, uploads }) => {
    const order = deliveredOrder();
    const [final] = order.files;
    const previousUpload = "2026-12-01T01:15:00.000Z";
    const latestUpload = "2026-12-01T18:32:00.000Z";
    order.files = [
      { ...final, createdAt: previousUpload },
      { ...final, id: 41, createdAt: latestUpload },
      {
        ...final,
        id: 40,
        kind: "brief",
        name: "Customer brief.pdf",
        createdAt: "2026-11-30T16:52:00.000Z",
        access: "original",
        hasPreview: false,
      },
    ];
    render(<OrderPanel order={order} now={Date.now()} staff={staff} />);
    if (!staff) {
      await userEvent
        .setup()
        .click(screen.getByRole("tab", { name: "Files & approval" }));
    }

    const rows = within(
      screen.getByRole("region", { name: deliveries }),
    ).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    const [latest, previous] = rows;
    expect(latest).toHaveTextContent("Uploaded 13:32 01/DEC/2026");
    expect(previous).toHaveTextContent("Uploaded 20:15 30/NOV/2026");
    expect(within(latest).getByText("13:32 01/DEC/2026")).toHaveAttribute(
      "datetime",
      latestUpload,
    );
    expect(
      within(latest).getByRole("link", { name: "Open preview of Final.docx" }),
    ).toHaveAttribute("href", "/api/files/41?preview=1");
    expect(screen.getByRole("region", { name: uploads })).toHaveTextContent(
      "Uploaded 11:52 30/NOV/2026",
    );
  },
);

it("keeps all orders reachable through the table, status filters and search", async () => {
  const user = userEvent.setup();
  const orders = Array.from({ length: 14 }, (_, index): OrderView => ({
    ...deliveredOrder(),
    code: `SE-${48001 + index}`,
    title: index === 13 ? "Environmental policy review" : `Essay ${index + 1}`,
    status: index === 13 ? "awaiting-payment" : "completed",
  }));
  render(
    <CustomerOrderTable
      orders={orders}
      now={Date.now()}
      unreadByOrder={{ "SE-48014": 2 }}
    />,
  );

  const table = screen.getByRole("table", { name: "Your orders" });
  expect(within(table).getAllByRole("row")).toHaveLength(13);
  expect(
    within(table).getByRole("columnheader", { name: "Total in USD" }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Next" }));
  const orderLink = screen.getByRole("link", {
    name: "Open order SE-48014 Environmental policy review",
  });
  expect(orderLink).toHaveAttribute(
    "href",
    "/dashboard?order=SE-48014#customer-order-details",
  );
  const row = screen.getByRole("row", { name: /SE-48014/ });
  expect(within(row).getByText("Awaiting payment")).toBeVisible();
  expect(within(row).getAllByText("2 unread").length).toBeGreaterThan(0);

  await user.selectOptions(screen.getByLabelText("Status"), "awaiting-payment");
  expect(within(table).getAllByRole("row")).toHaveLength(2);
  await user.type(
    screen.getByRole("searchbox", { name: "Find an order" }),
    "missing title",
  );
  expect(
    screen.getByText("No orders match your search or status filter."),
  ).toBeVisible();
  await user.clear(screen.getByRole("searchbox", { name: "Find an order" }));
  await user.type(
    screen.getByRole("searchbox", { name: "Find an order" }),
    "SE-48014",
  );
  expect(screen.getByRole("link", { name: /SE-48014/ })).toBeVisible();
});

it("expands the complete instructions and keeps files and unread messages one tab away", async () => {
  const user = userEvent.setup();
  const instructions =
    "Review both sources.\n".repeat(12) + "Include the complete bibliography.";
  render(
    <OrderPanel
      order={{ ...deliveredOrder(), instructions }}
      now={Date.now()}
      unreadMessages={2}
    />,
  );

  await user.click(screen.getByRole("tab", { name: "Overview" }));
  const showMore = screen.getByRole("button", { name: "Show more" });
  expect(showMore).toHaveAttribute("aria-expanded", "false");
  const content = document.getElementById(
    showMore.getAttribute("aria-controls")!,
  );
  expect(content?.textContent).not.toContain(
    "Include the complete bibliography.",
  );
  await user.click(showMore);
  expect(content?.textContent).toBe(instructions);
  await user.click(screen.getByRole("button", { name: "Show less" }));
  expect(content?.textContent).not.toContain(
    "Include the complete bibliography.",
  );

  await user.click(screen.getByRole("tab", { name: "Files & approval" }));
  expect(screen.getByRole("region", { name: "Your uploads" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Approve order" })).toBeVisible();
  await user.click(screen.getByRole("tab", { name: "Messages 2 unread" }));
  expect(screen.getByRole("heading", { name: "Order messages" })).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "Approve order" }),
  ).not.toBeInTheDocument();
});

it("counts down from the saved deadline and marks an active order overdue at expiry", () => {
  const deadline = Date.parse("2026-12-10T12:00:00Z");
  const order = {
    ...deliveredOrder(),
    status: "awaiting-payment" as const,
    dueAt: new Date(deadline).toISOString(),
    deliveredAt: null,
  };
  const { rerender } = render(<OrderDeadline order={order} now={null} />);
  const date = screen.getByText("07:00 10/DEC/2026");
  expect(date).toHaveAttribute("datetime", order.dueAt);
  expect(date.closest("[title]")).toHaveAttribute("title", "07:00 10/DEC/2026");
  rerender(<OrderDeadline order={order} now={deadline - 12 * 86_400_000} />);
  expect(screen.getByText("Due in 12 days")).toHaveClass("text-success");
  rerender(<OrderDeadline order={order} now={deadline + 25 * 3_600_000} />);
  expect(screen.getByText("Overdue by 1 day 1 hour")).toHaveClass(
    "text-destructive",
  );
});

it("keeps saved staff deadlines exact and converts new ones from Eastern time", async () => {
  const agreedDueAt = "2026-11-01T06:30:45.000Z";
  const order = {
    ...deliveredOrder(),
    agreedDueAt,
    detailsRevision: 2,
    subject: "Literature",
    style: "APA 7",
    sources: 2,
    paidAt: "2026-11-01T04:00:00.000Z",
  } as AdminOrderView;
  const onSaved = vi.fn().mockResolvedValue(undefined);
  stubs.updateStaffOrderDetails.mockResolvedValue({ ok: true });
  render(<StaffOrderDetails order={order} onSaved={onSaved} />);
  fireEvent.click(screen.getByText("Edit order details"));
  const deadline = screen.getByLabelText("Agreed deadline (Eastern time)");
  expect(deadline).toHaveValue("2026-11-01T01:30");
  const save = screen.getByRole("button", { name: /save/i });
  const form = save.closest("form")!;
  fireEvent.submit(form);
  await waitFor(() => expect(save).not.toBeDisabled());
  expect(stubs.updateStaffOrderDetails).toHaveBeenLastCalledWith({
    data: expect.objectContaining({ agreedDueAt }),
  });

  fireEvent.change(deadline, { target: { value: "2026-11-29T12:21" } });
  fireEvent.submit(form);
  await waitFor(() => expect(save).not.toBeDisabled());
  expect(stubs.updateStaffOrderDetails).toHaveBeenLastCalledWith({
    data: expect.objectContaining({ agreedDueAt: "2026-11-29T17:21:00.000Z" }),
  });

  fireEvent.change(deadline, { target: { value: "2026-03-08T02:30" } });
  fireEvent.submit(form);
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Choose a valid date and time",
  );
  expect(stubs.updateStaffOrderDetails).toHaveBeenCalledTimes(2);
});

it("lets an eligible customer set a one-hour deadline for an overdue revision", async () => {
  const user = userEvent.setup();
  const now = Date.now();
  const order = {
    ...deliveredOrder(),
    dueAt: new Date(now - 3_600_000).toISOString(),
  };
  const notes = "Please add the cover page.";
  stubs.requestRevision.mockResolvedValue({ ok: true });
  render(<OrderPanel order={order} now={now} />);

  await user.click(screen.getByRole("button", { name: "Request a revision" }));
  await user.type(screen.getByLabelText("What needs to change?"), notes);
  const submit = screen.getByRole("button", { name: "Send revision request" });
  expect(submit).toBeDisabled();
  await user.type(screen.getByLabelText("Time allowed"), "1");
  await user.click(submit);
  await screen.findByText("Revision requested.");
  expect(stubs.requestRevision).toHaveBeenCalledExactlyOnceWith({
    data: { code: order.code, deliveryVersion: 3, notes, deadlineHours: 1 },
  });
});

it("offers the preview and a red revision action alongside approval, then shows the clean download and rating", async () => {
  const user = userEvent.setup();
  const order = deliveredOrder();
  stubs.approveOrder.mockResolvedValue({ ok: true });
  const { rerender } = render(<OrderPanel order={order} now={Date.now()} />);

  expect(
    screen.getByRole("link", { name: "Open preview of Final.docx" }),
  ).toHaveAttribute("href", "/api/files/42?preview=1");
  expect(
    screen.queryByRole("link", { name: "Download Final.docx" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "Originality report" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Request a revision" }),
  ).toHaveAttribute("data-variant", "destructive");
  const approve = screen.getByRole("button", { name: "Approve order" });
  expect(approve).toHaveClass("bg-success");
  await user.click(approve);
  await waitFor(() =>
    expect(stubs.approveOrder).toHaveBeenCalledWith({
      data: { code: order.code, deliveryVersion: 3 },
    }),
  );
  rerender(
    <OrderPanel
      now={Date.now()}
      order={{
        ...order,
        status: "approved",
        approvedAt: order.deliveredAt,
        files: order.files.map((file) => ({ ...file, access: "original" })),
      }}
    />,
  );
  expect(
    screen.getByRole("link", { name: "Download Final.docx" }),
  ).toHaveTextContent("Download clean copy");
  await user.click(screen.getByRole("tab", { name: "Requests & feedback" }));
  expect(
    screen.getByRole("heading", { name: "Rate your order" }),
  ).toBeInTheDocument();
});

it("removes the customer revision action after the window closes and keeps approval available", () => {
  const order = deliveredOrder();
  render(
    <OrderPanel
      order={{ ...order, revisionStatus: "expired" }}
      now={Date.now()}
    />,
  );
  expect(
    screen.queryByRole("button", { name: "Request a revision" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByText(/The 14-day revision window has ended/),
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Approve order" })).toBeEnabled();
});

it("keeps approval out of the staff view of a delivered order", () => {
  render(<OrderPanel order={deliveredOrder()} now={Date.now()} staff />);
  expect(
    screen.queryByRole("button", { name: "Approve order" }),
  ).not.toBeInTheDocument();
});

it("sends a portal offer only to the recipient selected by staff", async () => {
  const user = userEvent.setup();
  const recipient = {
    id: "customer-1",
    email: "customer@example.test",
    displayName: "Customer",
  };
  stubs.listStaffCustomers.mockResolvedValue([recipient]);
  stubs.sendCustomerNotification.mockResolvedValue({ ok: true });
  render(<StaffNotifications />);

  await user.type(screen.getByLabelText("Find a customer"), recipient.email);
  await user.click(screen.getByRole("button", { name: "Search" }));
  await user.selectOptions(
    await screen.findByLabelText("Customer search results"),
    recipient.id,
  );
  await user.selectOptions(screen.getByLabelText("Type"), "offer");
  await user.type(screen.getByLabelText("Title"), "November offer");
  await user.type(
    screen.getByLabelText("Message"),
    "Ask us for this week’s offer.",
  );
  expect(stubs.sendCustomerNotification).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Send offer" }));
  await screen.findByText(
    "Sent to customer@example.test in the customer portal.",
  );
  expect(stubs.sendCustomerNotification).toHaveBeenCalledWith({
    data: {
      requestId: expect.any(String),
      userId: recipient.id,
      kind: "offer",
      title: "November offer",
      body: "Ask us for this week’s offer.",
    },
  });
});

it("sends the same announcement to all customer inboxes without order details", async () => {
  const user = userEvent.setup();
  stubs.getStaffCustomer.mockResolvedValue(null);
  stubs.broadcastCustomerNotification.mockResolvedValue({ count: 23 });
  render(<StaffNotifications customerId="customer-1" orderCode="SE-48008" />);
  await user.click(screen.getByRole("radio", { name: "All customers" }));
  expect(screen.queryByLabelText("Find a customer")).toBeNull();
  await user.type(screen.getByLabelText("Title"), "New service");
  await user.type(
    screen.getByLabelText("Message"),
    "Presentation options are available.",
  );
  await user.click(
    screen.getByRole("button", { name: "Send to all customers" }),
  );
  await screen.findByText("Sent to 23 customers in the portal.");
  expect(stubs.broadcastCustomerNotification).toHaveBeenCalledExactlyOnceWith({
    data: {
      requestId: expect.any(String),
      kind: "notice",
      title: "New service",
      body: "Presentation options are available.",
    },
  });
  expect(stubs.sendCustomerNotification).not.toHaveBeenCalled();
});

it("lets staff send a lower total for the selected unpaid order", async () => {
  const user = userEvent.setup();
  const order = {
    ...deliveredOrder(),
    status: "awaiting-payment",
    price: 20,
    paidAt: null,
    checkoutStarted: false,
  } as AdminOrderView;
  const saved = vi.fn().mockResolvedValue(undefined);
  stubs.offerOrderPrice.mockResolvedValue({ ok: true });
  const { rerender } = render(
    <StaffOrderPrice order={order} onSaved={saved} />,
  );
  await user.type(screen.getByLabelText("New total (USD)"), "17.50");
  await user.click(
    screen.getByRole("button", { name: "Save price & notify customer" }),
  );
  await waitFor(() =>
    expect(saved).toHaveBeenCalledWith(
      "Special price of $17.50 USD sent to the customer portal.",
    ),
  );
  expect(stubs.offerOrderPrice).toHaveBeenCalledExactlyOnceWith({
    data: {
      code: order.code,
      expectedCents: 2000,
      priceCents: 1750,
      requestId: expect.any(String),
    },
  });
  rerender(
    <StaffOrderPrice
      order={{ ...order, checkoutStarted: true }}
      onSaved={saved}
    />,
  );
  expect(
    screen.queryByRole("button", { name: "Save price & notify customer" }),
  ).toBeNull();
});

it.each(["awaiting-payment", "in-progress"] as const)(
  "lets a customer retry payment for a saved %s order and contact support",
  async (status) => {
    const user = userEvent.setup();
    const order = { ...deliveredOrder(), status, paidAt: null };
    stubs.startCheckout
      .mockRejectedValueOnce(new Error("Checkout is unavailable right now."))
      .mockResolvedValueOnce({ url: "#checkout-retry" });
    const { rerender } = render(<OrderPanel order={order} now={Date.now()} />);

    await user.click(screen.getByRole("button", { name: "Complete payment" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Checkout is unavailable right now.",
    );
    expect(
      screen.getByRole("link", { name: "contact support" }),
    ).toHaveAttribute("href", `/dashboard?tab=chat&order=${order.code}`);
    await user.click(screen.getByRole("button", { name: "Complete payment" }));
    expect(stubs.startCheckout).toHaveBeenCalledTimes(2);
    expect(stubs.startCheckout).toHaveBeenLastCalledWith({
      data: { code: order.code },
    });
    expect(window.location.hash).toBe("#checkout-retry");

    rerender(
      <OrderPanel
        now={Date.now()}
        order={{
          ...order,
          status: "in-progress",
          paidAt: order.placedAt || order.updatedAt,
        }}
      />,
    );
    expect(screen.getByText("Payment confirmed")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Complete payment" }),
    ).toBeNull();
  },
);

it("lets staff send a payment reminder for the selected order", async () => {
  const user = userEvent.setup();
  stubs.sendPaymentReminder.mockResolvedValue({ ok: true });
  render(<StaffPaymentReminder code="SE-48008" />);

  await user.click(
    screen.getByRole("button", { name: "Send payment reminder" }),
  );
  await screen.findByText(
    "Payment reminder for SE-48008 sent to the customer portal.",
  );
  expect(stubs.sendPaymentReminder).toHaveBeenCalledExactlyOnceWith({
    data: { code: "SE-48008", requestId: expect.any(String) },
  });
});

it("shows a USD payment reminder and opens checkout for the linked order", async () => {
  const user = userEvent.setup();
  const entry = {
    id: "reminder",
    kind: "payment-reminder",
    title: "Payment reminder for SE-48008",
    body: "Use Complete payment to pay the balance on your order.",
    senderName: "Marvin",
    createdAt: "2026-11-25T22:00:00.000Z",
    readAt: null,
    orderCode: "SE-48008",
    payment: { topic: "Demo order", paid: false, payable: true, amount: 8.96 },
  };
  stubs.listMyNotifications.mockResolvedValue({
    entries: [entry],
    page: 0,
    filter: "all",
    unreadOnly: false,
    hasMore: false,
  });
  stubs.startCheckout.mockResolvedValue({ url: "#order-reminder-checkout" });
  render(<CustomerNotifications unread={1} onRead={vi.fn()} />);

  await user.click(
    await screen.findByRole("button", {
      name: /Payment reminder for SE-48008/,
    }),
  );
  expect(screen.getByText("Amount due · $8.96 USD")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Complete payment" }));
  expect(stubs.startCheckout).toHaveBeenCalledExactlyOnceWith({
    data: { code: "SE-48008" },
  });
  expect(window.location.hash).toBe("#order-reminder-checkout");
});
