import {
  Activity,
  BadgeCheck,
  Bell,
  Boxes,
  CalendarDays,
  ClipboardList,
  CreditCard,
  FileBarChart,
  HardDrive,
  LayoutDashboard,
  Sparkles,
  UserRound,
  UserRoundMinus,
  Wallet,
} from "lucide-react";
import type { SessionUser } from "../modules/auth/api";
import { can } from "../modules/auth/session";

export const registryPermissions = [
  "points.view",
  "check.use",
  "accounting.view",
];
export const simPermissions = ["equipment.view", "warehouse.view"];
export const requestPermissions = ["notifications.view"];
export const systemPermissions = ["admin.system", "admin.backup", "admin.settings", "admin.keys", "bot.toggle"];
export const adminPermissions = ["admin.users", "people.edit", "admin.security", ...systemPermissions];

export function canViewSimRegistry(user: SessionUser) {
  return user.access.sim_registry;
}

export function canViewRequests(user: SessionUser) {
  return user.access.requests;
}

export function canViewVerificationRegistry(user: SessionUser) {
  return user.role !== "accounting" && can(user, "points.view");
}

type NavLink = {
  label: string;
  href: string;
  icon: typeof Activity;
  permissions: string[];
  badge?: "points" | "sims" | "verification" | "requests" | "notifications";
  react?: boolean;
};

export const navigation: { label: string; links: NavLink[] }[] = [
  {
    label: "Мониторинг",
    links: [
      { label: "Мониторинг АПК", href: "/monitoring", react: true, icon: Activity, permissions: ["monitoring.view"] },
      { label: "Уведомления", href: "/notifications", react: true, icon: Bell, permissions: ["notifications.view"], badge: "notifications" },
      {
        label: "Дашборд",
        href: "/dashboard",
        react: true,
        icon: LayoutDashboard,
        permissions: ["stats.view"],
      },
      {
        label: "Реестр АПК",
        href: "/apk",
        react: true,
        icon: HardDrive,
        permissions: registryPermissions,
        badge: "points",
      },
      {
        label: "Реестр SIM",
        href: "/sim",
        react: true,
        icon: CreditCard,
        permissions: simPermissions,
        badge: "sims",
      },
      {
        label: "Реестр поверок",
        href: "/verifications",
        react: true,
        icon: BadgeCheck,
        permissions: ["points.view"],
        badge: "verification",
      },
    ],
  },
  {
    label: "Работа",
    links: [
      { label: "Отсутствия", href: "/absences", react: true, icon: UserRoundMinus, permissions: ["absences.view"] },
      {
        label: "Календарь работ",
        href: "/calendar",
        react: true,
        icon: CalendarDays,
        permissions: ["calendar.view"],
      },
      {
        label: "Заявки и выезды",
        href: "/requests",
        react: true,
        icon: Bell,
        permissions: requestPermissions,
        badge: "requests",
      },
    ],
  },
  {
    label: "Учёт",
    links: [
      {
        label: "Склад",
        href: "/warehouse",
        react: true,
        icon: Boxes,
        permissions: ["warehouse.view", "equipment.view"],
      },
      {
        label: "Бухгалтерия",
        href: "/accounting",
        react: true,
        icon: Wallet,
        permissions: ["accounting.view"],
      },
    ],
  },
  {
    label: "Аналитика",
    links: [
      {
        label: "Отчёты",
        href: "/reports",
        react: true,
        icon: ClipboardList,
        permissions: ["reports.view"],
      },
    ],
  },
  {
    label: "Админ",
    links: [
      {
        label: "Пользователи и роли",
        href: "/admin",
        react: true,
        icon: UserRound,
        permissions: adminPermissions,
      },
    ],
  },
];

export const additionalNavigation: NavLink[] = [
  {
    label: "Статистика и счётчики",
    href: "/stats",
    icon: FileBarChart,
    permissions: ["stats.view"],
  },
  {
    label: "Помощник",
    href: "/assistant",
    icon: Sparkles,
    permissions: ["assistant.use"],
  },
];
