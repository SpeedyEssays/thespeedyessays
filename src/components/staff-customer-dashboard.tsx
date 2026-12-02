import { useCallback } from "react";
import { Link } from "@tanstack/react-router";

import { LocalTime } from "@/components/local-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getStaffCustomerDashboard } from "@/lib/customers.functions";
import { notificationLabels } from "@/lib/portal-notifications";
import { formatUSD } from "@/lib/pricing";
import { useInboxData } from "@/lib/use-inbox-data";

export function StaffCustomerDashboard({ id }: { id: string }) {
  const load = useCallback(() => getStaffCustomerDashboard({ data: id }), [id]);
  const { data, error, refresh } = useInboxData(load, 30_000);

  return (
    <section
      className="my-5 space-y-4 rounded-xl border bg-secondary/25 p-4"
      aria-label="Customer dashboard preview"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-sans text-lg font-semibold">Dashboard preview</h3>
        <Badge variant="outline">Read-only</Badge>
      </div>
      {error && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="status" className="text-sm text-destructive">
            The preview couldn’t load.
          </p>
          <Button size="sm" variant="outline" onClick={refresh}>
            Retry
          </Button>
        </div>
      )}
      {!data && !error && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading dashboard preview…
        </p>
      )}
      {data && (
        <>
          <dl className="grid grid-cols-2 gap-3 rounded-lg border bg-card p-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs text-muted-foreground">Wallet balance</dt>
              <dd className="font-semibold">
                {formatUSD(data.balanceCents / 100)} USD
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">
                Unread notifications
              </dt>
              <dd className="font-semibold">{data.unread}</dd>
            </div>
            {data.account && (
              <>
                <div>
                  <dt className="text-xs text-muted-foreground">
                    Sign-in status
                  </dt>
                  <dd className="font-semibold">
                    {data.account.blocked
                      ? "Blocked"
                      : data.account.emailConfirmed
                        ? "Email confirmed"
                        : "Awaiting email confirmation"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Joined</dt>
                  <dd>
                    <LocalTime at={data.account.joinedAt} />
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">
                    Last sign-in
                  </dt>
                  <dd>
                    {data.account.lastSignInAt ? (
                      <LocalTime at={data.account.lastSignInAt} />
                    ) : (
                      "No sign-in recorded"
                    )}
                  </dd>
                </div>
              </>
            )}
          </dl>
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-semibold">Recent orders</h4>
              {data.recentOrders.length > 0 && (
                <Button asChild size="sm" variant="outline">
                  <Link to="/admin" search={{ tab: "orders", customer: id }}>
                    All customer orders
                  </Link>
                </Button>
              )}
            </div>
            {data.recentOrders.length > 0 ? (
              <div className="rounded-lg border bg-card">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">Order</TableHead>
                      <TableHead scope="col">Status</TableHead>
                      <TableHead scope="col">Placed</TableHead>
                      <TableHead scope="col">Payment</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.recentOrders.map((order) => (
                      <TableRow key={order.code}>
                        <TableCell>
                          <Link
                            to="/admin"
                            search={{
                              tab: "orders",
                              customer: id,
                              order: order.code,
                            }}
                            className="font-semibold underline underline-offset-2"
                          >
                            {order.code}
                          </Link>
                          <p
                            className="max-w-52 truncate text-xs text-muted-foreground"
                            title={order.topic}
                          >
                            {order.topic}
                          </p>
                        </TableCell>
                        <TableCell>{order.status}</TableCell>
                        <TableCell className="text-xs">
                          <LocalTime at={order.placedAt} />
                        </TableCell>
                        <TableCell>
                          <span className="font-medium">
                            {formatUSD(order.amount)} USD
                          </span>
                          <span className="ml-2 text-xs text-muted-foreground">
                            {order.payment}
                          </span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                This customer hasn’t placed an order.
              </p>
            )}
          </div>
          <div className="space-y-2">
            <h4 className="text-sm font-semibold">Recent notifications</h4>
            {data.notifications.length > 0 ? (
              <ul className="divide-y rounded-lg border bg-card">
                {data.notifications.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 text-sm"
                  >
                    <span className="wrap-anywhere flex-1 basis-44 font-medium">
                      {item.title}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {notificationLabels[item.kind]} ·{" "}
                      <LocalTime at={item.createdAt} />
                    </span>
                    {item.unread && <Badge variant="secondary">Unread</Badge>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                No notifications have been sent to this customer.
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
