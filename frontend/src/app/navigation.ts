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

export const registryPermissions = [
  "points.view",
  "check.use",
  "accounting.view",
];
export const simPermissions = ["equipment.view"];
export const requestPermissions = ["notifications.view"];

type NavLink = {
  label: string;
  href: string;
  icon: typeof Activity;
  permissions: string[];
  badge?: "points" | "sims" | "verification" | "requests";
  react?: boolean;
};

export const navigation: { label: string; links: NavLink[] }[] = [
  {
    label: "Мониторинг",
    links: [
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
        href: "/warehouse",
        icon: CreditCard,
        permissions: simPermissions,
        badge: "sims",
      },
      {
        label: "Реестр поверок",
        href: "/apk",
        icon: BadgeCheck,
        permissions: registryPermissions,
        badge: "verification",
      },
    ],
  },
  {
    label: "Работа",
    links: [
      {
        label: "Календарь работ",
        href: "/",
        icon: CalendarDays,
        permissions: ["calendar.view"],
      },
      {
        label: "Заявки и выезды",
        href: "/notifications",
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
        icon: Boxes,
        permissions: ["warehouse.view", "equipment.view"],
      },
      {
        label: "Бухгалтерия",
        href: "/accounting",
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
        href: "/",
        icon: UserRound,
        permissions: ["admin.users"],
      },
    ],
  },
];

export const additionalNavigation: NavLink[] = [
  {
    label: "Мониторинг АПК",
    href: "/monitoring",
    icon: Activity,
    permissions: ["monitoring.view"],
  },
  {
    label: "Отсутствия",
    href: "/absences",
    icon: UserRoundMinus,
    permissions: ["absences.view"],
  },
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
