"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Plus, Trash2 } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { AuthGuard } from "@/components/auth-guard";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { ApiError, apiRequest } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type {
  InsufficientStockItem,
  Order,
  Product,
  ProductListResponse,
  User,
} from "@/lib/types";

interface OrderLineDraft {
  key: number;
  productId: string;
  quantity: string;
}

function NewOrderContent({ user }: { user: User }) {
  const router = useRouter();

  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [customerName, setCustomerName] = useState("");
  const [customerContact, setCustomerContact] = useState("");
  const [nextKey, setNextKey] = useState(2);
  const [lines, setLines] = useState<OrderLineDraft[]>([
    { key: 1, productId: "", quantity: "1" },
  ]);

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [shortItems, setShortItems] = useState<InsufficientStockItem[]>([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadAllActiveProducts() {
      const collected: Product[] = [];
      let currentPage = 1;
      let total = 0;

      do {
        const res = await apiRequest<ProductListResponse>(
          `/api/products?page=${currentPage}&page_size=100`
        );
        collected.push(...res.items);
        total = res.total;
        currentPage += 1;
      } while (collected.length < total);

      return collected;
    }

    loadAllActiveProducts()
      .then((items) => {
        if (!active) return;
        setProducts(items);
        setLoadError(null);
        setLoadingProducts(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof ApiError
            ? err.message
            : "Could not load active products."
        );
        setLoadingProducts(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) {
      map.set(String(p.id), p);
    }
    return map;
  }, [products]);

  const shortProductIds = useMemo(
    () => new Set(shortItems.map((item) => String(item.product_id))),
    [shortItems]
  );

  const estimatedTotal = useMemo(() => {
    let total = 0;
    for (const line of lines) {
      const product = productMap.get(line.productId);
      const qty = /^\d+$/.test(line.quantity.trim())
        ? Number.parseInt(line.quantity.trim(), 10)
        : 0;
      if (product && qty > 0) {
        total += Number.parseFloat(product.price) * qty;
      }
    }
    return total;
  }, [lines, productMap]);

  function addLine() {
    setLines((prev) => [
      ...prev,
      { key: nextKey, productId: "", quantity: "1" },
    ]);
    setNextKey((k) => k + 1);
  }

  function removeLine(key: number) {
    setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.key !== key) : prev));
  }

  function updateLine(key: number, patch: Partial<OrderLineDraft>) {
    setLines((prev) =>
      prev.map((line) => (line.key === key ? { ...line, ...patch } : line))
    );
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanedName = customerName.trim();
    if (!cleanedName) {
      setSubmitError("Customer name is required.");
      setShortItems([]);
      return;
    }

    const parsedItems: { product_id: number; quantity: number }[] = [];
    for (const line of lines) {
      if (!line.productId) {
        setSubmitError("Select a product for every line item.");
        setShortItems([]);
        return;
      }
      const trimmedQty = line.quantity.trim();
      if (!/^\d+$/.test(trimmedQty) || Number.parseInt(trimmedQty, 10) <= 0) {
        setSubmitError("Every quantity must be a whole number greater than zero.");
        setShortItems([]);
        return;
      }
      parsedItems.push({
        product_id: Number.parseInt(line.productId, 10),
        quantity: Number.parseInt(trimmedQty, 10),
      });
    }

    setSubmitting(true);
    setSubmitError(null);
    setShortItems([]);

    try {
      const created = await apiRequest<Order>("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          customer_name: cleanedName,
          customer_contact: customerContact.trim() || null,
          items: parsedItems,
        }),
      });
      router.push(`/orders/${created.id}`);
    } catch (err) {
      if (err instanceof ApiError) {
        setSubmitError(err.message);
        setShortItems(err.getInsufficientStockItems());
      } else {
        setSubmitError("Could not place order.");
        setShortItems([]);
      }
      setSubmitting(false);
    }
  }

  return (
    <AppShell
      user={user}
      title="New order"
      actions={
        <Button asChild variant="outline" size="sm" className="w-full sm:w-auto h-8 px-3 text-xs sm:h-9 sm:text-sm">
          <Link href="/orders">Back to orders</Link>
        </Button>
      }
    >
      {loadingProducts ? (
        <div className="max-w-3xl space-y-4">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : loadError ? (
        <Alert variant="destructive" className="max-w-3xl">
          <AlertCircle className="size-4" />
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      ) : products.length === 0 ? (
        <Card className="max-w-3xl">
          <CardContent className="py-10 text-center space-y-3">
            <p className="text-sm text-muted-foreground">
              There are no active products available to order yet.
            </p>
            <Button asChild variant="outline" size="sm">
              <Link href="/products/new">Add a product first</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <form onSubmit={handleSubmit} className="max-w-3xl space-y-4 sm:space-y-6" noValidate>
          {submitError ? (
            <Alert variant="destructive">
              <AlertCircle className="size-4" />
              <AlertTitle>{submitError}</AlertTitle>
              {shortItems.length > 0 ? (
                <AlertDescription>
                  <ul className="mt-1 list-disc pl-4 space-y-1">
                    {shortItems.map((item) => (
                      <li key={item.product_id} className="tabular-nums">
                        <span className="font-medium">{item.name}</span>{" "}
                        <span className="font-mono text-xs">({item.sku})</span>:
                        requested {item.requested}, available {item.available}
                      </li>
                    ))}
                  </ul>
                </AlertDescription>
              ) : null}
            </Alert>
          ) : null}

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm sm:text-base font-semibold">
                Customer details
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="customer-name">Customer name</Label>
                <Input
                  id="customer-name"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="e.g. Jane Doe"
                  disabled={submitting}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="customer-contact">
                  Contact (optional phone or email)
                </Label>
                <Input
                  id="customer-contact"
                  value={customerContact}
                  onChange={(e) => setCustomerContact(e.target.value)}
                  placeholder="e.g. jane@example.com"
                  disabled={submitting}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm sm:text-base font-semibold">
                Order items
              </CardTitle>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 px-2.5 text-xs sm:text-sm"
                onClick={addLine}
                disabled={submitting}
              >
                <Plus className="size-3.5 sm:size-4" />
                <span>Add item</span>
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {lines.map((line, index) => {
                const selectedProduct = productMap.get(line.productId);
                const qty = /^\d+$/.test(line.quantity.trim())
                  ? Number.parseInt(line.quantity.trim(), 10)
                  : 0;
                const lineEstimate =
                  selectedProduct && qty > 0
                    ? Number.parseFloat(selectedProduct.price) * qty
                    : 0;
                const isShort = shortProductIds.has(line.productId);

                return (
                  <div
                    key={line.key}
                    className={`grid grid-cols-2 gap-3 rounded-lg border p-3 sm:grid-cols-12 sm:items-end ${
                      isShort ? "border-destructive bg-destructive/5" : ""
                    }`}
                  >
                    <div className="col-span-2 min-w-0 sm:col-span-12 lg:col-span-6 space-y-1.5">
                      <Label htmlFor={`product-${line.key}`}>
                        Product {lines.length > 1 ? `#${index + 1}` : ""}
                      </Label>
                      <Select
                        value={line.productId}
                        onValueChange={(val) =>
                          updateLine(line.key, { productId: val })
                        }
                        disabled={submitting}
                      >
                        <SelectTrigger
                          id={`product-${line.key}`}
                          className="w-full min-w-0"
                        >
                          <SelectValue placeholder="Choose an active product" />
                        </SelectTrigger>
                        <SelectContent position="popper" className="max-w-[calc(100vw-2rem)]">
                          {products.map((p) => (
                            <SelectItem key={p.id} value={String(p.id)}>
                              {p.name} ({p.sku}) | {formatMoney(p.price)} |{" "}
                              {p.quantity_on_hand} in stock
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="min-w-0 sm:col-span-4 lg:col-span-2 space-y-1.5">
                      <Label htmlFor={`qty-${line.key}`}>Quantity</Label>
                      <Input
                        id={`qty-${line.key}`}
                        type="number"
                        min={1}
                        step={1}
                        value={line.quantity}
                        onChange={(e) =>
                          updateLine(line.key, { quantity: e.target.value })
                        }
                        className="tabular-nums"
                        disabled={submitting}
                        required
                      />
                    </div>

                    <div className="min-w-0 sm:col-span-6 lg:col-span-3 space-y-1.5">
                      <Label>Est. line total</Label>
                      <div className="flex h-9 items-center rounded-lg border bg-muted px-3 text-sm tabular-nums font-medium">
                        {formatMoney(lineEstimate)}
                      </div>
                    </div>

                    <div className="col-span-2 sm:col-span-2 lg:col-span-1 flex justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label="Remove line"
                        className="w-full sm:w-9 sm:px-0 h-8 sm:h-9 text-xs"
                        disabled={submitting || lines.length <= 1}
                        onClick={() => removeLine(line.key)}
                      >
                        <Trash2 className="size-3.5 sm:size-4 text-muted-foreground" />
                        <span className="sm:hidden">Remove item</span>
                      </Button>
                    </div>
                  </div>
                );
              })}

              <div className="flex flex-col gap-3 border-t pt-3 sm:pt-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs sm:text-sm font-medium">
                    Estimated total:{" "}
                    <span className="text-base sm:text-lg font-semibold tabular-nums">
                      {formatMoney(estimatedTotal)}
                    </span>
                  </p>
                  <p className="text-[11px] sm:text-xs text-muted-foreground">
                    Estimate only. Authoritative prices and total are calculated by the server.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 w-full sm:flex sm:w-auto sm:items-center">
                  <Button
                    asChild
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 text-xs sm:text-sm"
                    disabled={submitting}
                  >
                    <Link href="/orders">Cancel</Link>
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    className="h-9 text-xs sm:text-sm"
                    disabled={submitting}
                  >
                    {submitting ? "Placing order..." : "Place order"}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </form>
      )}
    </AppShell>
  );
}

export default function NewOrderPage() {
  return <AuthGuard>{(user) => <NewOrderContent user={user} />}</AuthGuard>;
}
