"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Plus, Search } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { AuthGuard } from "@/components/auth-guard";
import { StockAdjustmentDialog } from "@/components/stock-adjustment-dialog";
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
import { Badge } from "@/components/ui/badge";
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
import { formatMoney } from "@/lib/format";
import type { Category, Product, ProductListResponse, User } from "@/lib/types";

function ProductsContent({ user }: { user: User }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryId, setCategoryId] = useState<string>("all");
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [includeInactive, setIncludeInactive] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [adjustTarget, setAdjustTarget] = useState<Product | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<Product | null>(null);
  const [deactivating, setDeactivating] = useState(false);

  const reloadProducts = useCallback(() => {
    setLoading(true);
    setRefreshTick((tick) => tick + 1);
  }, []);

  useEffect(() => {
    let active = true;
    apiRequest<Category[]>("/api/categories")
      .then((data) => {
        if (active) setCategories(data);
      })
      .catch(() => {
        // Categories filter stays usable with "All categories".
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    params.set("page", String(page));
    if (searchQuery) params.set("search", searchQuery);
    if (categoryId !== "all") params.set("category_id", categoryId);
    if (lowStockOnly) params.set("low_stock_only", "true");
    if (includeInactive) params.set("include_inactive", "true");

    apiRequest<ProductListResponse>(`/api/products?${params.toString()}`)
      .then((data) => {
        if (!active) return;
        setProducts(data.items);
        setTotal(data.total);
        setPageSize(data.page_size);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError ? err.message : "Failed to load products."
        );
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [page, searchQuery, categoryId, lowStockOnly, includeInactive, refreshTick]);

  function handleSearchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setPage(1);
    setSearchQuery(searchInput.trim());
  }

  async function handleConfirmDeactivate() {
    if (!deactivateTarget) return;
    setDeactivating(true);
    setActionError(null);
    try {
      await apiRequest<Product>(`/api/products/${deactivateTarget.id}`, {
        method: "DELETE",
      });
      setDeactivateTarget(null);
      reloadProducts();
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : "Could not deactivate product."
      );
      setDeactivateTarget(null);
    } finally {
      setDeactivating(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const startItem = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endItem = Math.min(total, page * pageSize);

  return (
    <AppShell
      user={user}
      title="Products"
      actions={
        <Button asChild>
          <Link href="/products/new">
            <Plus className="size-4" />
            <span>Add product</span>
          </Link>
        </Button>
      }
    >
      <Card>
        <CardContent className="pt-6 space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <form
              onSubmit={handleSearchSubmit}
              className="flex flex-1 gap-2 max-w-md"
            >
              <div className="relative flex-1">
                <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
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
                  placeholder="Search by SKU or product name"
                  className="pl-9"
                />
              </div>
              <Button type="submit" variant="outline">
                Search
              </Button>
            </form>

            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={categoryId}
                onValueChange={(value) => {
                  setLoading(true);
                  setPage(1);
                  setCategoryId(value);
                }}
              >
                <SelectTrigger className="w-48">
                  <SelectValue placeholder="All categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All categories</SelectItem>
                  {categories.map((cat) => (
                    <SelectItem key={cat.id} value={String(cat.id)}>
                      {cat.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Button
                type="button"
                variant={lowStockOnly ? "default" : "outline"}
                size="sm"
                onClick={() => {
                  setLoading(true);
                  setPage(1);
                  setLowStockOnly((prev) => !prev);
                }}
              >
                Low stock only
              </Button>

              <Button
                type="button"
                variant={includeInactive ? "default" : "outline"}
                size="sm"
                onClick={() => {
                  setLoading(true);
                  setPage(1);
                  setIncludeInactive((prev) => !prev);
                }}
              >
                Show inactive
              </Button>
            </div>
          </div>

          {actionError ? (
            <Alert variant="destructive">
              <AlertCircle className="size-4" />
              <AlertDescription>{actionError}</AlertDescription>
            </Alert>
          ) : null}

          {error ? (
            <Alert variant="destructive">
              <AlertCircle className="size-4" />
              <AlertDescription className="flex items-center justify-between gap-4 w-full">
                <span>{error}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={reloadProducts}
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
          ) : products.length === 0 ? (
            <div className="rounded-md border border-dashed py-12 px-4 text-center space-y-3">
              <p className="text-sm text-muted-foreground">
                {searchQuery || categoryId !== "all" || lowStockOnly
                  ? "No products match the current filters."
                  : "No products yet. Add your first product to begin tracking stock."}
              </p>
              <Button asChild size="sm" variant="outline">
                <Link href="/products/new">Add product</Link>
              </Button>
            </div>
          ) : (
            <>
              <div className="rounded-md border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>SKU</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead className="text-right">Price</TableHead>
                      <TableHead className="text-right">Stock</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {products.map((product) => (
                      <TableRow key={product.id}>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {product.sku}
                        </TableCell>
                        <TableCell className="font-medium">
                          {product.name}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {product.category_name}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatMoney(product.price)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          <div className="inline-flex items-center justify-end gap-2">
                            <span>{product.quantity_on_hand}</span>
                            {product.is_active && product.is_low_stock ? (
                              <Badge
                                variant="outline"
                                className="border-transparent bg-low-stock-bg text-low-stock-fg"
                              >
                                Low stock
                              </Badge>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell>
                          {product.is_active ? (
                            <Badge variant="secondary">Active</Badge>
                          ) : (
                            <Badge variant="outline">Inactive</Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setAdjustTarget(product)}
                            >
                              Adjust stock
                            </Button>
                            <Button asChild type="button" variant="outline" size="sm">
                              <Link href={`/products/${product.id}/edit`}>
                                Edit
                              </Link>
                            </Button>
                            {product.is_active ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="text-destructive hover:text-destructive"
                                onClick={() => setDeactivateTarget(product)}
                              >
                                Deactivate
                              </Button>
                            ) : null}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="flex items-center justify-between text-sm text-muted-foreground">
                <span className="tabular-nums">
                  Showing {startItem} to {endItem} of {total} products
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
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

      <StockAdjustmentDialog
        product={adjustTarget}
        open={adjustTarget !== null}
        onOpenChange={(open) => {
          if (!open) setAdjustTarget(null);
        }}
        onAdjusted={reloadProducts}
      />

      <AlertDialog
        open={deactivateTarget !== null}
        onOpenChange={(open) => {
          if (!open && !deactivating) setDeactivateTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Deactivate product</AlertDialogTitle>
            <AlertDialogDescription>
              {deactivateTarget
                ? `Deactivating "${deactivateTarget.name}" hides it from normal lists and prevents adding it to new orders. Existing orders and stock records are preserved.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deactivating}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deactivating}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmDeactivate();
              }}
            >
              {deactivating ? "Deactivating..." : "Deactivate"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}

export default function ProductsPage() {
  return <AuthGuard>{(user) => <ProductsContent user={user} />}</AuthGuard>;
}
