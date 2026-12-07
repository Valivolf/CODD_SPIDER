import { useQuery } from "@tanstack/react-query";
import { request } from "../../shared/api/http";

export type Connection =
  | "online"
  | "offline"
  | "port_unavailable"
  | "ping_only"
  | "no_power"
  | "unknown";
export type Verification = "overdue" | "soon" | "next" | "valid" | "missing";
export type Count = { label: string; count: number };

export interface DashboardData {
  total: number;
  not_working: number;
  connection: Partial<Record<Connection, number>>;
  types: Count[];
  verification: Partial<Record<Verification, number>>;
  requests: { pending: number; processed: number; declined: number } | null;
  sims: {
    statuses: Count[];
    problem_count: number | null;
    attention: {
      id: number;
      point_id: string | null;
      serial_number: string;
      status: string;
    }[];
  } | null;
  down: { point_id: string; status: Connection; since: string | null }[];
  overdue: { point_id: string; expires: string; days_overdue: number }[];
}

export function useDashboard(scope: string, enabled = true) {
  return useQuery({
    queryKey: ["dashboard", scope],
    queryFn: ({ signal }) =>
      request<DashboardData>("/api/stats/dashboard", { signal }),
    enabled,
    refetchInterval: 20_000,
  });
}
