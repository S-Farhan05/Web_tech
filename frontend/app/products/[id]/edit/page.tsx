"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertCircle } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { AuthGuard } from "@/components/auth-guard";
import { ProductForm } from "@/components/product-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, apiRequest } from "@/lib/api";
import type { Product, User } from "@/lib/types";

function EditProductContent({ user }: { user: User }) {
  const params = useParams<{ id: string }>();
  const productId = params?.id;

  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!productId) return;
    let active = true;
    apiRequest<Product>(`/api/products/${productId}`)
      .then((data) => {
        if (!active) return;
        setProduct(data);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError ? err.message : "Could not load product."
        );
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [productId]);

  return (
    <AppShell
      user={user}
      title={product ? `Edit ${product.name}` : "Edit product"}
      actions={
        <Button asChild variant="outline" size="sm" className="w-full sm:w-auto min-h-10 sm:min-h-8">
          <Link href="/products">Back to products</Link>
        </Button>
      }
    >
      {loading ? (
        <div className="max-w-2xl space-y-3">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : error || !product ? (
        <Alert variant="destructive" className="max-w-2xl">
          <AlertCircle className="size-4" />
          <AlertDescription>{error || "Product not found."}</AlertDescription>
        </Alert>
      ) : (
        <ProductForm mode="edit" initialProduct={product} />
      )}
    </AppShell>
  );
}

export default function EditProductPage() {
  return <AuthGuard>{(user) => <EditProductContent user={user} />}</AuthGuard>;
}
