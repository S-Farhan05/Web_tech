"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest } from "@/lib/api";
import { clearAuthSession, getToken, setAuthSession } from "@/lib/auth";
import type { User } from "@/lib/types";

export function AuthGuard({
  children,
}: {
  children: (user: User) => React.ReactNode;
}) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;
    const token = getToken();
    if (!token) {
      router.replace("/login");
      return;
    }

    apiRequest<User>("/api/auth/me")
      .then((verifiedUser) => {
        if (!active) return;
        setAuthSession(token, verifiedUser);
        setUser(verifiedUser);
        setChecking(false);
      })
      .catch(() => {
        if (!active) return;
        clearAuthSession();
        router.replace("/login");
      });

    return () => {
      active = false;
    };
  }, [router]);

  if (checking || !user) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 p-6">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return <>{children(user)}</>;
}
