import { useMutation, useQuery } from "@tanstack/react-query";
import {
  App,
  Button,
  Checkbox,
  Input,
  Modal,
  Pagination,
  Result,
  Segmented,
  Space,
  Tag,
} from "antd";
import {
  ArrowDown,
  ArrowUp,
  Download,
  Link2,
  ListFilter,
  Plus,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { SessionUser } from "../auth/api";
import { accessKey, can } from "../auth/session";
import { request } from "../../shared/api/http";
import { RequestError, RequestLoading } from "../../shared/ui/RequestState";
import { downloadBlob, listPoints, type Point } from "./api";
import {
  connectionColors,
  connectionLabels,
  facets,
  matches,
  presets,
  searchPoints,
  verificationLabels,
} from "./filters";
import { PointCard } from "./PointCard";
import { AssignmentForm, PlanForm, PointForm } from "./PointForms";
import { RegistryMap } from "./RegistryMap";
import { ImportDialog, RegistryCheck } from "./RegistryTools";
import {
  AccountingAdd,
  DuplicatesDialog,
  GroupsDialog,
} from "./RegistryManagement";
import { LiveMapsDialog, PlansDialog } from "./RegistryPlans";
import "./registry.css";

const modes = ["Список", "Оба", "Карта"] as const;
const technicalColumns = [
  ["id", "АПК"],
  ["address", "Адрес / дорога"],
  ["category_name", "Тип"],
  ["connection", "Связь"],
  ["status", "Состояние"],
  ["fault_reason", "Причина"],
  ["verification_valid_until", "Поверка до"],
  ["inventory_number", "Инв. №"],
  ["sim_number", "SIM"],
] as const;
const accountingColumns = [
  ["id", "АПК"],
  ["address", "Адрес"],
  ["accounting_name", "Наименование в учёте"],
  ["inventory_number", "Инв. № АПК"],
  ["accounting_inventory", "Инв. № в учёте"],
] as const;
const collator = new Intl.Collator("ru", {
  numeric: true,
  sensitivity: "base",
});

function csvCell(value: unknown) {
  let text = String(value ?? "");
  if (/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function RegistryPage({ user }: { user: SessionUser }) {
  const { message } = App.useApp();
  const scope = accessKey(user)!;
  const accounting = user.role === "accounting";
  const canList = accounting
    ? can(user, "accounting.view")
    : can(user, "points.view");
  const canCheck = !accounting && can(user, "check.use");
  const canEdit = !accounting && can(user, "points.edit");
  const canExport = accounting ? canList : can(user, "points.export");
  const canPlan = !accounting && can(user, "plans.edit", "calendar.edit");
  const [params, setParams] = useSearchParams();
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [selected, setSelected] = useState<string[]>([]);
  const [dialog, setDialog] = useState<
    | "new"
    | "plan"
    | "assign"
    | "import"
    | "groups"
    | "duplicates"
    | "accounting"
    | "plans"
    | "maps"
    | null
  >(null);
  const [focus, setFocus] = useState<string>();
  const currentPoint = params.get("point");
  const query = params.get("q") || "";
  const check = canCheck && (!canList || params.get("tab") === "check");
  const mode =
    params.get("view") === "0"
      ? 0
      : params.get("view") === "2"
        ? 2
        : accounting && !params.has("view")
          ? 0
          : 1;
  const pageSize = 25;
  const columns = accounting ? accountingColumns : technicalColumns;
  const sort =
    columns.map(([id]) => id).find((key) => key === params.get("sort")) || "id";
  const descending = params.get("dir") === "desc";
  const list = useQuery({
    queryKey: ["apk", scope, "list"],
    enabled: canList && !check,
    refetchInterval: currentPoint ? false : 20_000,
    queryFn: ({ signal }) => listPoints(accounting, signal),
  });
  const source = useMemo(
    () => searchPoints(list.data || [], query),
    [list.data, query],
  );
  const filtered = source.filter(
    (point) => accounting || matches(point, params),
  );
  const sorted = [...filtered].sort(
    (a, b) =>
      (collator.compare(a[sort] || "", b[sort] || "") ||
        collator.compare(a.id, b.id)) * (descending ? -1 : 1),
  );
  const page = Math.max(
    1,
    Math.min(
      Math.ceil(sorted.length / pageSize) || 1,
      Math.floor(Number(params.get("page")) || 1),
    ),
  );
  const visible = sorted.slice((page - 1) * pageSize, page * pageSize);
  const matchingIds = new Set(filtered.map((p) => p.id));
  const selectedIds = selected.filter((id) => matchingIds.has(id));
  const active = facets.flatMap((facet) =>
    params
      .getAll(facet.key)
      .map((value) => ({ key: facet.key, label: facet.label, value })),
  );
  if (params.get("invNumber"))
    active.push({
      key: "invNumber",
      label: "Инв. №",
      value: params.get("invNumber")!,
    });
  const counts = facets.map((facet) => {
    const values = new Map((facet.options || []).map((value) => [value, 0]));
    for (const point of source) {
      for (const value of facet.values(point)) {
        values.set(
          value,
          (values.get(value) || 0) + Number(matches(point, params, facet.key)),
        );
      }
    }
    const chosen = params.getAll(facet.key);
    chosen.forEach((value) => {
      if (!values.has(value)) values.set(value, 0);
    });
    return {
      ...facet,
      options: [...values.entries()].sort(
        (a, b) => b[1] - a[1] || collator.compare(a[0], b[0]),
      ),
      chosen,
    };
  });

  function update(updateParams: (p: URLSearchParams) => void, replace = false) {
    const next = new URLSearchParams(params);
    updateParams(next);
    setParams(next, { replace });
  }
  const clean = (p: URLSearchParams) => {
    for (const key of ["q", "page", "invNumber", ...facets.map((f) => f.key)])
      p.delete(key);
  };
  function toggle(key: string, value: string) {
    update((p) => {
      const current = p.getAll(key);
      p.delete(key);
      for (const entry of current.includes(value)
        ? current.filter((entry) => entry !== value)
        : [...current, value])
        p.append(key, entry);
      p.delete("page");
    });
  }
  const openPoint = (id: string) => update((p) => p.set("point", id));
  const closePoint = () => update((p) => p.delete("point"), true);
  const yandexExport = useMutation({
    mutationFn: async () => {
      downloadBlob(
        await request<Blob>("/api/excel/yandex-points", {
          method: "POST",
          responseType: "blob",
          body: {
            point_ids: selectedIds.length
              ? selectedIds
              : sorted.map((p) => p.id),
          },
        }),
        "reestr-apk-yandex.xlsx",
      );
    },
  });
  const exportSelection = useMutation({
    mutationFn: async () => {
      const items = selectedIds.length
        ? sorted.filter((p) => selectedIds.includes(p.id))
        : sorted;
      if (accounting) {
        downloadBlob(
          await request<Blob>("/api/accounting/export", {
            method: "POST",
            responseType: "blob",
            body: { point_ids: items.map((p) => p.id) },
          }),
          "reestr-apk-accounting.xlsx",
        );
      } else {
        const headers = [
          ...columns.map(([, title]) => title),
          "МО",
          "Дорога",
          "Питание",
        ];
        const rows = items.map((p) => [
          ...columns.map(([key]) =>
            key === "connection"
              ? connectionLabels[p.connection || "unknown"]
              : p[key],
          ),
          p.municipality,
          p.road,
          p.power_source,
        ]);
        downloadBlob(
          new Blob(
            [
              "\uFEFF",
              [headers, ...rows]
                .map((row) => row.map(csvCell).join(";"))
                .join("\r\n"),
            ],
            { type: "text/csv;charset=utf-8" },
          ),
          "reestr-apk.csv",
        );
      }
    },
  });

  if (!canList && !canCheck)
    return (
      <Result
        status="403"
        title="Нет доступа к реестру АПК"
        extra={
          can(user, "accounting.view") && (
            <Button href="/accounting">Открыть бухгалтерский учёт</Button>
          )
        }
      />
    );

  return (
    <section className="apk-shell">
      <div className="apk-wrap">
        <header className="apk-heading">
          <div>
            <h1>ЦОДД · единый реестр АПК</h1>
            <p>
              {accounting
                ? "Бухгалтерский реестр · ГКУ КК «ЦОДД»"
                : "список и карта в одном разделе · фильтры применяются к обоим · ГКУ КК «ЦОДД»"}
            </p>
          </div>
          <Space wrap>
            {!check &&
              (canEdit || (accounting && can(user, "accounting.edit"))) && (
                <Button
                  type="primary"
                  icon={<Plus size={14} />}
                  onClick={() => setDialog(accounting ? "accounting" : "new")}
                >
                  АПК
                </Button>
              )}
            <Button
              href="/apk"
              title="Открыть действующую страницу с управлением подгруппами, планом и живыми картами"
            >
              Действующий реестр
            </Button>
          </Space>
        </header>
        {canList && canCheck && (
          <Space className="apk-tabs">
            <Button
              type={check ? "default" : "primary"}
              onClick={() => update((p) => p.delete("tab"))}
            >
              Справочник АПК
            </Button>
            <Button
              type={check ? "primary" : "default"}
              onClick={() => update((p) => p.set("tab", "check"))}
            >
              Проверка
            </Button>
          </Space>
        )}
        {check ? (
          <RegistryCheck scope={scope} open={canList ? openPoint : undefined} />
        ) : (
          <>
            <div className="apk-toolbar">
              <Segmented
                options={[...modes]}
                value={modes[mode]}
                onChange={(value) => {
                  setFocus(undefined);
                  update((p) => p.set("view", String(modes.indexOf(value))));
                }}
              />
              <Input
                allowClear
                value={query}
                className="apk-search"
                aria-label="Поиск АПК"
                placeholder="Поиск: номер, адрес, дорога, инв. №, SIM…"
                onChange={(event) =>
                  update((p) => {
                    event.target.value
                      ? p.set("q", event.target.value)
                      : p.delete("q");
                    p.delete("page");
                  }, true)
                }
              />
              <Button
                icon={<Link2 size={14} />}
                onClick={async () => {
                  const url = new URL(location.href);
                  url.searchParams.delete("point");
                  try {
                    await navigator.clipboard.writeText(url.href);
                    void message.success("Ссылка скопирована");
                  } catch {
                    Modal.info({
                      title: "Ссылка с фильтрами",
                      content: (
                        <Input
                          readOnly
                          value={url.href}
                          onFocus={(e) => e.target.select()}
                        />
                      ),
                    });
                  }
                }}
              >
                Копировать ссылку с фильтрами
              </Button>
              {canExport && (
                <Button
                  icon={<Download size={14} />}
                  loading={exportSelection.isPending}
                  disabled={!sorted.length}
                  onClick={() => exportSelection.mutate()}
                >
                  Экспорт выборки
                </Button>
              )}
              {!accounting && (
                <Button
                  icon={<ListFilter size={14} />}
                  aria-expanded={filtersOpen}
                  onClick={() => setFiltersOpen(!filtersOpen)}
                >
                  Фильтры {active.length || ""}
                </Button>
              )}
            </div>
            {exportSelection.isError && (
              <RequestError error={exportSelection.error} />
            )}
            {yandexExport.isError && (
              <RequestError error={yandexExport.error} />
            )}
            {!accounting && filtersOpen && (
              <section className="apk-panel apk-filter">
                <header>
                  <h2>
                    Фильтры · счётчики пересчитываются с учётом остальных
                    выбранных фильтров
                  </h2>
                  <Button size="small" onClick={() => setFiltersOpen(false)}>
                    Свернуть
                  </Button>
                </header>
                <div className="apk-presets">
                  <span>Готовые наборы:</span>
                  {presets.map((preset) => (
                    <button
                      key={preset.label}
                      onClick={() =>
                        update((p) => {
                          clean(p);
                          for (const [key, values] of Object.entries(
                            preset.filters,
                          ))
                            values.forEach((value) => p.append(key, value));
                        })
                      }
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <div className="apk-facets">
                  {counts.map((facet) => (
                    <section key={facet.key} className="apk-facet">
                      <h3>{facet.label}</h3>
                      <div>
                        {facet.options.length ? (
                          facet.options.map(([value, count]) => (
                            <button
                              key={value}
                              className={
                                facet.chosen.includes(value)
                                  ? "is-selected"
                                  : ""
                              }
                              disabled={!count && !facet.chosen.includes(value)}
                              aria-pressed={facet.chosen.includes(value)}
                              onClick={() => toggle(facet.key, value)}
                            >
                              <span>{value}</span>
                              <small>{count}</small>
                            </button>
                          ))
                        ) : (
                          <span className="apk-note">Нет данных</span>
                        )}
                      </div>
                    </section>
                  ))}
                </div>
                <p className="apk-note apk-filter-note">
                  Варианты внутри группы объединяются по «или», а разные группы
                  — по «и».
                </p>
              </section>
            )}
            {(query || (!accounting && active.length > 0)) && (
              <div className="apk-chips">
                {query && (
                  <Tag
                    closable
                    onClose={() =>
                      update((p) => {
                        p.delete("q");
                        p.delete("page");
                      })
                    }
                  >
                    Поиск: {query}
                  </Tag>
                )}
                {!accounting &&
                  active.map(({ key, label, value }) => (
                    <Tag
                      key={`${key}:${value}`}
                      closable
                      onClose={() => toggle(key, value)}
                    >
                      <strong>{label}:</strong> {value}
                    </Tag>
                  ))}
                <Button size="small" onClick={() => update(clean)}>
                  Сбросить всё
                </Button>
              </div>
            )}
            <Space wrap className="apk-operations">
              {!accounting && (
                <>
                  <Button size="small" onClick={() => setDialog("plans")}>
                    План выездов
                  </Button>
                  <Button size="small" onClick={() => setDialog("maps")}>
                    Живые карты
                  </Button>
                </>
              )}
              {!accounting && can(user, "calendar.print", "maps.manage") && (
                <Button
                  size="small"
                  disabled={!sorted.length}
                  loading={yandexExport.isPending}
                  onClick={() => yandexExport.mutate()}
                >
                  Excel для Яндекс.Карт
                </Button>
              )}
              {can(user, "points.import") && !accounting && (
                <Button size="small" onClick={() => setDialog("import")}>
                  Импорт Excel
                </Button>
              )}
              {canEdit && (
                <>
                  <Button size="small" onClick={() => setDialog("groups")}>
                    Подгруппы
                  </Button>
                  <Button size="small" onClick={() => setDialog("duplicates")}>
                    Объединить дубли
                  </Button>
                </>
              )}
              {!!selectedIds.length && (
                <>
                  <span>Выбрано: {selectedIds.length}</span>
                  <Button size="small" onClick={() => setSelected([])}>
                    Снять выбор
                  </Button>
                  {canPlan && (
                    <Button size="small" onClick={() => setDialog("plan")}>
                      В план
                    </Button>
                  )}
                  {!accounting && can(user, "calendar.edit") && (
                    <Button size="small" onClick={() => setDialog("assign")}>
                      В бригаду
                    </Button>
                  )}
                </>
              )}
            </Space>
            {list.isPending ? (
              <RequestLoading label="Загрузка реестра АПК…" />
            ) : list.isError ? (
              <RequestError
                error={list.error}
                retry={() => void list.refetch()}
              />
            ) : (
              <div
                className={`apk-results-grid ${mode === 1 ? "is-both" : ""}`}
              >
                {mode !== 2 && (
                  <section className="apk-panel apk-results">
                    <header className="apk-card-head">
                      <h2>Список</h2>
                      <span>
                        {sorted.length} из {list.data.length}
                      </span>
                    </header>
                    <div className="apk-table-scroll">
                      <table className="apk-table">
                        <thead>
                          <tr>
                            <th>
                              <Checkbox
                                aria-label="Выбрать страницу"
                                checked={
                                  Boolean(visible.length) &&
                                  visible.every((p) => selected.includes(p.id))
                                }
                                indeterminate={
                                  visible.some((p) =>
                                    selected.includes(p.id),
                                  ) &&
                                  !visible.every((p) => selected.includes(p.id))
                                }
                                onChange={(event) =>
                                  setSelected((current) =>
                                    event.target.checked
                                      ? [
                                          ...new Set([
                                            ...current,
                                            ...visible.map((p) => p.id),
                                          ]),
                                        ]
                                      : current.filter(
                                          (id) =>
                                            !visible.some((p) => p.id === id),
                                        ),
                                  )
                                }
                              />
                            </th>
                            {columns.map(([key, title]) => (
                              <th
                                key={key}
                                aria-sort={
                                  sort === key
                                    ? descending
                                      ? "descending"
                                      : "ascending"
                                    : "none"
                                }
                              >
                                <button
                                  onClick={() =>
                                    update((p) => {
                                      p.set("sort", key);
                                      p.set(
                                        "dir",
                                        key === sort && !descending
                                          ? "desc"
                                          : "asc",
                                      );
                                      p.delete("page");
                                    })
                                  }
                                >
                                  {title}
                                  {sort === key &&
                                    (descending ? (
                                      <ArrowDown size={11} />
                                    ) : (
                                      <ArrowUp size={11} />
                                    ))}
                                </button>
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {visible.map((p) => (
                            <tr key={p.id} onClick={() => openPoint(p.id)}>
                              <td onClick={(event) => event.stopPropagation()}>
                                <Checkbox
                                  aria-label={`Выбрать ${p.id}`}
                                  checked={selected.includes(p.id)}
                                  onChange={(event) =>
                                    setSelected((current) =>
                                      event.target.checked
                                        ? [...current, p.id]
                                        : current.filter((id) => id !== p.id),
                                    )
                                  }
                                />
                              </td>
                              {columns.map(([key]) => (
                                <td key={key}>
                                  {key === "id" ? (
                                    <button
                                      className="apk-point-link"
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        openPoint(p.id);
                                      }}
                                    >
                                      {p.id}
                                    </button>
                                  ) : key === "address" ? (
                                    <>
                                      {p.address || "—"}
                                      {p.road && (
                                        <small>
                                          {[
                                            p.road,
                                            p.kilometer && `${p.kilometer} км`,
                                            p.municipality,
                                          ]
                                            .filter(Boolean)
                                            .join(" · ")}
                                        </small>
                                      )}
                                    </>
                                  ) : key === "connection" ? (
                                    <>
                                      <i
                                        style={{
                                          background:
                                            connectionColors[
                                              p.connection || "unknown"
                                            ],
                                        }}
                                      />
                                      {
                                        connectionLabels[
                                          p.connection || "unknown"
                                        ]
                                      }
                                    </>
                                  ) : key === "verification_valid_until" ? (
                                    <>
                                      {p[key] || "—"}
                                      {p.verification &&
                                        p.verification !== "missing" && (
                                          <small
                                            className={`apk-verification ${p.verification}`}
                                          >
                                            {verificationLabels[p.verification]}
                                          </small>
                                        )}
                                    </>
                                  ) : key === "sim_number" ? (
                                    <>
                                      {p[key] || "—"}
                                      {p.sim_status && (
                                        <small>{p.sim_status}</small>
                                      )}
                                    </>
                                  ) : (
                                    p[key] || "—"
                                  )}
                                </td>
                              ))}
                            </tr>
                          ))}
                          {!visible.length && (
                            <tr>
                              <td colSpan={columns.length + 1}>
                                Комплексы не найдены
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                    <footer className="apk-count">
                      Показано {visible.length} из {sorted.length}
                      {sorted.length > pageSize && (
                        <Pagination
                          size="small"
                          current={page}
                          pageSize={pageSize}
                          total={sorted.length}
                          showSizeChanger={false}
                          onChange={(value) =>
                            update((p) => p.set("page", String(value)))
                          }
                        />
                      )}
                    </footer>
                  </section>
                )}
                {mode !== 0 && (
                  <RegistryMap
                    points={filtered}
                    focus={focus}
                    open={(p) => openPoint(p.id)}
                  />
                )}
              </div>
            )}
          </>
        )}
        {currentPoint && canList && (
          <PointCard
            key={currentPoint}
            id={currentPoint}
            summary={list.data?.find((p) => p.id === currentPoint)}
            scope={scope}
            user={user}
            close={closePoint}
            openPoint={openPoint}
            onMap={(point) => {
              setFocus(point.id);
              update((p) => {
                if (!filtered.some((item) => item.id === point.id)) clean(p);
                p.delete("point");
                p.delete("tab");
                p.set("view", "2");
              });
            }}
          />
        )}
        {dialog === "import" && (
          <ImportDialog scope={scope} close={() => setDialog(null)} />
        )}
        {dialog === "groups" && (
          <GroupsDialog
            scope={scope}
            selected={selectedIds}
            close={() => setDialog(null)}
          />
        )}
        {dialog === "duplicates" && (
          <DuplicatesDialog scope={scope} close={() => setDialog(null)} />
        )}
        {dialog === "accounting" && (
          <AccountingAdd
            scope={scope}
            close={() => setDialog(null)}
            done={(id) => {
              setDialog(null);
              openPoint(id);
            }}
          />
        )}
        {dialog === "plans" && (
          <PlansDialog
            scope={scope}
            writable={canPlan}
            close={() => setDialog(null)}
            open={openPoint}
          />
        )}
        {dialog === "maps" && (
          <LiveMapsDialog
            scope={scope}
            writable={can(user, "maps.manage")}
            pointIds={selectedIds}
            points={list.data || []}
            close={() => setDialog(null)}
          />
        )}
        <Modal
          open={dialog === "new" || dialog === "plan" || dialog === "assign"}
          destroyOnHidden
          rootClassName="apk-modal"
          width={dialog === "new" ? 1000 : 780}
          title={
            dialog === "new"
              ? "Добавление АПК"
              : dialog === "assign"
                ? "Назначить бригаде"
                : "Добавить в план выездов"
          }
          footer={null}
          onCancel={() => setDialog(null)}
        >
          {dialog === "new" && (
            <PointForm
              user={user}
              scope={scope}
              done={(point) => {
                setDialog(null);
                openPoint(point.id);
              }}
              cancel={() => setDialog(null)}
            />
          )}
          {dialog === "plan" && (
            <PlanForm
              ids={selectedIds}
              scope={scope}
              done={() => {
                setDialog(null);
                void message.success("Добавлено в план выездов");
              }}
              cancel={() => setDialog(null)}
            />
          )}
          {dialog === "assign" && (
            <AssignmentForm
              ids={selectedIds}
              scope={scope}
              done={() => setDialog(null)}
              cancel={() => setDialog(null)}
            />
          )}
        </Modal>
      </div>
    </section>
  );
}
