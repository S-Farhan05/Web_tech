"use client";

import { useState } from "react";
import { AlertCircle } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
import { ApiError, apiRequest } from "@/lib/api";
import type { Product, StockAdjustmentResponse } from "@/lib/types";

export function StockAdjustmentDialog({
  product,
  open,
  onOpenChange,
  onAdjusted,
}: {
  product: Product | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdjusted: () => Promise<void> | void;
}) {
  const [adjustment, setAdjustment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const trimmed = adjustment.trim();
  const isValidInt = /^-?\d+$/.test(trimmed);
  const parsedAdjustment = isValidInt ? Number.parseInt(trimmed, 10) : null;
  const projectedStock =
    product && parsedAdjustment !== null
      ? product.quantity_on_hand + parsedAdjustment
      : null;

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setAdjustment("");
      setError(null);
    }
    onOpenChange(nextOpen);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!product) return;

    if (parsedAdjustment === null) {
      setError("Enter a whole number adjustment (for example 5 or -2).");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await apiRequest<StockAdjustmentResponse>(
        `/api/products/${product.id}/stock_adjustment`,
        {
          method: "POST",
          body: JSON.stringify({ adjustment: parsedAdjustment }),
        }
      );
      setAdjustment("");
      await onAdjusted();
      onOpenChange(false);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not adjust stock."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Adjust stock</DialogTitle>
          <DialogDescription>
            {product
              ? `${product.name} (${product.sku}). Current stock: ${product.quantity_on_hand}.`
              : ""}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error ? (
            <Alert variant="destructive">
              <AlertCircle className="size-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="stock-adjustment">Adjustment quantity</Label>
            <Input
              id="stock-adjustment"
              type="number"
              step={1}
              value={adjustment}
              onChange={(e) => setAdjustment(e.target.value)}
              placeholder="e.g. 10 or -3"
              disabled={submitting}
              required
            />
            {projectedStock !== null ? (
              <p className="text-xs text-muted-foreground tabular-nums">
                Projected quantity on hand: {projectedStock}
              </p>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Saving..." : "Apply adjustment"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
