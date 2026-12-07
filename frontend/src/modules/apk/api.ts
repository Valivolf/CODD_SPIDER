import { request } from "../../shared/api/http";

export type Point = {
  id: string;
  address: string;
  description?: string;
  lat: string;
  lon: string;
  category_id?: number | null;
  category_name?: string;
  status?: string;
  power_source?: string;
  fault_reason?: string;
  fault_need?: string;
  fault_at?: string;
  fault_by?: string;
  inventory_number: string;
  sim_number?: string;
  verification_valid_until?: string;
  notes?: string;
  ip_address?: string;
  port?: string;
  login?: string;
  password?: string;
  category_color?: string;
  category_is_legacy?: boolean;
  health_checked_at?: string;
  port_down_since?: string;
  connection?: string;
  verification?: string;
  groups?: string[];
  municipality?: string;
  road?: string;
  kilometer?: string;
  factory_number?: string;
  sim_status?: string;
  has_inventory_card?: boolean;
  accounting_inventory?: string;
  accounting_name?: string;
};

export type DetailField = {
  id: number;
  name: string;
  value: string;
  field_type: string;
  accounting_only: boolean;
  accounting_revision: number;
};
export type PointFile = {
  id: number;
  name: string;
  kind: string;
  comment?: string;
  previewable: boolean;
};
export type PointPhoto = { id: number; date?: string; comment?: string };
export type PointCardData = {
  groups?: {
    id: number;
    name: string;
    note?: string;
    need?: string;
    work_type?: string;
  }[];
  plan?: {
    id: number;
    group_name: string;
    work_type: string;
    priority: boolean;
    description: string;
  } | null;
  files: PointFile[];
};

export const escId = encodeURIComponent;
export const pointApi = (id: string) => `/api/points/${escId(id)}` as const;
export const objectParam = (id: string) => `point_id=${escId(id)}`;
export const currentDay = () =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format();
export const yandexUrl = (p: Point) =>
  `https://yandex.ru/maps/?pt=${escId(`${p.lon},${p.lat}`)}&z=17`;

export function hasCoordinates(p: Point) {
  if (!p.lat?.trim() || !p.lon?.trim()) return false;
  const lat = Number(p.lat);
  const lon = Number(p.lon);
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    (lat !== 0 || lon !== 0) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lon) <= 180
  );
}

export async function listPoints(accounting: boolean, signal: AbortSignal) {
  if (!accounting) return request<Point[]>("/api/apk-registry", { signal });
  const points: Point[] = [];
  for (let offset = 0; ; offset += 200) {
    const page = await request<Point[]>(
      `/api/accounting/points?limit=200&offset=${offset}`,
      { signal },
    );
    points.push(...page);
    if (page.length < 200) return points;
  }
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function fileBody(file: File, data: Record<string, string> = {}) {
  const body = new FormData();
  Object.entries(data).forEach(([name, value]) => body.set(name, value));
  body.set("file", file);
  return body;
}
