import { ApiError } from "../../shared/api/errors";
import { request } from "../../shared/api/http";

export interface SessionUser {
  id: number;
  username: string;
  role: string;
  role_name: string;
  permissions: string[];
  access: Record<"sim_registry" | "requests" | "warehouse_history" | "warehouse_visits" | "inventory_edit", boolean>;
  must_change_password: boolean;
}

interface SecurityPolicy {
  password_min_length: number;
  idle_minutes: number;
}

export async function currentUser(
  signal: AbortSignal,
): Promise<SessionUser | null> {
  try {
    return await request<SessionUser>("/api/auth/me", { signal });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export function login(credentials: { username: string; password: string }) {
  return request<SessionUser>("/api/auth/login", {
    method: "POST",
    body: credentials,
  });
}

export function changePassword(body: {
  current_password: string;
  new_password: string;
}) {
  return request<{ ok: boolean }>("/api/auth/password", {
    method: "POST",
    body,
  });
}

export function logout(idle = false) {
  return request<{ ok: boolean }>(
    idle ? "/api/auth/logout?idle=true" : "/api/auth/logout",
    { method: "POST" },
  );
}

export function securityPolicy(signal: AbortSignal) {
  return request<SecurityPolicy>("/api/security/policy", { signal });
}
