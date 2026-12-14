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
    <div className="min-h-screen w-full overflow-x-clip flex flex-col md:flex-row bg-background">
      <aside className="hidden md:flex md:w-56 md:shrink-0 md:flex-col md:border-r md:border-sidebar-border md:bg-sidebar md:text-sidebar-foreground">
        <div className="flex h-14 items-center border-b border-sidebar-border px-4">
          <Link
            href="/"
            className="text-base font-semibold tracking-tight text-sidebar-active-foreground"
          >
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
            <p className="text-sm font-medium text-sidebar-active-foreground truncate">
              {user.full_name}
            </p>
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
        <header className="md:hidden sticky top-0 z-30 border-b border-sidebar-border bg-sidebar text-sidebar-foreground px-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <Link
                href="/"
                className="text-sm font-semibold tracking-tight text-sidebar-active-foreground"
              >
                StockFlow
              </Link>
              <p className="text-[11px] text-sidebar-foreground truncate">
                {user.email}
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="shrink-0 h-8 px-2.5 text-xs text-sidebar-foreground hover:bg-sidebar-hover hover:text-sidebar-active-foreground"
              onClick={handleLogout}
            >
              <LogOut className="size-3.5" />
              <span>Sign out</span>
            </Button>
          </div>
        </header>

        <main className="min-w-0 flex-1 mx-auto w-full max-w-6xl px-2.5 pt-3.5 pb-20 sm:px-6 sm:pt-5 md:py-6 space-y-4 sm:space-y-6">
          <div className="min-w-0 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <h1 className="text-lg sm:text-2xl font-semibold tracking-tight text-foreground">
              {title}
            </h1>
            {actions ? (
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto sm:justify-end">
                {actions}
              </div>
            ) : null}
          </div>
          {children}
        </main>

        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 grid grid-cols-4 border-t border-sidebar-border bg-sidebar text-sidebar-foreground"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex min-h-12 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-medium transition-colors duration-150",
                  active
                    ? "bg-sidebar-active text-sidebar-active-foreground"
                    : "text-sidebar-foreground hover:bg-sidebar-hover hover:text-sidebar-active-foreground"
                )}
              >
                <Icon className="size-4 shrink-0" />
                <span className="truncate max-w-full">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
