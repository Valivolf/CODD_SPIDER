import type { Point } from "./api";

export const connectionLabels: Record<string, string> = {
  online: "онлайн",
  offline: "офлайн",
  port_unavailable: "порт недоступен",
  ping_only: "только пинг",
  no_power: "нет питания",
  unknown: "нет данных",
};
export const connectionColors: Record<string, string> = {
  online: "#10b981",
  offline: "#ef4444",
  port_unavailable: "#f59e0b",
  ping_only: "#f59e0b",
  no_power: "#ef4444",
  unknown: "#9ca3af",
};
export const verificationLabels: Record<string, string> = {
  valid: "ок ( > 90 дн )",
  next: "истекает ≤ 90 дн",
  soon: "истекает ≤ 30 дн",
  overdue: "просрочено",
  missing: "нет данных",
};
type Facet = {
  key: string;
  label: string;
  values: (point: Point) => string[];
  options?: string[];
};

export const facets: Facet[] = [
  {
    key: "type",
    label: "Тип комплекса",
    values: (p) => [p.category_name || "Без категории"],
  },
  {
    key: "mo",
    label: "Муниципальное образование",
    values: (p) => (p.municipality ? [p.municipality] : []),
  },
  { key: "road", label: "Автодорога", values: (p) => (p.road ? [p.road] : []) },
  {
    key: "power",
    label: "Питание",
    values: (p) => [p.power_source || "Не указано"],
  },
  {
    key: "link",
    label: "Связь (авто из пинга)",
    values: (p) => [connectionLabels[p.connection || "unknown"]],
    options: Object.values(connectionLabels),
  },
  {
    key: "state",
    label: "Состояние",
    values: (p) => [p.status || "Не указан"],
  },
  {
    key: "reason",
    label: "Причина неисправности",
    values: (p) => [p.fault_reason || "—"],
  },
  {
    key: "verif",
    label: "Поверка",
    values: (p) => [verificationLabels[p.verification || "missing"]],
    options: Object.values(verificationLabels),
  },
  {
    key: "sim",
    label: "SIM-карта",
    values: (p) => [p.sim_status || "нет данных"],
  },
  {
    key: "inv",
    label: "Инв. карточка",
    values: (p) => [p.has_inventory_card ? "есть" : "нет"],
    options: ["есть", "нет"],
  },
  { key: "group", label: "Подгруппы АПК", values: (p) => p.groups || [] },
];

type Preset = { label: string; filters: Record<string, string[]> };
export const presets: Preset[] = [
  {
    label: "СЭС без связи",
    filters: {
      power: ["СЭС", "СЭС + электросеть"],
      link: ["офлайн", "порт недоступен"],
    },
  },
  {
    label: "Просрочено на М-4",
    filters: { road: ["М-4 «Дон»"], verif: ["просрочено"] },
  },
  {
    label: "На складе без инв. №",
    filters: { state: ["На складе"], invNumber: ["без номера"] },
  },
  {
    label: "Кражи и повреждения",
    filters: { reason: ["кража", "мех. повреждения"] },
  },
  {
    label: "SIM: трафик израсходован",
    filters: { sim: ["трафик израсходован"] },
  },
  { label: "Демонтаж на поверку", filters: { state: ["На поверке"] } },
];

const normalize = (value: string) =>
  value.toLocaleLowerCase("ru").replaceAll("ё", "е");
export function searchPoints(points: Point[], query: string) {
  const words = normalize(query.trim()).split(/\s+/).filter(Boolean);
  if (!words.length) return points;
  return points.filter((p) => {
    const text = normalize(
      [
        p.id,
        p.address,
        p.description,
        p.category_name,
        p.road,
        p.kilometer,
        p.municipality,
        p.inventory_number,
        p.accounting_inventory,
        p.accounting_name,
        p.sim_number,
        p.factory_number,
      ].join(" "),
    );
    return words.every((word) => text.includes(word));
  });
}

export function matches(point: Point, params: URLSearchParams, skip?: string) {
  if (
    params.get("invNumber") === "без номера" &&
    (point.inventory_number || point.accounting_inventory)
  )
    return false;
  return facets.every((facet) => {
    if (facet.key === skip) return true;
    const selected = params.getAll(facet.key).map(normalize);
    return (
      !selected.length ||
      facet.values(point).some((value) => selected.includes(normalize(value)))
    );
  });
}
