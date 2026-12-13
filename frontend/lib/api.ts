import { clearAuthSession, getToken } from "@/lib/auth";
import type { ApiErrorPayload, InsufficientStockItem } from "@/lib/types";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"
).replace(/\/+$/, "");

export class ApiError extends Error {
  status: number;
  code: string;
  details: unknown;

  constructor(status: number, code: string, message: string, details: unknown = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }

  getInsufficientStockItems(): InsufficientStockItem[] {
    if (
      this.code !== "insufficient_stock" ||
      !this.details ||
      typeof this.details !== "object"
    ) {
      return [];
    }
    const maybeItems = (this.details as { items?: unknown }).items;
    return Array.isArray(maybeItems) ? (maybeItems as InsufficientStockItem[]) : [];
  }
}

interface RequestOptions extends RequestInit {
  auth?: boolean;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const { auth = true, headers, ...rest } = options;
  const requestHeaders = new Headers(headers);

  if (rest.body && !requestHeaders.has("Content-Type")) {
    requestHeaders.set("Content-Type", "application/json");
  }

  if (auth) {
    const token = getToken();
    if (token) {
      requestHeaders.set("Authorization", `Bearer ${token}`);
    }
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      headers: requestHeaders,
      cache: "no-store",
    });
  } catch {
    throw new ApiError(
      0,
      "network_error",
      "Unable to reach the server. Check that the backend API is running."
    );
  }

  let payload: Partial<ApiErrorPayload> | null = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    try {
      payload = (await response.json()) as Partial<ApiErrorPayload>;
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    if (response.status === 401 && auth && typeof window !== "undefined") {
      clearAuthSession();
      if (window.location.pathname !== "/login") {
        window.location.replace("/login");
      }
    }
    throw new ApiError(
      response.status,
      payload?.code || "request_failed",
      payload?.message || `Request failed with status ${response.status}.`,
      payload?.details ?? null
    );
  }

  return payload as T;
}
