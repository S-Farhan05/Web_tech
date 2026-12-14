"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Plus, Search } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { AuthGuard } from "@/components/auth-guard";
import { OrderStatusBadge } from "@/components/order-status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import type { OrderListResponse, OrderSummary, User } from "@/lib/types";

function OrdersContent({ user }: { user: User }) {
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const reloadOrders = useCallback(() => {
    setLoading(true);
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    params.set("page", String(page));
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (searchQuery) params.set("search", searchQuery);

    apiRequest<OrderListResponse>(`/api/orders?${params.toString()}`)
      .then((data) => {
        if (!active) return;
        setOrders(data.items);
        setTotal(data.total);
        setPageSize(data.page_size);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError ? err.message : "Failed to load orders."
        );
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [page, statusFilter, searchQuery, refreshTick]);

  function handleSearchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setPage(1);
    setSearchQuery(searchInput.trim());
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const startItem = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endItem = Math.min(total, page * pageSize);

  return (
    <AppShell
      user={user}
      title="Orders"
      actions={
        <Button asChild size="sm" className="w-full sm:w-auto h-8 px-3 text-xs sm:h-9 sm:text-sm">
          <Link href="/orders/new">
            <Plus className="size-3.5 sm:size-4" />
            <span>New order</span>
          </Link>
        </Button>
      }
    >
      <Card>
        <CardContent className="space-y-3 sm:space-y-4">
          <div className="flex flex-col gap-2 sm:gap-3 sm:flex-row sm:items-center sm:justify-between">
            <form
              onSubmit={handleSearchSubmit}
              className="flex w-full gap-1.5 sm:gap-2 sm:max-w-md"
            >
              <div className="relative flex-1 min-w-0">
                <Search className="size-4 text-muted-foreground absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={searchInput}
                  onChange={(e) => {
                    const next = e.target.value;
                    setSearchInput(next);
                    if (next === "" && searchQuery !== "") {
                      setLoading(true);
                      setPage(1);
                      setSearchQuery("");
                    }
                  }}
                  placeholder="Search by order number or customer"
                  className="pl-8 sm:pl-9 h-8 sm:h-9 text-sm"
                />
              </div>
              <Button type="submit" variant="outline" size="sm" className="shrink-0 h-8 px-2.5 text-xs sm:h-9 sm:px-3 sm:text-sm">
                Search
              </Button>
            </form>

            <Select
              value={statusFilter}
              onValueChange={(value) => {
                setLoading(true);
                setPage(1);
                setStatusFilter(value);
              }}
            >
              <SelectTrigger className="w-full sm:w-44 h-8 sm:h-9 text-xs sm:text-sm">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="cancelled">Cancelled</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {error ? (
            <Alert variant="destructive">
              <AlertCircle className="size-4" />
              <AlertDescription className="flex items-center justify-between gap-4 w-full">
                <span>{error}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={reloadOrders}
                >
                  Retry
                </Button>
              </AlertDescription>
            </Alert>
          ) : loading ? (
            <div className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : orders.length === 0 ? (
            <div className="rounded-md border border-dashed py-12 px-4 text-center space-y-3">
              <p className="text-sm text-muted-foreground">
                {searchQuery || statusFilter !== "all"
                  ? "No orders match the current filters."
                  : "No orders yet. Create an order to reserve stock."}
              </p>
              <Button asChild size="sm" variant="outline">
                <Link href="/orders/new">New order</Link>
              </Button>
            </div>
          ) : (
            <>
              <div className="space-y-2 md:hidden">
                {orders.map((order) => (
                  <div
                    key={order.id}
                    className="rounded-lg border p-3 space-y-1.5 bg-card"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        href={`/orders/${order.id}`}
                        className="font-mono text-xs font-medium text-primary hover:underline"
                      >
                        {order.order_number}
                      </Link>
                      <OrderStatusBadge status={order.status} />
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-sm text-foreground truncate">
                          {order.customer_name}
                        </p>
                        {order.customer_contact ? (
                          <p className="text-[11px] text-muted-foreground truncate">
                            {order.customer_contact}
                          </p>
                        ) : null}
                      </div>
                      <span className="font-semibold text-sm tabular-nums text-foreground shrink-0">
                        {formatMoney(order.total_amount)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-muted-foreground">
                      <span>
                        {order.item_count} {order.item_count === 1 ? "item" : "items"},{" "}
                        {formatDateTime(order.created_at)}
                      </span>
                      <Button asChild variant="outline" size="sm" className="h-7 px-2.5 text-xs">
                        <Link href={`/orders/${order.id}`}>View</Link>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block rounded-lg border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Order</TableHead>
                      <TableHead>Customer</TableHead>
                      <TableHead className="text-right">Items</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {orders.map((order) => (
                      <TableRow key={order.id}>
                        <TableCell className="font-mono text-xs font-medium">
                          <Link
                            href={`/orders/${order.id}`}
                            className="hover:underline text-primary"
                          >
                            {order.order_number}
                          </Link>
                        </TableCell>
                        <TableCell>
                          <div className="font-medium">{order.customer_name}</div>
                          {order.customer_contact ? (
                            <div className="text-xs text-muted-foreground">
                              {order.customer_contact}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">
                          {order.item_count}
                        </TableCell>
                        <TableCell>
                          <OrderStatusBadge status={order.status} />
                        </TableCell>
                        <TableCell className="text-right tabular-nums font-medium">
                          {formatMoney(order.total_amount)}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                          {formatDateTime(order.created_at)}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button asChild variant="outline" size="sm">
                            <Link href={`/orders/${order.id}`}>View</Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs sm:text-sm text-muted-foreground">
                <span className="tabular-nums">
                  Showing {startItem} to {endItem} of {total} orders
                </span>
                <div className="flex items-center justify-between sm:justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 px-2.5 text-xs sm:text-sm"
                    disabled={page <= 1}
                    onClick={() => {
                      setLoading(true);
                      setPage((p) => Math.max(1, p - 1));
                    }}
                  >
                    Previous
                  </Button>
                  <span className="tabular-nums">
                    Page {page} of {totalPages}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 px-2.5 text-xs sm:text-sm"
                    disabled={page >= totalPages}
                    onClick={() => {
                      setLoading(true);
                      setPage((p) => Math.min(totalPages, p + 1));
                    }}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </AppShell>
  );
}

export default function OrdersPage() {
  return <AuthGuard>{(user) => <OrdersContent user={user} />}</AuthGuard>;
}
