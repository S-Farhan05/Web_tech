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
        <Button asChild size="sm" className="w-full sm:w-auto h-8 px-3 text-xs sm:h-9 sm:text-sm">
          <Link href="/products/new">
            <Plus className="size-3.5 sm:size-4" />
            <span>Add product</span>
          </Link>
        </Button>
      }
    >
      <Card>
        <CardContent className="space-y-3 sm:space-y-4">
          <div className="flex flex-col gap-2 sm:gap-3 lg:flex-row lg:items-center lg:justify-between">
            <form
              onSubmit={handleSearchSubmit}
              className="flex w-full gap-1.5 sm:gap-2 lg:max-w-md"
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
                  placeholder="Search by SKU or product name"
                  className="pl-8 sm:pl-9 h-8 sm:h-9 text-sm"
                />
              </div>
              <Button type="submit" variant="outline" size="sm" className="shrink-0 h-8 px-2.5 text-xs sm:h-9 sm:px-3 sm:text-sm">
                Search
              </Button>
            </form>

            <div className="grid grid-cols-2 gap-1.5 sm:gap-2 sm:flex sm:flex-wrap sm:items-center">
              <Select
                value={categoryId}
                onValueChange={(value) => {
                  setLoading(true);
                  setPage(1);
                  setCategoryId(value);
                }}
              >
                <SelectTrigger className="col-span-2 w-full sm:w-48 h-8 sm:h-9 text-xs sm:text-sm">
                  <SelectValue placeholder="All categories" />
                </SelectTrigger>
                <SelectContent position="popper">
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
                className="h-8 px-2.5 text-xs sm:h-9 sm:text-sm"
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
                className="h-8 px-2.5 text-xs sm:h-9 sm:text-sm"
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
              <AlertDescription className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 w-full">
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
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : products.length === 0 ? (
            <div className="rounded-lg border border-dashed py-12 px-4 text-center space-y-3">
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
              <div className="space-y-2 md:hidden">
                {products.map((product) => (
                  <div
                    key={product.id}
                    className="rounded-lg border p-3 space-y-2 bg-card"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-sm text-foreground truncate">
                          {product.name}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          <span className="font-mono">{product.sku}</span> ({product.category_name})
                        </p>
                      </div>
                      <span className="font-semibold text-sm tabular-nums text-foreground shrink-0">
                        {formatMoney(product.price)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 tabular-nums">
                        <span className="text-muted-foreground">Stock:</span>
                        <span className="font-semibold">{product.quantity_on_hand}</span>
                        {product.is_active && product.is_low_stock ? (
                          <Badge
                            variant="outline"
                            className="border-transparent bg-low-stock-bg text-low-stock-fg text-[11px]"
                          >
                            Low stock
                          </Badge>
                        ) : null}
                      </div>
                      {product.is_active ? (
                        <Badge variant="secondary" className="text-[11px]">Active</Badge>
                      ) : (
                        <Badge variant="outline" className="text-[11px]">Inactive</Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="flex-1 h-8 px-2 text-xs"
                        onClick={() => setAdjustTarget(product)}
                      >
                        Adjust stock
                      </Button>
                      <Button asChild type="button" variant="outline" size="sm" className="h-8 px-3 text-xs">
                        <Link href={`/products/${product.id}/edit`}>Edit</Link>
                      </Button>
                      {product.is_active ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 px-2.5 text-xs text-destructive hover:text-destructive"
                          onClick={() => setDeactivateTarget(product)}
                        >
                          Deactivate
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block rounded-lg border overflow-x-auto">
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

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs sm:text-sm text-muted-foreground">
                <span className="tabular-nums">
                  Showing {startItem} to {endItem} of {total} products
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
