"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertCircle } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { AuthGuard } from "@/components/auth-guard";
import { OrderStatusBadge } from "@/components/order-status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ApiError, apiRequest } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { Order, User } from "@/lib/types";

function OrderDetailContent({ user }: { user: User }) {
  const params = useParams<{ id: string }>();
  const orderId = params?.id;

  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [confirmAction, setConfirmAction] = useState<"complete" | "cancel" | null>(
    null
  );
  const [submittingAction, setSubmittingAction] = useState(false);

  useEffect(() => {
    if (!orderId) return;
    let active = true;
    apiRequest<Order>(`/api/orders/${orderId}`)
      .then((data) => {
        if (!active) return;
        setOrder(data);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError ? err.message : "Could not load order."
        );
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [orderId]);

  async function handleConfirmTransition() {
    if (!order || !confirmAction) return;
    setSubmittingAction(true);
    setActionError(null);
    try {
      const updated = await apiRequest<Order>(
        `/api/orders/${order.id}/${confirmAction}`,
        { method: "POST" }
      );
      setOrder(updated);
      setConfirmAction(null);
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : `Could not ${confirmAction} order.`
      );
      setConfirmAction(null);
    } finally {
      setSubmittingAction(false);
    }
  }

  return (
    <AppShell
      user={user}
      title={order ? `Order ${order.order_number}` : "Order detail"}
      actions={
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
          {order?.status === "pending" ? (
            <>
              <Button
                type="button"
                size="sm"
                className="h-8 px-2.5 text-xs flex-1 sm:flex-initial sm:h-9 sm:px-3 sm:text-sm"
                disabled={submittingAction}
                onClick={() => {
                  setActionError(null);
                  setConfirmAction("complete");
                }}
              >
                Complete order
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 px-2.5 text-xs flex-1 sm:flex-initial sm:h-9 sm:px-3 sm:text-sm text-destructive hover:text-destructive"
                disabled={submittingAction}
                onClick={() => {
                  setActionError(null);
                  setConfirmAction("cancel");
                }}
              >
                Cancel order
              </Button>
            </>
          ) : null}
          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-8 px-2.5 text-xs sm:h-9 sm:px-3 sm:text-sm"
          >
            <Link href="/orders">Back to orders</Link>
          </Button>
        </div>
      }
    >
      {actionError ? (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      ) : null}

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : error || !order ? (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertDescription>{error || "Order not found."}</AlertDescription>
        </Alert>
      ) : (
        <div className="space-y-4 sm:space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm sm:text-base font-semibold">
                Order summary
              </CardTitle>
              <OrderStatusBadge status={order.status} />
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 text-xs sm:text-sm">
                <div className="min-w-0">
                  <dt className="text-muted-foreground">Customer</dt>
                  <dd className="mt-1 font-medium break-words">{order.customer_name}</dd>
                  {order.customer_contact ? (
                    <dd className="text-xs text-muted-foreground break-words">
                      {order.customer_contact}
                    </dd>
                  ) : null}
                </div>
                <div>
                  <dt className="text-muted-foreground">Total amount</dt>
                  <dd className="mt-1 font-semibold tabular-nums">
                    {formatMoney(order.total_amount)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Created at</dt>
                  <dd className="mt-1">{formatDateTime(order.created_at)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">
                    {order.status === "completed"
                      ? "Completed at"
                      : order.status === "cancelled"
                        ? "Cancelled at"
                        : "Last updated"}
                  </dt>
                  <dd className="mt-1">
                    {order.status === "completed"
                      ? formatDateTime(order.completed_at)
                      : order.status === "cancelled"
                        ? formatDateTime(order.cancelled_at)
                        : formatDateTime(order.updated_at)}
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm sm:text-base font-semibold">
                Line items
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2.5 md:hidden">
                {order.items.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-lg border p-3 space-y-1.5 bg-card"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-sm text-foreground truncate">
                          {item.product_name}
                        </p>
                        <p className="font-mono text-xs text-muted-foreground">
                          {item.product_sku}
                        </p>
                      </div>
                      <span className="font-semibold text-sm tabular-nums shrink-0">
                        {formatMoney(item.line_total)}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {item.quantity} × {formatMoney(item.unit_price)}
                    </p>
                  </div>
                ))}
                <div className="flex items-center justify-between rounded-lg border bg-muted px-3 py-2.5 text-sm font-semibold tabular-nums">
                  <span>Order total</span>
                  <span>{formatMoney(order.total_amount)}</span>
                </div>
              </div>

              <div className="hidden md:block rounded-lg border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>SKU</TableHead>
                      <TableHead>Product</TableHead>
                      <TableHead className="text-right">Quantity</TableHead>
                      <TableHead className="text-right">Unit price</TableHead>
                      <TableHead className="text-right">Line total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {order.items.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {item.product_sku}
                        </TableCell>
                        <TableCell className="font-medium">
                          {item.product_name}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {item.quantity}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatMoney(item.unit_price)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums font-medium">
                          {formatMoney(item.line_total)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell colSpan={4} className="text-right font-semibold">
                        Order total
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {formatMoney(order.total_amount)}
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <AlertDialog
        open={confirmAction !== null}
        onOpenChange={(open) => {
          if (!open && !submittingAction) setConfirmAction(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmAction === "complete"
                ? "Complete order"
                : "Cancel order"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmAction === "complete"
                ? `Mark ${order?.order_number ?? "this order"} as completed? Stock was deducted when the order was placed.`
                : `Cancel ${order?.order_number ?? "this order"}? This marks the order cancelled and restores all reserved item quantities to inventory in one transaction.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={submittingAction}>
              Keep pending
            </AlertDialogCancel>
            <AlertDialogAction
              variant={confirmAction === "cancel" ? "destructive" : "default"}
              disabled={submittingAction}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmTransition();
              }}
            >
              {submittingAction
                ? "Processing..."
                : confirmAction === "complete"
                  ? "Confirm completion"
                  : "Confirm cancellation"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}

export default function OrderDetailPage() {
  return <AuthGuard>{(user) => <OrderDetailContent user={user} />}</AuthGuard>;
}
