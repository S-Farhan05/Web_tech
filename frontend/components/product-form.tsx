"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Plus } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, apiRequest } from "@/lib/api";
import type { Category, Product } from "@/lib/types";

export function ProductForm({
  mode,
  initialProduct,
}: {
  mode: "create" | "edit";
  initialProduct?: Product;
}) {
  const router = useRouter();

  const [categories, setCategories] = useState<Category[]>([]);
  const [loadingCategories, setLoadingCategories] = useState(true);

  const [sku, setSku] = useState(initialProduct?.sku ?? "");
  const [name, setName] = useState(initialProduct?.name ?? "");
  const [description, setDescription] = useState(initialProduct?.description ?? "");
  const [categoryId, setCategoryId] = useState(
    initialProduct ? String(initialProduct.category_id) : ""
  );
  const [price, setPrice] = useState(initialProduct?.price ?? "");
  const [lowStockThreshold, setLowStockThreshold] = useState(
    initialProduct !== undefined ? String(initialProduct.low_stock_threshold) : "5"
  );
  const [initialQuantity, setInitialQuantity] = useState("0");
  const [isActive, setIsActive] = useState(initialProduct?.is_active ?? true);

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [catDialogOpen, setCatDialogOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [catError, setCatError] = useState<string | null>(null);
  const [creatingCategory, setCreatingCategory] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest<Category[]>("/api/categories")
      .then((data) => {
        if (!active) return;
        setCategories(data);
        setLoadingCategories(false);
      })
      .catch(() => {
        if (!active) return;
        setLoadingCategories(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleCreateCategory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = newCategoryName.trim();
    if (!cleaned) {
      setCatError("Category name cannot be empty.");
      return;
    }

    setCreatingCategory(true);
    setCatError(null);
    try {
      const created = await apiRequest<Category>("/api/categories", {
        method: "POST",
        body: JSON.stringify({ name: cleaned }),
      });
      setCategories((prev) =>
        [...prev, created].sort((a, b) =>
          a.name.toLowerCase().localeCompare(b.name.toLowerCase())
        )
      );
      setCategoryId(String(created.id));
      setNewCategoryName("");
      setCatDialogOpen(false);
    } catch (err) {
      setCatError(
        err instanceof ApiError ? err.message : "Could not create category."
      );
    } finally {
      setCreatingCategory(false);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedSku = sku.trim();
    const trimmedName = name.trim();
    const trimmedPrice = price.trim();

    if (!trimmedSku) {
      setError("SKU cannot be empty.");
      return;
    }
    if (!trimmedName) {
      setError("Product name cannot be empty.");
      return;
    }
    if (!categoryId) {
      setError("Select a category.");
      return;
    }
    if (!/^\d+(\.\d{1,2})?$/.test(trimmedPrice)) {
      setError("Price must be zero or greater with at most two decimal places.");
      return;
    }
    if (!/^\d+$/.test(lowStockThreshold.trim())) {
      setError("Low stock threshold must be a whole number of zero or greater.");
      return;
    }
    if (mode === "create" && !/^\d+$/.test(initialQuantity.trim())) {
      setError("Initial quantity must be a whole number of zero or greater.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const baseBody = {
        sku: trimmedSku,
        name: trimmedName,
        description: description.trim() || null,
        category_id: Number.parseInt(categoryId, 10),
        price: trimmedPrice,
        low_stock_threshold: Number.parseInt(lowStockThreshold.trim(), 10),
      };

      if (mode === "create") {
        await apiRequest<Product>("/api/products", {
          method: "POST",
          body: JSON.stringify({
            ...baseBody,
            initial_quantity: Number.parseInt(initialQuantity.trim(), 10),
          }),
        });
      } else if (initialProduct) {
        await apiRequest<Product>(`/api/products/${initialProduct.id}`, {
          method: "PUT",
          body: JSON.stringify({
            ...baseBody,
            is_active: isActive,
          }),
        });
      }

      router.push("/products");
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not save product."
      );
      setSubmitting(false);
    }
  }

  return (
    <>
      <Card className="max-w-2xl">
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5" noValidate>
            {error ? (
              <Alert variant="destructive">
                <AlertCircle className="size-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="sku">SKU</Label>
                <Input
                  id="sku"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="e.g. HW-100"
                  disabled={submitting}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="name">Product name</Label>
                <Input
                  id="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Wireless Mouse"
                  disabled={submitting}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="category">Category</Label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Select
                  value={categoryId}
                  onValueChange={setCategoryId}
                  disabled={submitting || loadingCategories}
                >
                  <SelectTrigger id="category" className="w-full flex-1 min-w-0">
                    <SelectValue
                      placeholder={
                        loadingCategories
                          ? "Loading categories..."
                          : "Select a category"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    {categories.map((cat) => (
                      <SelectItem key={cat.id} value={String(cat.id)}>
                        {cat.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full sm:w-auto h-9 text-xs sm:text-sm shrink-0"
                  onClick={() => {
                    setCatError(null);
                    setCatDialogOpen(true);
                  }}
                  disabled={submitting}
                >
                  <Plus className="size-3.5 sm:size-4" />
                  <span>New category</span>
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="description">Description (optional)</Label>
              <Textarea
                id="description"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Short notes about this item"
                disabled={submitting}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="price">Unit price</Label>
                <Input
                  id="price"
                  type="text"
                  inputMode="decimal"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="0.00"
                  className="tabular-nums"
                  disabled={submitting}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="threshold">Low stock threshold</Label>
                <Input
                  id="threshold"
                  type="number"
                  min={0}
                  step={1}
                  value={lowStockThreshold}
                  onChange={(e) => setLowStockThreshold(e.target.value)}
                  className="tabular-nums"
                  disabled={submitting}
                  required
                />
              </div>

              {mode === "create" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="initial-qty">Initial stock</Label>
                  <Input
                    id="initial-qty"
                    type="number"
                    min={0}
                    step={1}
                    value={initialQuantity}
                    onChange={(e) => setInitialQuantity(e.target.value)}
                    className="tabular-nums"
                    disabled={submitting}
                    required
                  />
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label>Current stock</Label>
                  <div className="flex h-9 items-center rounded-lg border bg-muted px-3 text-sm tabular-nums text-muted-foreground">
                    {initialProduct?.quantity_on_hand ?? 0} units
                  </div>
                </div>
              )}
            </div>

            {mode === "edit" ? (
              <div className="flex items-center justify-between rounded-lg border bg-muted px-4 py-3">
                <div>
                  <p className="text-sm font-medium">Product status</p>
                  <p className="text-xs text-muted-foreground">
                    Inactive products are hidden from active lists and cannot be ordered.
                  </p>
                </div>
                <Button
                  type="button"
                  variant={isActive ? "secondary" : "outline"}
                  size="sm"
                  onClick={() => setIsActive((prev) => !prev)}
                  disabled={submitting}
                >
                  {isActive ? "Active" : "Inactive"}
                </Button>
              </div>
            ) : null}

            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:items-center">
              <Button
                asChild
                type="button"
                variant="outline"
                size="sm"
                className="w-full sm:w-auto h-9 text-xs sm:text-sm"
                disabled={submitting}
              >
                <Link href="/products">Cancel</Link>
              </Button>
              <Button
                type="submit"
                size="sm"
                className="w-full sm:w-auto h-9 text-xs sm:text-sm"
                disabled={submitting}
              >
                {submitting
                  ? mode === "create"
                    ? "Creating..."
                    : "Saving..."
                  : mode === "create"
                    ? "Create product"
                    : "Save changes"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Dialog open={catDialogOpen} onOpenChange={setCatDialogOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>New category</DialogTitle>
            <DialogDescription>
              Create a category and select it for this product.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateCategory} className="space-y-4">
            {catError ? (
              <Alert variant="destructive">
                <AlertCircle className="size-4" />
                <AlertDescription>{catError}</AlertDescription>
              </Alert>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="new-category-name">Category name</Label>
              <Input
                id="new-category-name"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="e.g. Peripherals"
                disabled={creatingCategory}
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCatDialogOpen(false)}
                disabled={creatingCategory}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={creatingCategory}>
                {creatingCategory ? "Adding..." : "Add category"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
