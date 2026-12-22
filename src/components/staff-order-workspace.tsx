import { Link } from "@tanstack/react-router";
import { Bell } from "lucide-react";
import { OrderPanel } from "@/components/order-panel";
import { StaffCustomerPresence } from "@/components/staff-customer-presence";
import { StaffOrderDetails } from "@/components/staff-order-details";
import { StaffOrderEditAccess } from "@/components/order-edit-access";
import { StaffOrderEmail } from "@/components/staff-order-email";
import { StaffOrderPrice } from "@/components/staff-order-price";
import { StaffOrderStatus } from "@/components/staff-order-status";
import { StaffPaymentReminder } from "@/components/staff-payment-reminder";
import { Button } from "@/components/ui/button";
import { canCheckout, type AdminOrderView } from "@/lib/orders";
import type { StaffWriterSection } from "@/components/staff-writer-order";

export function StaffOrderWorkspace({
  order,
  now,
  replyNotice,
  writerUnread,
  openWriterMessages,
  writerSection,
  onRead,
  onSaved,
}: {
  order: AdminOrderView;
  now: number | null;
  replyNotice?: string;
  writerUnread?: number;
  openWriterMessages?: boolean;
  writerSection?: StaffWriterSection;
  onRead: () => void;
  onSaved: (message: string) => Promise<unknown>;
}) {
  return (
    <section
      id="staff-order-detail"
      aria-label={`Selected order ${order.code}`}
      className="scroll-mt-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
        <div>
          {order.clientName && (
            <p className="break-words text-sm font-semibold">
              {order.clientName}
            </p>
          )}
          <p className="break-all text-sm text-muted-foreground">
            {order.clientEmail}
          </p>
          <StaffCustomerPresence userId={order.clientId} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" className="xl:hidden" asChild>
            <a href="#staff-order-actions">Order actions</a>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link
              to="/admin"
              search={{ tab: "customers", customer: order.clientId }}
            >
              Customer profile
            </Link>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link to="/admin" search={{ tab: "requests", order: order.code }}>
              Order requests
            </Link>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link
              to="/admin"
              search={{
                tab: "notifications",
                customer: order.clientId,
                order: order.code,
              }}
            >
              <Bell /> Send notification
            </Link>
          </Button>
        </div>
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <OrderPanel
          order={order}
          now={now}
          staff
          replyNotice={replyNotice}
          onRead={onRead}
          writerUnread={writerUnread}
          openWriterMessages={openWriterMessages}
          writerSection={writerSection}
        />
        <aside
          id="staff-order-actions"
          aria-label="Order actions"
          className="min-w-0 scroll-mt-4 space-y-3"
        >
          <StaffOrderStatus
            key={`${order.status}:${order.checkoutStarted}`}
            order={order}
            now={now}
            onSaved={onSaved}
          />
          <StaffOrderEditAccess key={order.code} code={order.code} />
          <StaffOrderDetails
            key={order.detailsRevision}
            order={order}
            onSaved={() => onSaved("Order details saved.")}
          />
          {canCheckout(order) && <StaffPaymentReminder code={order.code} />}
          <StaffOrderPrice order={order} onSaved={onSaved} />
          <StaffOrderEmail order={order} />
        </aside>
      </div>
    </section>
  );
}
