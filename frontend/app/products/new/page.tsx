"use client";

import Link from "next/link";

import { AppShell } from "@/components/app-shell";
import { AuthGuard } from "@/components/auth-guard";
import { ProductForm } from "@/components/product-form";
import { Button } from "@/components/ui/button";

export default function NewProductPage() {
  return (
    <AuthGuard>
      {(user) => (
        <AppShell
          user={user}
          title="Add product"
          actions={
            <Button asChild variant="outline" size="sm">
              <Link href="/products">Back to products</Link>
            </Button>
          }
        >
          <ProductForm mode="create" />
        </AppShell>
      )}
    </AuthGuard>
  );
}
