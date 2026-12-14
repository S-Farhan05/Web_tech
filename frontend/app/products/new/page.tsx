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
            <Button asChild variant="outline" size="sm" className="w-full sm:w-auto min-h-10 sm:min-h-8">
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
