import { useQueryClient } from "@tanstack/react-query";
import { Button, Card, Tag } from "antd";
import { useEffect, type ReactNode } from "react";
import {
  registryPermissions,
  canViewRequests,
  canViewSimRegistry,
  canViewVerificationRegistry,
} from "../../app/navigation";
import type { SessionUser } from "../auth/api";
import { accessKey, can, clearPrivateData, sessionKey } from "../auth/session";
import { ApiError } from "../../shared/api/errors";
import { RequestError, RequestLoading } from "../../shared/ui/RequestState";
import {
  useDashboard,
  type Connection,
  type Count,
  type DashboardData,
  type Verification,
} from "./api";

const palette = {
  green: "#10b981",
  red: "#ef4444",
  yellow: "#f59e0b",
  blue: "#2563eb",
  indigo: "#4f46e5",
  gray: "#9ca3af",
};

const linkStyle: Record<Connection, { label: string; color: string }> = {
  online: { label: "онлайн", color: palette.green },
  offline: { label: "офлайн", color: palette.red },
  port_unavailable: { label: "порт недоступен", color: palette.yellow },
  ping_only: { label: "только пинг", color: palette.yellow },
  no_power: { label: "нет питания", color: palette.red },
  unknown: { label: "нет данных", color: palette.gray },
};

const verificationStyle: Record<
  Verification,
  { label: string; color: string }
> = {
  overdue: { label: "просрочено", color: palette.red },
  soon: { label: "≤30 дн", color: palette.yellow },
  next: { label: "31–90 дн", color: palette.blue },
  valid: { label: "более 90 дн", color: palette.green },
  missing: { label: "нет данных", color: palette.gray },
};

type BarRow = Count & { color: string };

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="dash-block">
      <h2>{title}</h2>
      {children}
    </Card>
  );
}

function Bars({ rows, total }: { rows: BarRow[]; total: number }) {
  const visible = rows.filter((row) => row.count > 0);
  if (!visible.length) return <p className="dash-note">Нет данных</p>;
  return (
    <ul className="dash-bars">
      {visible.map(({ label, count, color }) => (
        <li key={label}>
          <span className="dash-bar-label" title={label}>
            {label}
          </span>
          <span className="dash-bar-track" aria-hidden="true">
            <span
              style={{
                width: `${total ? (100 * count) / total : 0}%`,
                backgroundColor: color,
              }}
            />
          </span>
          <span className="dash-bar-count">{count}</span>
        </li>
      ))}
    </ul>
  );
}

function VerificationChart({
  verification,
  total,
}: Pick<DashboardData, "verification" | "total">) {
  const rows = (Object.keys(verificationStyle) as Verification[])
    .map((key) => ({
      ...verificationStyle[key],
      count: verification[key] ?? 0,
    }))
    .filter((row, index) => index < 4 || row.count > 0);

  return (
    <>
      <div className="dash-segments" aria-hidden="true">
        {rows.map(({ label, color, count }) => (
          <span
            key={label}
            title={`${label}: ${count}`}
            style={{
              width: `${total ? (100 * count) / total : 0}%`,
              backgroundColor: color,
            }}
          />
        ))}
      </div>
      <ul className="dash-legend">
        {rows.map(({ label, color, count }) => (
          <li key={label}>
            <span style={{ backgroundColor: color }} />
            {label} · {count}
          </li>
        ))}
      </ul>
    </>
  );
}

function simColor(label: string) {
  switch (label.toLowerCase()) {
    case "активна":
    case "исправно":
      return palette.green;
    case "трафик израсходован":
    case "в ремонте":
      return palette.yellow;
    case "изъята оператором":
    case "дефектное":
      return palette.red;
    case "на складе":
    case "отремонтировано":
      return palette.blue;
    default:
      return palette.gray;
  }
}

function periodDetail(value: string | null) {
  if (!value) return "";
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return "";
  return ` · простой ${Math.max(0, Math.floor((Date.now() - timestamp) / 3_600_000))} ч`;
}

function DashboardBody({
  data,
  user,
}: {
  data: DashboardData;
  user: SessionUser;
}) {
  const registryHref = can(user, ...registryPermissions) ? "/apk" : undefined;
  const verificationHref = canViewVerificationRegistry(user) ? "/app/verifications" : undefined;
  const simHref =
    data.sims && canViewSimRegistry(user) ? "/app/sim?status=problem" : undefined;
  const requestsHref =
    data.work_requests && canViewRequests(user)
      ? "/app/requests"
      : undefined;
  const cards = [
    { label: "Всего АПК", value: data.total, href: registryHref },
    {
      label: "Работают",
      value: data.connection.online ?? 0,
      color: palette.green,
      href: registryHref,
    },
    {
      label: "Не работают",
      value: data.not_working,
      color: palette.red,
      href: registryHref,
    },
    {
      label: "Поверок просрочено",
      value: data.verification.overdue ?? 0,
      color: palette.red,
      href: verificationHref && `${verificationHref}?status=overdue`,
    },
    {
      label: "Поверка ≤30 дн",
      value: data.verification.soon ?? 0,
      color: palette.yellow,
      href: verificationHref && `${verificationHref}?status=soon`,
    },
    {
      label: "SIM с проблемами",
      value: data.sims?.problem_count,
      color: palette.yellow,
      href: simHref,
    },
    {
      label: "Активных заявок",
      value: data.work_requests?.pending,
      color: palette.indigo,
      href: requestsHref,
    },
  ];
  const connections = (Object.keys(linkStyle) as Connection[]).map((key) => ({
    ...linkStyle[key],
    count: data.connection[key] ?? 0,
  }));
  const requests = data.work_requests && [
    {
      label: "Ожидают решения",
      count: data.work_requests.pending,
      color: palette.red,
    },
    {
      label: "Обработаны",
      count: data.work_requests.processed,
      color: palette.green,
    },
    { label: "Отменены", count: data.work_requests.declined, color: palette.gray },
  ];
  const sims = data.sims?.statuses.map((row) => ({
    ...row,
    color: simColor(row.label),
  }));
  const actionRows = [
    ...data.down.map((row) => ({
      key: `connection-${row.point_id}`,
      object: row.point_id,
      issue: "связь",
      tone: "red",
      details: linkStyle[row.status].label + periodDetail(row.since),
      href: registryHref,
    })),
    ...data.overdue.map((row) => ({
      key: `verification-${row.point_id}`,
      object: row.point_id,
      issue: "поверка",
      tone: "orange",
      details: `просрочено на ${row.days_overdue} дн · до ${row.expires.split("-").reverse().join(".")}`,
      href: verificationHref && `${verificationHref}?point=${encodeURIComponent(row.point_id)}`,
    })),
    ...(data.sims?.attention ?? []).map((row) => ({
      key: `sim-${row.id}`,
      object: row.point_id || row.place_label || "—",
      issue: "SIM",
      tone: "red",
      details: `${row.serial_number} · ${row.status}`,
      href: simHref && `${simHref}&item=${row.id}`,
    })),
  ];

  return (
    <>
      <div className="dash-kpis">
        {cards.map(({ label, value, color, href }) => {
          const contents = (
            <>
              <strong style={{ color }}>{value ?? "—"}</strong>
              <span>{label}</span>
            </>
          );
          return (
            <Card key={label} className="dash-tile" hoverable={Boolean(href)}>
              {href ? <a href={href}>{contents}</a> : <div>{contents}</div>}
            </Card>
          );
        })}
      </div>
      <div className="dash-grid">
        <Block title="Состояние связи">
          <Bars rows={connections} total={data.total} />
        </Block>
        <Block title="Парк по типам комплексов">
          <Bars
            rows={data.types.map((row) => ({ ...row, color: palette.indigo }))}
            total={data.total}
          />
        </Block>
      </div>
      <div className="dash-grid">
        <Block title="Топ-8 МО · неисправные комплексы">
          <p className="dash-note">
            В реестре АПК нет данных о муниципальных образованиях.
          </p>
        </Block>
        <Block title="Поверки · сроки">
          <VerificationChart
            verification={data.verification}
            total={data.total}
          />
        </Block>
      </div>
      <div className="dash-grid">
        <Block title="Заявки по статусам">
          {requests ? (
            <Bars
              rows={requests}
              total={requests.reduce((total, row) => total + row.count, 0)}
            />
          ) : (
            <p className="dash-note">Нет доступа к заявкам.</p>
          )}
        </Block>
        <Block title="SIM-карты по статусам">
          {sims ? (
            <Bars
              rows={sims}
              total={sims.reduce((total, row) => total + row.count, 0)}
            />
          ) : (
            <p className="dash-note">Нет доступа к реестру SIM.</p>
          )}
          {data.sims && (data.sims.problem_count === null || data.sims.problem_statuses_configured === false) && (
            <p className="dash-note">
              В справочнике настроены не все статусы для учёта трафика и изъятия SIM.
            </p>
          )}
        </Block>
      </div>
      <Block title="Требуют внимания">
        <div className="dash-table-scroll">
          <table className="dash-table">
            <thead>
              <tr>
                <th>Объект</th>
                <th>Проблема</th>
                <th>Детали</th>
                <th aria-label="Действие" />
              </tr>
            </thead>
            <tbody>
              {actionRows.map((row) => (
                <tr key={row.key}>
                  <td>{row.object}</td>
                  <td>
                    <Tag color={row.tone}>{row.issue}</Tag>
                  </td>
                  <td>{row.details}</td>
                  <td>
                    {row.href && (
                      <Button size="small" href={row.href}>
                        Открыть
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
              {!actionRows.length && (
                <tr>
                  <td colSpan={4}>Нет записей для отображения.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Block>
    </>
  );
}

export function DashboardPage({ user }: { user: SessionUser }) {
  const client = useQueryClient();
  const stats = useDashboard(accessKey(user)!);

  useEffect(() => {
    if (!(stats.error instanceof ApiError)) return;
    if (stats.error.status === 401) {
      void client.cancelQueries({ queryKey: sessionKey }).then(() => {
        client.setQueryData(sessionKey, null);
        clearPrivateData(client);
      });
    }
    if (stats.error.status === 403)
      void client.invalidateQueries({ queryKey: sessionKey });
  }, [client, stats.error]);

  return (
    <section className="dashboard">
      <div className="dashboard-inner">
        <header className="dashboard-heading">
          <h1>Дашборд</h1>
        </header>
        {stats.isError ? (
          <RequestError
            error={stats.error}
            retry={() => void stats.refetch()}
          />
        ) : stats.data ? (
          <DashboardBody data={stats.data} user={user} />
        ) : (
          <RequestLoading label="Загрузка данных реестра…" />
        )}
      </div>
    </section>
  );
}
