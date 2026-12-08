import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Dropdown, Layout, Menu, type MenuProps } from "antd";
import { ChevronDown, KeyRound, LogOut, Menu as MenuIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import {
  logout,
  securityPolicy,
  type SessionUser,
} from "../../modules/auth/api";
import {
  accessKey,
  can,
  clearPrivateData,
  sessionKey,
} from "../../modules/auth/session";
import { RequestError, RequestLoading } from "../../shared/ui/RequestState";
import { request } from "../../shared/api/http";
import { useDashboard } from "../../modules/statistics/api";
import { PasswordDialog } from "../../modules/auth/PasswordDialog";
import { additionalNavigation, canViewRequests, canViewSimRegistry, canViewVerificationRegistry, navigation } from "../navigation";

export function AppLayout({ user }: { user: SessionUser }) {
  const [collapsed, setCollapsed] = useState(
    () => window.matchMedia("(max-width: 760px)").matches,
  );
  const [idleLocked, setIdleLocked] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const client = useQueryClient();
  const location = useLocation();
  const pending = useQuery({ queryKey: ["notifications", accessKey(user), "pending"], enabled: can(user, "notifications.view"),
    queryFn: ({ signal }) => request<{ verification: unknown[]; access: unknown[]; demontage: unknown[] }>("/api/notifications/pending-requests", { signal }),
    refetchInterval: 10000 });
  const dashboardQuery = useDashboard(
    accessKey(user)!,
    can(user, "stats.view"),
  );
  const dashboard = dashboardQuery.isError ? undefined : dashboardQuery.data;
  const signOut = useMutation({
    mutationFn: logout,
    onSuccess: async () => {
      await client.cancelQueries({ queryKey: sessionKey });
      clearPrivateData(client);
      client.setQueryData(sessionKey, null);
    },
  });
  const policy = useQuery({
    queryKey: ["security-policy", accessKey(user)],
    queryFn: ({ signal }) => securityPolicy(signal),
    staleTime: 60_000,
  });
  const idleMinutes = policy.data?.idle_minutes;
  const performLogout = signOut.mutate;

  useEffect(() => {
    if (!idleMinutes || idleLocked) return;
    const activityEvents = [
      "keydown",
      "pointerdown",
      "pointermove",
      "wheel",
      "touchstart",
    ];
    let activeAt = Date.now();
    let sentAt = 0;
    const activity = () => {
      const now = Date.now();
      if (now - activeAt >= idleMinutes * 60_000) return;
      activeAt = now;
      if (now - sentAt >= 10_000) {
        sentAt = now;
        void request("/api/auth/activity", { method: "POST" }).catch(() => undefined);
      }
    };
    const check = () => {
      if (Date.now() - activeAt < idleMinutes * 60_000) return;
      setIdleLocked(true);
      performLogout(true);
    };

    activityEvents.forEach((event) =>
      window.addEventListener(event, activity, { passive: true }),
    );
    document.addEventListener("visibilitychange", check);
    const timer = window.setInterval(check, 5_000);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      activityEvents.forEach((event) =>
        window.removeEventListener(event, activity),
      );
    };
  }, [idleMinutes, idleLocked, performLogout]);

  const badges = {
    points: dashboard?.total,
    sims: dashboard?.sims?.problem_count,
    verification: dashboard && (dashboard.verification.overdue ?? 0),
    requests: dashboard?.work_requests?.pending,
    notifications: pending.data && Object.values(pending.data).reduce((total, items) => total + items.length, 0),
  };
  const canSeeSims = canViewSimRegistry(user);
  const items: MenuProps["items"] = navigation.flatMap((group) => {
    const entries = group.links
      .filter(
        (link) =>
          can(user, ...link.permissions) &&
          (link.badge !== "requests" || canViewRequests(user)) &&
          (link.badge !== "sims" || canSeeSims) &&
          (link.badge !== "verification" || canViewVerificationRegistry(user)),
      )
      .map((link) => {
        const count = link.badge ? badges[link.badge] : null;
        return {
          key: link.label,
          icon: <link.icon size={15} />,
          title: link.label,
          label: link.react ? (
            <Link to={link.href}>
              <span>{link.label}</span>
              {count != null && !collapsed && (
                <span className={`spider-nav-badge ${link.badge === "sims" || link.badge === "verification" ? "is-alert" : ""}`}>{count}</span>
              )}
            </Link>
          ) : (
            <a href={link.href}>
              <span>{link.label}</span>
              {count != null && !collapsed && (
                <span
                  className={`spider-nav-badge ${link.badge === "points" ? "" : "is-alert"}`}
                >
                  {count}
                </span>
              )}
            </a>
          ),
        };
      });
    return entries.length
      ? [
          {
            key: group.label,
            type: "group" as const,
            label: collapsed ? undefined : group.label,
            children: entries,
          },
        ]
      : [];
  });
  const otherSections: MenuProps["items"] = additionalNavigation
    .filter((link) => can(user, ...link.permissions))
    .map((link) => ({
      key: link.label,
      label: <a href={link.href}>{link.label}</a>,
      icon: <link.icon size={15} />,
    }));
  const accountItems: MenuProps["items"] = [
    ...(otherSections.length
      ? [
          {
            key: "other-sections",
            type: "group" as const,
            label: "Другие разделы",
            children: otherSections,
          },
          { type: "divider" as const },
        ]
      : []),
    {
      key: "password",
      label: "Сменить пароль",
      icon: <KeyRound size={15} />,
      onClick: () => setChangingPassword(true),
    },
    {
      key: "logout",
      label: "Выйти",
      icon: <LogOut size={15} />,
      onClick: () => performLogout(false),
    },
  ];

  if (idleLocked) {
    return (
      <main className="standalone-state">
        <h1>Сессия завершена по бездействию</h1>
        {signOut.error ? (
          <RequestError
            error={signOut.error}
            retry={() => performLogout(true)}
          />
        ) : (
          <RequestLoading label="Завершаем сеанс…" />
        )}
      </main>
    );
  }

  return (
    <Layout className="spider-layout">
      <Layout.Sider
        theme="dark"
        width={240}
        collapsedWidth={56}
        collapsed={collapsed}
        trigger={null}
        className="spider-sider"
      >
        <div className="spider-brand">
          <div className="spider-brand-row">
            <Button
              className="spider-toggle"
              type="text"
              icon={<MenuIcon size={18} />}
              aria-label={collapsed ? "Развернуть меню" : "Свернуть меню"}
              aria-expanded={!collapsed}
              onClick={() => setCollapsed((value) => !value)}
            />
            {!collapsed && <Link to="/">ЦОДД</Link>}
          </div>
          {!collapsed && (
            <div className="spider-brand-subtitle">
              ГКУ КК «ЦОДД» · единое приложение
            </div>
          )}
        </div>
        <nav aria-label="Разделы Spider">
          <Menu
            mode="inline"
            theme="dark"
            inlineCollapsed={collapsed}
            items={items}
            selectedKeys={navigation.flatMap((group) => group.links)
              .filter((link) => link.react && (location.pathname === link.href || location.pathname.startsWith(`${link.href}/`)))
              .map((link) => link.label)}
          />
        </nav>
        <div className="spider-account">
          {!collapsed && (
            <>
              <div className="spider-organisation">ГКУ КК «ЦОДД»</div>
              <div className="spider-user" title={user.username}>
                <strong>{user.role_name || user.role}</strong> · {user.username}
              </div>
            </>
          )}
          <Dropdown
            trigger={["click"]}
            placement="topLeft"
            menu={{ items: accountItems }}
          >
            <Button
              className="spider-account-button"
              icon={collapsed && <ChevronDown size={16} />}
              aria-label="Меню профиля"
              loading={signOut.isPending}
              block
            >
              {!collapsed && (
                <>
                  <span>{user.role_name || user.role}</span>
                  <ChevronDown size={14} />
                </>
              )}
            </Button>
          </Dropdown>
        </div>
      </Layout.Sider>
      <Layout className="spider-workspace">
        <Layout.Content className="spider-content">
          {signOut.error && (
            <RequestError
              error={signOut.error}
              retry={() => performLogout(false)}
            />
          )}
          <Outlet />
          {changingPassword && <PasswordDialog close={() => setChangingPassword(false)} minimum={policy.data?.password_min_length} />}
        </Layout.Content>
      </Layout>
    </Layout>
  );
}
