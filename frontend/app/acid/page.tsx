"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Play, RefreshCw } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { AuthGuard } from "@/components/auth-guard";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { formatMoney } from "@/lib/format";
import type { Order, Product, ProductListResponse, User } from "@/lib/types";

interface RaceOutcome {
  label: string;
  ok: boolean;
  status: number;
  summary: string;
}

const PILLAR_CARD_STYLES: Record<
  string,
  { card: string; title: string; box: string; boxTitle: string }
> = {
  Atomicity: {
    card: "bg-card border-card-sage-border",
    title: "text-card-sage-fg",
    box: "rounded-lg border border-card-sage-border bg-card-sage-bg p-3",
    boxTitle: "font-medium text-card-sage-fg",
  },
  Consistency: {
    card: "bg-card border-card-amber-border",
    title: "text-card-amber-fg",
    box: "rounded-lg border border-card-amber-border bg-card-amber-bg p-3",
    boxTitle: "font-medium text-card-amber-fg",
  },
  Isolation: {
    card: "bg-card border-card-alert-border",
    title: "text-card-alert-fg",
    box: "rounded-lg border border-card-alert-border bg-card-alert-bg p-3",
    boxTitle: "font-medium text-card-alert-fg",
  },
  Durability: {
    card: "bg-card border-card-warm-border",
    title: "text-foreground",
    box: "rounded-lg border border-card-warm-border bg-muted p-3",
    boxTitle: "font-medium text-foreground",
  },
};

const ACID_PILLARS = [
  {
    name: "Atomicity",
    summary:
      "Every stock adjustment, product creation, order placement, completion, and cancellation runs in a single database transaction.",
    enforcement:
      "Service layer transaction boundaries wrap all writes in one commit or full rollback on any error or constraint failure.",
    verifySteps: [
      "Open New order and add two items: 1 unit of an in stock item and 99 units of a low stock item.",
      "Submit the order. The server returns 409 insufficient stock.",
      "Check Orders and Products: no order row is created and the first item's stock is untouched.",
    ],
  },
  {
    name: "Consistency",
    summary:
      "PostgreSQL refuses invalid quantities, mismatched line totals, unknown statuses, and broken foreign keys on its own.",
    enforcement:
      "Check constraints on inventory and order items, RESTRICT foreign keys, unique SKU and order numbers, and server price snapshots.",
    verifySteps: [
      "Place an order for any product, then edit that product's unit price on Products.",
      "Reopen the earlier order detail page: its unit price snapshot and total remain frozen.",
      "In PostgreSQL directly, running UPDATE inventory SET quantity_on_hand = -1 fails on ck_inventory_quantity_non_negative.",
    ],
  },
  {
    name: "Isolation",
    summary:
      "Concurrent orders cannot oversell the last unit, and opposite item orderings cannot deadlock.",
    enforcement:
      "PostgreSQL Read Committed isolation paired with SELECT ... FOR UPDATE locks: order row first, then inventory rows sorted by ascending product ID.",
    verifySteps: [
      "Use the live concurrency check below on SAMPLE_003 (1 unit in stock) or open two browser tabs on New order.",
      "Fire two simultaneous requests for the remaining unit.",
      "Exactly one request succeeds with 201 Created and the other is rejected with 409 insufficient stock, leaving 0 units.",
    ],
  },
  {
    name: "Durability",
    summary:
      "Once the API reports success, the order and reduced stock survive backend and database restarts.",
    enforcement:
      "Responses return only after PostgreSQL commit completes with fsync and synchronous_commit enabled on a persistent Docker volume.",
    verifySteps: [
      "Place an order and note its ORD number and updated product stock.",
      "Restart the database container (docker compose restart db) and reload the app.",
      "Refresh Orders and Products: the committed order and deducted stock remain intact.",
    ],
  },
];

const DB_CONSTRAINTS = [
  {
    table: "inventory",
    rule: "ck_inventory_quantity_non_negative",
    effect: "Rejects any stock write below zero at the database layer.",
  },
  {
    table: "order_items",
    rule: "ck_order_items_quantity_positive",
    effect: "Requires order item quantities to be greater than zero.",
  },
  {
    table: "order_items",
    rule: "ck_order_items_line_total_exact",
    effect: "Enforces line_total = quantity * unit_price in PostgreSQL.",
  },
  {
    table: "order_items",
    rule: "uq_order_items_order_product",
    effect: "Prevents duplicate product rows within the same order.",
  },
  {
    table: "orders",
    rule: "ck_orders_status",
    effect: "Restricts order status to pending, completed, or cancelled.",
  },
  {
    table: "all foreign keys",
    rule: "ON DELETE RESTRICT",
    effect: "Blocks hard deletion of referenced categories, products, orders, and users.",
  },
];

function AcidContent({ user }: { user: User }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedProductId, setSelectedProductId] = useState("");
  const [raceQty, setRaceQty] = useState("1");
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [runningRace, setRunningRace] = useState(false);
  const [raceResults, setRaceResults] = useState<RaceOutcome[]>([]);

  const fetchProducts = useCallback(async () => {
    const res = await apiRequest<ProductListResponse>(
      "/api/products?page=1&page_size=100"
    );
    return res.items;
  }, []);

  useEffect(() => {
    let active = true;
    fetchProducts()
      .then((items) => {
        if (!active) return;
        setProducts(items);
        const demoUnit =
          items.find((p) => p.sku === "SAMPLE_003" && p.quantity_on_hand >= 1) ??
          items.find((p) => p.quantity_on_hand >= 1) ??
          items[0];
        if (demoUnit) {
          setSelectedProductId(String(demoUnit.id));
          setRaceQty(String(Math.max(1, demoUnit.quantity_on_hand)));
        }
        setLoadError(null);
        setLoadingProducts(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof ApiError ? err.message : "Could not load products."
        );
        setLoadingProducts(false);
      });
    return () => {
      active = false;
    };
  }, [fetchProducts]);

  const selectedProduct = products.find(
    (p) => String(p.id) === selectedProductId
  );

  async function handleRunSimultaneousOrders() {
    if (!selectedProduct) return;
    const qty = /^\d+$/.test(raceQty.trim())
      ? Number.parseInt(raceQty.trim(), 10)
      : 0;
    if (qty <= 0) return;

    setRunningRace(true);
    setRaceResults([]);

    const sendOrder = async (label: string): Promise<RaceOutcome> => {
      try {
        const order = await apiRequest<Order>("/api/orders", {
          method: "POST",
          body: JSON.stringify({
            customer_name: `[Sample] ${label}`,
            items: [{ product_id: selectedProduct.id, quantity: qty }],
          }),
        });
        return {
          label,
          ok: true,
          status: 201,
          summary: `Created ${order.order_number} (${formatMoney(order.total_amount)})`,
        };
      } catch (err) {
        if (err instanceof ApiError) {
          const short = err.getInsufficientStockItems()[0];
          const detail = short
            ? `requested ${short.requested}, available ${short.available}`
            : err.message;
          return {
            label,
            ok: false,
            status: err.status,
            summary: `${err.code}: ${detail}`,
          };
        }
        return {
          label,
          ok: false,
          status: 500,
          summary: "Unexpected request error.",
        };
      }
    };

    const outcomes = await Promise.all([
      sendOrder("Concurrent Request A"),
      sendOrder("Concurrent Request B"),
    ]);
    setRaceResults(outcomes);

    try {
      const updated = await fetchProducts();
      setProducts(updated);
    } catch {
      // Keep race results visible even if refresh fails.
    } finally {
      setRunningRace(false);
    }
  }

  return (
    <AppShell
      user={user}
      title="ACID Verification"
      actions={
        <div className="grid grid-cols-2 gap-1.5 sm:gap-2 w-full sm:flex sm:w-auto sm:flex-wrap sm:items-center">
          <Button asChild variant="outline" size="sm" className="h-8 px-2.5 text-xs sm:h-9 sm:px-3 sm:text-sm">
            <Link href="/orders/new">Open new order</Link>
          </Button>
          <Button asChild variant="outline" size="sm" className="h-8 px-2.5 text-xs sm:h-9 sm:px-3 sm:text-sm">
            <Link href="/products">Open products</Link>
          </Button>
        </div>
      }
    >
      <Card className="bg-card-sage-bg border-card-sage-border">
        <CardHeader className="pb-1 sm:pb-2">
          <CardTitle className="text-sm sm:text-base font-semibold text-card-sage-fg">
            How StockFlow enforces ACID
          </CardTitle>
          <CardDescription className="text-xs sm:text-sm text-card-sage-fg">
            Every stock and order mutation executes inside one PostgreSQL Read Committed transaction with explicit row level locks (`SELECT ... FOR UPDATE`), database constraints, and WAL durability.
          </CardDescription>
        </CardHeader>
      </Card>

      <section
        aria-label="ACID properties and verification steps"
        className="grid gap-3 sm:gap-4 md:grid-cols-2"
      >
        {ACID_PILLARS.map((pillar) => {
          const style = PILLAR_CARD_STYLES[pillar.name] ?? PILLAR_CARD_STYLES.Durability;
          return (
            <Card key={pillar.name} className={style.card}>
              <CardHeader className="pb-1">
                <CardTitle className={`text-sm sm:text-base font-semibold ${style.title}`}>
                  {pillar.name}
                </CardTitle>
                <CardDescription className="text-xs sm:text-sm">{pillar.summary}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs sm:text-sm">
                <div className={style.box}>
                  <p className={style.boxTitle}>Where enforced</p>
                  <p className="mt-1 text-foreground">{pillar.enforcement}</p>
                </div>
                <div>
                  <p className="font-medium text-foreground">How to verify</p>
                  <ol className="mt-1.5 list-decimal pl-5 space-y-1 text-muted-foreground">
                    {pillar.verifySteps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </section>

      <Card className="bg-card-warm-bg border-card-warm-border">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">
            Live Isolation Demonstration (Simultaneous Last Unit Check)
          </CardTitle>
          <CardDescription>
            Send two concurrent `POST /api/orders` requests from the browser at the exact same moment for a product&apos;s remaining stock. PostgreSQL row locking guarantees only one order succeeds.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {loadingProducts ? (
            <Skeleton className="h-24 w-full" />
          ) : loadError ? (
            <Alert variant="destructive">
              <AlertCircle className="size-4" />
              <AlertDescription>{loadError}</AlertDescription>
            </Alert>
          ) : products.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Add a product first to run the live concurrency check.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
                <div className="min-w-0 sm:col-span-6 space-y-1.5">
                  <Label htmlFor="race-product">Target product</Label>
                  <Select
                    value={selectedProductId}
                    onValueChange={(val) => {
                      setSelectedProductId(val);
                      const chosen = products.find((p) => String(p.id) === val);
                      if (chosen) {
                        setRaceQty(String(Math.max(1, chosen.quantity_on_hand)));
                      }
                      setRaceResults([]);
                    }}
                    disabled={runningRace}
                  >
                    <SelectTrigger id="race-product" className="w-full min-w-0">
                      <SelectValue placeholder="Choose a product" />
                    </SelectTrigger>
                    <SelectContent position="popper" className="max-w-[calc(100vw-2rem)]">
                      {products.map((p) => (
                        <SelectItem key={p.id} value={String(p.id)}>
                          {p.name} ({p.sku}) | {p.quantity_on_hand} in stock
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="min-w-0 sm:col-span-2 space-y-1.5">
                  <Label htmlFor="race-qty">Order qty each</Label>
                  <Input
                    id="race-qty"
                    type="number"
                    min={1}
                    step={1}
                    value={raceQty}
                    onChange={(e) => setRaceQty(e.target.value)}
                    className="tabular-nums"
                    disabled={runningRace}
                  />
                </div>

                <div className="sm:col-span-4 flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={
                      runningRace ||
                      !selectedProduct ||
                      !/^\d+$/.test(raceQty.trim()) ||
                      Number.parseInt(raceQty.trim(), 10) <= 0
                    }
                    onClick={() => void handleRunSimultaneousOrders()}
                    className="flex-1 h-9 text-xs sm:text-sm"
                  >
                    <Play className="size-3.5 sm:size-4" />
                    <span>
                      {runningRace
                        ? "Sending requests..."
                        : "Fire 2 simultaneous orders"}
                    </span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Refresh stock"
                    className="shrink-0 h-9 w-9"
                    disabled={runningRace}
                    onClick={() => {
                      void fetchProducts().then(setProducts);
                    }}
                  >
                    <RefreshCw className="size-4" />
                  </Button>
                </div>
              </div>

              {selectedProduct ? (
                <p className="text-xs text-muted-foreground tabular-nums">
                  Current database stock for{" "}
                  <span className="font-mono text-foreground">
                    {selectedProduct.sku}
                  </span>
                  : <span className="font-semibold text-foreground">{selectedProduct.quantity_on_hand}</span> units.
                  Set order quantity equal to current stock to trigger a contention race.
                </p>
              ) : null}

              {raceResults.length > 0 ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {raceResults.map((result) => (
                    <Alert
                      key={result.label}
                      variant={result.ok ? "default" : "destructive"}
                    >
                      {result.ok ? (
                        <CheckCircle2 className="size-4 text-status-completed-fg" />
                      ) : (
                        <AlertCircle className="size-4" />
                      )}
                      <AlertTitle className="flex items-center justify-between gap-2">
                        <span>{result.label}</span>
                        <Badge variant={result.ok ? "secondary" : "destructive"}>
                          HTTP {result.status}
                        </Badge>
                      </AlertTitle>
                      <AlertDescription>{result.summary}</AlertDescription>
                    </Alert>
                  ))}
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">
            Database Constraints Enforced by PostgreSQL
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2.5 md:hidden">
            {DB_CONSTRAINTS.map((row) => (
              <div key={row.rule} className="rounded-lg border p-3 space-y-1 bg-card">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-mono text-xs text-muted-foreground">
                    {row.table}
                  </span>
                  <span className="font-mono text-xs text-primary break-all">
                    {row.rule}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">{row.effect}</p>
              </div>
            ))}
          </div>

          <div className="hidden md:block rounded-lg border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Table</TableHead>
                  <TableHead>Constraint</TableHead>
                  <TableHead>Guarantee</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {DB_CONSTRAINTS.map((row) => (
                  <TableRow key={row.rule}>
                    <TableCell className="font-mono text-xs">{row.table}</TableCell>
                    <TableCell className="font-mono text-xs text-primary">
                      {row.rule}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {row.effect}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </AppShell>
  );
}

export default function AcidPage() {
  return <AuthGuard>{(user) => <AcidContent user={user} />}</AuthGuard>;
}
