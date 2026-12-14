"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Plus, RefreshCw } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { AuthGuard } from "@/components/auth-guard";
import { OrderStatusBadge } from "@/components/order-status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ApiError, apiRequest } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { DashboardSummary, User } from "@/lib/types";

type MetricTone = "forest" | "warm" | "amber" | "sage" | "alert";

const METRIC_CARD_STYLES: Record<
  MetricTone,
  { card: string; label: string; value: string }
> = {
  forest: {
    card: "bg-card-forest-bg border-card-forest-bg",
    label: "text-card-forest-sub",
    value: "text-card-forest-fg",
  },
  warm: {
    card: "bg-card-warm-bg border-card-warm-border",
    label: "text-muted-foreground",
    value: "text-foreground",
  },
  amber: {
    card: "bg-card-amber-bg border-card-amber-border",
    label: "text-card-amber-fg",
    value: "text-card-amber-fg",
  },
  sage: {
    card: "bg-card-sage-bg border-card-sage-border",
    label: "text-card-sage-fg",
    value: "text-card-sage-fg",
  },
  alert: {
    card: "bg-card-alert-bg border-card-alert-border",
    label: "text-card-alert-fg",
    value: "text-card-alert-fg",
  },
};

function SummaryMetricCard({
  label,
  value,
  tone = "warm",
  className = "",
}: {
  label: string;
  value: string | number;
  tone?: MetricTone;
  className?: string;
}) {
  const styles = METRIC_CARD_STYLES[tone];
  return (
    <Card className={`${styles.card} py-3 sm:py-5 ${className}`.trim()}>
      <CardContent className="space-y-0.5 sm:space-y-1">
        <p className={`text-[11px] sm:text-sm ${styles.label}`}>{label}</p>
        <p className={`text-lg sm:text-2xl font-semibold tracking-tight tabular-nums ${styles.value}`}>
          {value}
        </p>
      </CardContent>
    </Card>
  );
}

function DashboardContent({ user }: { user: User }) {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => {
    setLoading(true);
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let active = true;
    apiRequest<DashboardSummary>("/api/dashboard/summary")
      .then((data) => {
        if (!active) return;
        setSummary(data);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.message
            : "Could not load dashboard summary."
        );
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  return (
    <AppShell
      user={user}
      title="Dashboard"
      actions={
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 px-2.5 text-xs flex-1 sm:flex-initial sm:h-9 sm:px-3 sm:text-sm"
            onClick={reload}
            disabled={loading}
          >
            <RefreshCw className="size-3.5 sm:size-4" />
            <span>Refresh</span>
          </Button>
          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-8 px-2.5 text-xs flex-1 sm:flex-initial sm:h-9 sm:px-3 sm:text-sm"
          >
            <Link href="/products/new">
              <Plus className="size-3.5 sm:size-4" />
              <span>Add product</span>
            </Link>
          </Button>
          <Button
            asChild
            size="sm"
            className="h-8 px-2.5 text-xs flex-1 sm:flex-initial sm:h-9 sm:px-3 sm:text-sm"
          >
            <Link href="/orders/new">
              <Plus className="size-3.5 sm:size-4" />
              <span>New order</span>
            </Link>
          </Button>
        </div>
      }
    >
      {error ? (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertDescription className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 w-full">
            <span>{error}</span>
            <Button type="button" variant="outline" size="sm" onClick={reload}>
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      ) : loading || !summary ? (
        <div className="space-y-4 sm:space-y-6">
          <div className="grid gap-2.5 sm:gap-4 grid-cols-2 lg:grid-cols-3">
            <Skeleton className="h-16 sm:h-24 w-full col-span-2 lg:col-span-1" />
            <Skeleton className="h-16 sm:h-24 w-full" />
            <Skeleton className="h-16 sm:h-24 w-full" />
            <Skeleton className="h-16 sm:h-24 w-full" />
            <Skeleton className="h-16 sm:h-24 w-full" />
            <Skeleton className="h-16 sm:h-24 w-full col-span-2 lg:col-span-1" />
          </div>
          <div className="grid gap-4 sm:gap-6 lg:grid-cols-12">
            <Skeleton className="h-56 sm:h-64 w-full lg:col-span-5" />
            <Skeleton className="h-56 sm:h-64 w-full lg:col-span-7" />
          </div>
        </div>
      ) : (
        <div className="space-y-4 sm:space-y-6">
          <section
            aria-label="Inventory and order summary"
            className="grid gap-2.5 sm:gap-4 grid-cols-2 lg:grid-cols-3"
          >
            <SummaryMetricCard
              label="Completed sales"
              value={formatMoney(summary.total_sales_amount)}
              tone="forest"
              className="col-span-2 lg:col-span-1"
            />
            <SummaryMetricCard
              label="Active products"
              value={summary.active_products_count}
              tone="warm"
            />
            <SummaryMetricCard
              label="Units in stock"
              value={summary.total_stock_units}
              tone="warm"
            />
            <SummaryMetricCard
              label="Pending orders"
              value={summary.pending_orders_count}
              tone="amber"
            />
            <SummaryMetricCard
              label="Completed orders"
              value={summary.completed_orders_count}
              tone="sage"
            />
            <SummaryMetricCard
              label="Low stock alerts"
              value={summary.low_stock_count}
              tone={summary.low_stock_count > 0 ? "alert" : "warm"}
              className="col-span-2 lg:col-span-1"
            />
          </section>

          <div className="grid gap-4 sm:gap-6 lg:grid-cols-12 lg:items-start">
            <Card className="lg:col-span-5">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1 sm:pb-2">
                <CardTitle className="text-sm sm:text-base font-semibold">
                  Low stock products
                </CardTitle>
                <Button asChild variant="ghost" size="sm" className="h-7 px-2 text-xs sm:h-8 sm:px-3 sm:text-sm">
                  <Link href="/products">View all</Link>
                </Button>
              </CardHeader>
              <CardContent>
                {summary.low_stock_products.length === 0 ? (
                  <p className="rounded-lg border border-dashed py-6 px-3 text-center text-xs sm:text-sm text-muted-foreground">
                    All active products are above their low stock thresholds.
                  </p>
                ) : (
                  <>
                    <div className="space-y-2 md:hidden">
                      {summary.low_stock_products.map((item) => (
                        <Link
                          key={item.id}
                          href={`/products/${item.id}/edit`}
                          className="flex items-center justify-between gap-2.5 rounded-lg border p-2.5 transition-colors duration-150 hover:bg-table-row-hover"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-xs sm:text-sm text-foreground truncate">
                              {item.name}
                            </p>
                            <p className="text-[11px] text-muted-foreground truncate">
                              <span className="font-mono">{item.sku}</span> ({item.category_name})
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                            <Badge
                              variant="outline"
                              className="border-transparent bg-low-stock-bg text-low-stock-fg text-[11px]"
                            >
                              {item.quantity_on_hand} / {item.low_stock_threshold}
                            </Badge>
                          </div>
                        </Link>
                      ))}
                    </div>

                    <div className="hidden md:block rounded-lg border overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Product</TableHead>
                            <TableHead className="text-right">Stock</TableHead>
                            <TableHead className="text-right">Min</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {summary.low_stock_products.map((item) => (
                            <TableRow key={item.id}>
                              <TableCell>
                                <Link
                                  href={`/products/${item.id}/edit`}
                                  className="font-medium hover:underline text-foreground"
                                >
                                  {item.name}
                                </Link>
                                <div className="text-xs text-muted-foreground">
                                  <span className="font-mono">{item.sku}</span>{" "}
                                  <span>({item.category_name})</span>
                                </div>
                              </TableCell>
                              <TableCell className="text-right tabular-nums">
                                <Badge
                                  variant="outline"
                                  className="border-transparent bg-low-stock-bg text-low-stock-fg"
                                >
                                  {item.quantity_on_hand}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-right tabular-nums text-muted-foreground">
                                {item.low_stock_threshold}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-7">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1 sm:pb-2">
                <CardTitle className="text-sm sm:text-base font-semibold">
                  Recent orders
                </CardTitle>
                <Button asChild variant="ghost" size="sm" className="h-7 px-2 text-xs sm:h-8 sm:px-3 sm:text-sm">
                  <Link href="/orders">View all</Link>
                </Button>
              </CardHeader>
              <CardContent>
                {summary.recent_orders.length === 0 ? (
                  <div className="rounded-lg border border-dashed py-6 px-3 text-center space-y-2.5">
                    <p className="text-xs sm:text-sm text-muted-foreground">
                      No orders placed yet.
                    </p>
                    <Button asChild variant="outline" size="sm" className="h-8 text-xs">
                      <Link href="/orders/new">Create first order</Link>
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="space-y-2 md:hidden">
                      {summary.recent_orders.map((order) => (
                        <Link
                          key={order.id}
                          href={`/orders/${order.id}`}
                          className="block rounded-lg border p-2.5 space-y-1 transition-colors duration-150 hover:bg-table-row-hover"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-medium text-primary">
                              {order.order_number}
                            </span>
                            <OrderStatusBadge status={order.status} />
                          </div>
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-medium text-xs sm:text-sm text-foreground truncate">
                              {order.customer_name}
                            </span>
                            <span className="font-semibold text-xs sm:text-sm tabular-nums text-foreground shrink-0">
                              {formatMoney(order.total_amount)}
                            </span>
                          </div>
                          <p className="text-[11px] text-muted-foreground">
                            {formatDateTime(order.created_at)}
                          </p>
                        </Link>
                      ))}
                    </div>

                    <div className="hidden md:block rounded-lg border overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Order</TableHead>
                            <TableHead>Customer</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead className="text-right">Total</TableHead>
                            <TableHead className="text-right">Created</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {summary.recent_orders.map((order) => (
                            <TableRow key={order.id}>
                              <TableCell className="font-mono text-xs font-medium">
                                <Link
                                  href={`/orders/${order.id}`}
                                  className="hover:underline text-primary"
                                >
                                  {order.order_number}
                                </Link>
                              </TableCell>
                              <TableCell className="font-medium">
                                {order.customer_name}
                              </TableCell>
                              <TableCell>
                                <OrderStatusBadge status={order.status} />
                              </TableCell>
                              <TableCell className="text-right tabular-nums font-medium">
                                {formatMoney(order.total_amount)}
                              </TableCell>
                              <TableCell className="text-right text-xs text-muted-foreground whitespace-nowrap">
                                {formatDateTime(order.created_at)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </AppShell>
  );
}

export default function HomePage() {
  return <AuthGuard>{(user) => <DashboardContent user={user} />}</AuthGuard>;
}
