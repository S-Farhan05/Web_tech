"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  LogOut,
  Package,
  ShieldCheck,
  ShoppingCart,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { clearAuthSession } from "@/lib/auth";
import type { User } from "@/lib/types";
import { cn } from "cn";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/products", label: "Products", icon: Package },
  { href: "/orders", label: "Orders", icon: ShoppingCart },
  { href: "/acid", label: "ACID", icon: ShieldCheck },
];

export function AppShell({
  user,
  title,
  actions,
  children,
}: {
  user: User;
  title: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  function handleLogout() {
    clearAuthSession();
    router.replace("/login");
  }

  function isActive(href: string) {
    if (href === "/") {
      return pathname === "/";
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-background">
      <aside className="hidden md:flex md:w-56 md:flex-col md:border-r md:border-sidebar-border md:bg-sidebar md:text-sidebar-foreground">
        <div className="flex h-14 items-center border-b border-sidebar-border px-4">
          <Link href="/" className="text-base font-semibold tracking-tight text-sidebar-active-foreground">
            StockFlow
          </Link>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-150",
                  active
                    ? "bg-sidebar-active text-sidebar-active-foreground"
                    : "text-sidebar-foreground hover:bg-sidebar-hover hover:text-sidebar-active-foreground"
                )}
              >
                <Icon className="size-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-sidebar-border p-3 space-y-2">
          <div className="px-2">
            <p className="text-sm font-medium text-sidebar-active-foreground truncate">{user.full_name}</p>
            <p className="text-xs text-sidebar-foreground truncate">{user.email}</p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-full justify-start text-sidebar-foreground hover:bg-sidebar-hover hover:text-sidebar-active-foreground"
            onClick={handleLogout}
          >
            <LogOut className="size-4" />
            <span>Sign out</span>
          </Button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="md:hidden border-b border-sidebar-border bg-sidebar text-sidebar-foreground px-4 py-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Link href="/" className="text-base font-semibold tracking-tight text-sidebar-active-foreground">
              StockFlow
            </Link>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-sidebar-foreground hover:bg-sidebar-hover hover:text-sidebar-active-foreground"
              onClick={handleLogout}
            >
              <LogOut className="size-4" />
              <span>Sign out</span>
            </Button>
          </div>
          <nav className="flex gap-1 overflow-x-auto" aria-label="Mobile navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors duration-150",
                    active
                      ? "bg-sidebar-active text-sidebar-active-foreground"
                      : "bg-sidebar-hover text-sidebar-foreground hover:text-sidebar-active-foreground"
                  )}
                >
                  <Icon className="size-4" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </header>

        <main className="flex-1 mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              {title}
            </h1>
            {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}
