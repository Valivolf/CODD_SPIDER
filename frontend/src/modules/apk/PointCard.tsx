import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { App, Button, Form, Input, Modal, Popconfirm, Space, Tag } from "antd";
import { Copy, Eye, EyeOff, MapPin } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { canViewSimRegistry, canViewVerificationRegistry } from "../../app/navigation";
import type { SessionUser } from "../auth/api";
import { can } from "../auth/session";
import { invalidateSimData } from "../sim/api";
import { invalidateVerificationData, verificationKey } from "../verification/api";
import { request } from "../../shared/api/http";
import { RequestError, RequestLoading } from "../../shared/ui/RequestState";
import {
  escId,
  hasCoordinates,
  objectParam,
  pointApi,
  yandexUrl,
  type DetailField,
  type Point,
  type PointCardData,
} from "./api";
import {
  connectionColors,
  connectionLabels,
  verificationLabels,
} from "./filters";
import { Block, PlanForm, PointForm, SimForm } from "./PointForms";
import { Files, Photos } from "./Attachments";
import { InventoryForm } from "./InventoryForm";
import { refreshAccounting, usePointInventory } from "../accounting/api";
import { reportLink } from "../visits/api";

const dateText = (date?: string) =>
  date ? date.slice(0, 10).split("-").reverse().join(".") : undefined;
export function Values({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="apk-values">
      {rows.map(([name, value], i) => (
        <div key={i}>
          <dt>{name}</dt>
          <dd>{value == null || value === "" ? "—" : value}</dd>
        </div>
      ))}
    </dl>
  );
}

function DetailFields({
  id,
  scope,
  fields,
  user,
}: {
  id: string;
  scope: string;
  fields: DetailField[];
  user: SessionUser;
}) {
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const editable = fields.filter((f) =>
    f.accounting_only
      ? ["admin", "accounting"].includes(user.role) &&
        can(user, "accounting.edit")
      : user.role !== "accounting" && can(user, "points.edit"),
  );
  const save = useMutation({
    mutationFn: (values: Record<string, string>) =>
      request(`/api/point-category-fields/point/${escId(id)}`, {
        method: "PUT",
        body: { values, expected_revision: fields[0]?.accounting_revision },
      }),
    onSuccess: async () => {
      await Promise.all([invalidateVerificationData(client, scope), refreshAccounting(client, scope)]);
      setEditing(false);
    },
  });
  return (
    <Block title="Учётные и дополнительные поля">
      {fields.length ? (
        <Values rows={fields.map((field) => [field.name, field.value])} />
      ) : (
        <p className="apk-note">Дополнительные поля не настроены.</p>
      )}
      {!!editable.length && (
        <Button
          size="small"
          onClick={() => {
            save.reset();
            setEditing(true);
          }}
        >
          Редактировать поля
        </Button>
      )}
      <Modal
        rootClassName="apk-modal"
        open={editing}
        title="Учётные и дополнительные поля"
        footer={null}
        onCancel={() => {
          if (!save.isPending) setEditing(false);
        }}
        destroyOnHidden
      >
        <Form
          layout="vertical"
          size="small"
          initialValues={Object.fromEntries(
            editable.map((f) => [f.id, f.value]),
          )}
          onFinish={(values) => save.mutate(values)}
        >
          {save.isError && <RequestError error={save.error} />}
          {editable.map((field) => (
            <Form.Item
              key={field.id}
              name={String(field.id)}
              label={field.name}
            >
              <Input type={field.field_type === "date" ? "date" : "text"} />
            </Form.Item>
          ))}
          <Button type="primary" htmlType="submit" loading={save.isPending}>
            Сохранить поля
          </Button>
        </Form>
      </Modal>
    </Block>
  );
}

type Visit = {
  task_id: string;
  created_at: string;
  created_by?: string;
  visit_type: string;
  result_status: string;
  outcome?: string;
  comment?: string;
};
type Equipment = {
  equipment: {
    id: number;
    model_name: string;
    serial_number: string;
    status: string;
  }[];
  history: {
    id: number;
    event_date?: string;
    ts: string;
    model_name?: string;
    serial_number?: string;
    action_type: string;
    person_name?: string;
  }[];
};

export function PointCard({
  id,
  summary,
  scope,
  user,
  close,
  openPoint,
  onMap,
}: {
  id: string;
  summary?: Point;
  scope: string;
  user: SessionUser;
  close: () => void;
  openPoint: (id: string) => void;
  onMap: (point: Point) => void;
}) {
  const client = useQueryClient();
  const { message } = App.useApp();
  const account = user.role === "accounting";
  const edit = !account && can(user, "points.edit");
  const canRequest = !account && can(user, "notifications.view") && can(user, "plans.edit", "calendar.edit");
  const requestUrl = `/requests?new=1&point=${encodeURIComponent(id)}`;
  const canPlan = !account && can(user, "plans.edit", "calendar.edit");
  const [mode, setMode] = useState<"view" | "edit" | "plan">("view");
  const [password, setPassword] = useState(false);
  const [inventory, setInventory] = useState(false);
  const pointInventory = usePointInventory(scope, id, can(user, "accounting.view"));
  const [simForm, setSimForm] = useState<"replace" | "fix" | null>(null);
  const fetchDetail = <T,>(
    kind: string,
    url: `/api/${string}`,
    enabled = true,
  ) => ({
    queryKey: ["apk", scope, kind, id],
    enabled,
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      request<T>(url, { signal }),
  });
  const info = useQuery(
    fetchDetail<Point>(
      "point",
      account ? `/api/accounting/point?${objectParam(id)}` : pointApi(id),
    ),
  );
  const card = useQuery(
    fetchDetail<PointCardData>("card", `/api/point-card?${objectParam(id)}`),
  );
  const fields = useQuery(
    fetchDetail<DetailField[]>(
      "fields",
      `/api/point-category-fields/point/${escId(id)}`,
    ),
  );
  const sims = useQuery(
    fetchDetail<{ linked: { id: string; address: string }[] }>(
      "sim-links",
      `${pointApi(id)}/sim-links`,
      !account,
    ),
  );
  const visits = useQuery(
    fetchDetail<Visit[]>(
      "visits",
      `/api/task-visit-reports/by-point/${escId(id)}`,
      !account &&
        can(
          user,
          "reports.view",
          "monitoring.view",
          "calendar.view",
          "notifications.view",
        ),
    ),
  );
  const equipment = useQuery(
    fetchDetail<Equipment>(
      "equipment",
      `/api/equipment/points/${escId(id)}`,
      !account && can(user, "equipment.view", "warehouse.view"),
    ),
  );
  const remove = useMutation({
    mutationFn: () => request(pointApi(id), { method: "DELETE" }),
    onSuccess: async () => {
      await Promise.all([invalidateSimData(client, scope), client.invalidateQueries({ queryKey: verificationKey(scope) })]);
      close();
    },
  });
  const probe = useMutation({
    mutationFn: (kind: "ping" | "check-port") =>
      request<{ ok: boolean; error?: string; reason?: string }>(
        `${pointApi(id)}/${kind}`,
      ),
    onSuccess: () => client.invalidateQueries({ queryKey: ["apk", scope] }),
  });
  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      void message.success("Скопировано");
    } catch {
      void message.error("Копирование недоступно в браузере");
    }
  };
  const value = info.data;
  const point = value && {
    ...summary,
    ...value,
    health_checked_at: value.health_checked_at ?? summary?.health_checked_at,
    port_down_since: value.port_down_since ?? summary?.port_down_since,
  };
  const fieldValue = (pattern: RegExp) =>
    fields.data?.find((field) => pattern.test(field.name) && field.value)
      ?.value;
  const metrologyValue = (pattern: RegExp) => {
    const matches = fields.data?.filter((field) => !field.accounting_only && field.value && pattern.test(field.name.trim()));
    return matches?.find((field) => field.category_id != null)?.value || matches?.[0]?.value;
  };
  const link =
    point?.connection || (point?.status === "Работает" ? "online" : "unknown");
  const coordinate = point && hasCoordinates(point);
  const canEditAccounting = account && can(user, "accounting.edit");
  const modalTitle =
    mode === "edit" ? (
      `Редактирование · АПК ${id}`
    ) : mode === "plan" ? (
      `План выездов · АПК ${id}`
    ) : (
      <>
        {`АПК ${id}`}{" "}
        {point?.status && (
          <Tag color={connectionColors[link]}>{point.status}</Tag>
        )}
      </>
    );

  return (
    <Modal
      rootClassName="apk-modal"
      open
      title={modalTitle}
      width={1000}
      footer={null}
      onCancel={() => (mode === "view" ? close() : setMode("view"))}
    >
      {info.isPending ? (
        <RequestLoading />
      ) : info.isError ? (
        <RequestError error={info.error} retry={() => void info.refetch()} />
      ) : (
        point && (
          <>
            <p className="apk-note">
              {[point.address, point.road, point.municipality]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {mode === "edit" ? (
              <PointForm
                point={value}
                scope={scope}
                user={user}
                done={(saved) => {
                  setMode("view");
                  if (saved.id !== id) openPoint(saved.id);
                }}
                cancel={() => setMode("view")}
              />
            ) : mode === "plan" ? (
              <PlanForm
                ids={[id]}
                point={point}
                scope={scope}
                done={() => {
                  setMode("view");
                  void message.success("Добавлено в план выездов");
                }}
                cancel={() => setMode("view")}
              />
            ) : (
              <>
                <Space wrap className="apk-card-buttons">
                  {canRequest && <Link className="ant-btn ant-btn-primary" to={requestUrl}>Создать заявку</Link>}
                  {canPlan && (
                    <Button onClick={() => setMode("plan")}>В план выездов</Button>
                  )}
                  {!account && can(user, "calendar.view") && <Link to={`/calendar?point=${encodeURIComponent(id)}&view=list`}>Задания в календаре</Link>}
                  {edit && (
                    <Button type="primary" onClick={() => setMode("edit")}>
                      Редактировать
                    </Button>
                  )}
                  {coordinate && (
                    <>
                      <Button
                        icon={<MapPin size={14} />}
                        onClick={() => onMap(point)}
                      >
                        Показать на карте
                      </Button>
                      <Button
                        href={yandexUrl(point)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Яндекс Карты
                      </Button>
                    </>
                  )}
                  {edit && (
                    <Popconfirm
                      title="Удалить комплекс?"
                      description={id}
                      onConfirm={() => remove.mutateAsync()}
                    >
                      <Button danger loading={remove.isPending}>
                        Удалить
                      </Button>
                    </Popconfirm>
                  )}
                </Space>
                {remove.isError && <RequestError error={remove.error} />}
                <div className="apk-card-grid">
                  <div>
                    <Block title="Основное">
                      <Values
                        rows={[
                          ["Номер", <strong>{id}</strong>],
                          ["Адрес", point.address],
                          ...(!account
                            ? ([
                                [
                                  "Автодорога / км",
                                  [point.road, point.kilometer]
                                    .filter(Boolean)
                                    .join(" / "),
                                ],
                                [
                                  "Муниципальное образование",
                                  point.municipality,
                                ],
                                ["Статус", point.status],
                                ["Категория", point.category_name],
                                ["Питание", point.power_source],
                                [
                                  "Заводской номер",
                                  point.factory_number ||
                                    fieldValue(/^заводской номер$/i),
                                ],
                                ["Полосы контроля", fieldValue(/полос/i)],
                                ["Тип фиксации", fieldValue(/тип фиксации/i)],
                                ["Опора", fieldValue(/^опора$/i)],
                              ] as [string, ReactNode][])
                            : []),
                          [
                            "Координаты",
                            coordinate && (
                              <Space size={4}>
                                {point.lat}, {point.lon}
                                <Button
                                  size="small"
                                  aria-label="Скопировать координаты"
                                  icon={<Copy size={12} />}
                                  onClick={() =>
                                    void copy(`${point.lat}, ${point.lon}`)
                                  }
                                />
                              </Space>
                            ),
                          ],
                          [
                            "Инвентарный №",
                            (point.accounting_inventory ||
                              point.inventory_number) && (
                              <Space size={4}>
                                {point.accounting_inventory ||
                                  point.inventory_number}
                                <Button
                                  size="small"
                                  aria-label="Скопировать инвентарный номер"
                                  icon={<Copy size={12} />}
                                  onClick={() =>
                                    void copy(
                                      point.accounting_inventory ||
                                        point.inventory_number,
                                    )
                                  }
                                />
                              </Space>
                            ),
                          ],
                          ...(!account
                            ? ([
                                ["Номер SIM", point.sim_number],
                                [
                                  "Сертификат поверки до",
                                  dateText(point.verification_valid_until),
                                ],
                              ] as [string, ReactNode][])
                            : []),
                        ]}
                      />
                    </Block>
                    {!account && (
                      <Block title="Неисправность и описание">
                        <Values
                          rows={[
                            ["Описание", point.description],
                            ["Почему не работает", point.fault_reason],
                            ["Что нужно для восстановления", point.fault_need],
                            [
                              "Источник",
                              [dateText(point.fault_at), point.fault_by]
                                .filter(Boolean)
                                .join(" · "),
                            ],
                            ["Примечание", point.notes],
                          ]}
                        />
                      </Block>
                    )}
                    {!account &&
                      can(user, "points.network", "points.secrets") && (
                        <Block title="Доступ к устройству">
                          <Values
                            rows={[
                              ...(can(user, "points.network")
                                ? ([
                                    ["IP-адрес", point.ip_address],
                                    ["Порт", point.port],
                                  ] as [string, ReactNode][])
                                : []),
                              ...(can(user, "points.secrets")
                                ? ([
                                    ["Логин", point.login],
                                    [
                                      "Пароль",
                                      point.password && (
                                        <Space size={4}>
                                          {password
                                            ? point.password
                                            : "••••••••"}{" "}
                                          <Button
                                            size="small"
                                            aria-label={
                                              password
                                                ? "Скрыть пароль"
                                                : "Показать пароль"
                                            }
                                            icon={
                                              password ? (
                                                <EyeOff size={12} />
                                              ) : (
                                                <Eye size={12} />
                                              )
                                            }
                                            onClick={() =>
                                              setPassword(!password)
                                            }
                                          />
                                          <Button
                                            size="small"
                                            aria-label="Скопировать пароль"
                                            icon={<Copy size={12} />}
                                            onClick={() =>
                                              void copy(point.password!)
                                            }
                                          />
                                        </Space>
                                      ),
                                    ],
                                  ] as [string, ReactNode][])
                                : []),
                            ]}
                          />
                          {can(user, "points.network") && (
                            <Space wrap>
                              <Button
                                size="small"
                                loading={probe.isPending}
                                disabled={!point.ip_address}
                                onClick={() => probe.mutate("ping")}
                              >
                                Пинг
                              </Button>
                              <Button
                                size="small"
                                loading={probe.isPending}
                                disabled={!point.ip_address || !point.port}
                                onClick={() => probe.mutate("check-port")}
                              >
                                Проверить порт
                              </Button>
                            </Space>
                          )}
                          {probe.isError && (
                            <RequestError error={probe.error} />
                          )}
                          {probe.data && (
                            <p role="status">
                              {probe.data.ok
                                ? "Устройство ответило"
                                : probe.data.error ||
                                  probe.data.reason ||
                                  "Нет ответа"}
                            </p>
                          )}
                        </Block>
                      )}
                    {fields.isError ? (
                      <RequestError error={fields.error} />
                    ) : (
                      fields.data && (
                        <DetailFields
                          id={id}
                          scope={scope}
                          fields={fields.data}
                          user={user}
                        />
                      )
                    )}
                    {can(user, "accounting.view") && (
                      <Block title="Инвентарная карточка">
                        {pointInventory.isError && <RequestError error={pointInventory.error} />}
                        {pointInventory.data?.filled && <Values rows={[
                          ["Номер формы 0504031", pointInventory.data.card.card_number],
                          ["Инвентарный номер карточки", pointInventory.data.card.inventory_number],
                          ["Полное наименование", pointInventory.data.card.full_name],
                          ["Балансовая стоимость", pointInventory.data.card.book_value],
                          ["МОЛ", pointInventory.data.card.responsible_person],
                          ["Место нахождения", pointInventory.data.card.location],
                          ["Состояние", pointInventory.data.card.condition],
                        ].filter((entry) => Boolean(entry[1])) as [string, string][]} />}
                        <Button size="small" onClick={() => setInventory(true)}>
                          {pointInventory.data?.filled ? "Открыть форму 0504031" : "Форма 0504031"}
                        </Button>
                      </Block>
                    )}
                  </div>
                  <div>
                    {!account && (
                      <>
                        <Block title="Связь и мониторинг">
                          <Values
                            rows={[
                              ["Состояние связи", connectionLabels[link]],
                              [
                                "Последняя проверка",
                                point.health_checked_at
                                  ?.replace("T", " ")
                                  .slice(0, 16),
                              ],
                              [
                                "Недоступен с",
                                point.port_down_since
                                  ?.replace("T", " ")
                                  .slice(0, 16),
                              ],
                            ]}
                          />
                          <p className="apk-note">
                            API посуточной истории пинга и процента доступности
                            отсутствует.
                          </p>
                        </Block>
                        <Block title="Метрология и поверка">
                          <Values
                            rows={[
                              [
                                "Срок поверки",
                                dateText(point.verification_valid_until),
                              ],
                              [
                                "Состояние",
                                point.verification &&
                                  verificationLabels[point.verification],
                              ],
                              [
                                "Свидетельство №",
                                metrologyValue(
                                  /номер свидетельства|№\s*свидетельства|свидетельство.*№/i,
                                ),
                              ],
                              [
                                "Дата свидетельства",
                                metrologyValue(/дата.*свидетельств/i),
                              ],
                              ["ФГИС «Аршин»", metrologyValue(/аршин/i)],
                            ]}
                          />
                          {canViewVerificationRegistry(user) && (
                            <Link to={`/verifications?point=${encodeURIComponent(id)}`}>Открыть в реестре поверок</Link>
                          )}
                        </Block>
                        <Block title="SIM-карты">
                          <Values
                            rows={[
                              ["Номер", point.sim_number && canViewSimRegistry(user) ? (
                                <Link to={`/sim?serial=${encodeURIComponent(point.sim_number)}`}>{point.sim_number}</Link>
                              ) : point.sim_number],
                              ["Состояние", point.sim_status],
                              [
                                "Комплексы с общей SIM",
                                sims.data?.linked.map((linked) => (
                                  <Button
                                    key={linked.id}
                                    type="link"
                                    size="small"
                                    onClick={() => openPoint(linked.id)}
                                  >
                                    {linked.id}
                                  </Button>
                                )),
                              ],
                            ]}
                          />
                          {sims.isError && <RequestError error={sims.error} />}
                          {can(user, "warehouse.edit", "equipment.move") && (
                            <Space wrap>
                              <Button
                                size="small"
                                onClick={() => setSimForm("replace")}
                              >
                                Заменить SIM
                              </Button>
                              <Button
                                size="small"
                                onClick={() => setSimForm("fix")}
                              >
                                Исправить номер
                              </Button>
                            </Space>
                          )}
                        </Block>
                      </>
                    )}
                    {can(user, "photos.view") && (
                      <Photos
                        id={id}
                        scope={scope}
                        writable={
                          canEditAccounting ||
                          (!account && can(user, "photos.upload"))
                        }
                        removable={!account && can(user, "photos.delete")}
                      />
                    )}
                    {card.isPending ? (
                      <RequestLoading />
                    ) : card.isError ? (
                      <RequestError error={card.error} />
                    ) : (
                      <Files
                        id={id}
                        scope={scope}
                        files={card.data.files}
                        writable={edit || canEditAccounting}
                        removable={edit}
                      />
                    )}
                    {!account &&
                      (card.data?.plan ||
                        Boolean(card.data?.groups?.length)) && (
                        <Block title="План и подгруппы АПК">
                          {card.data?.plan && (
                            <p>
                              {[
                                card.data.plan.group_name,
                                card.data.plan.work_type,
                                card.data.plan.description,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          )}
                          {card.data?.groups?.map((group) => (
                            <p key={group.id}>
                              {[
                                group.name,
                                group.note,
                                group.need,
                                group.work_type,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          ))}
                        </Block>
                      )}
                  </div>
                </div>
                {!account && (
                  <div className="apk-card-grid">
                    {equipment.isEnabled && (
                      <Block title="История узлов (замены со склада)">
                        {equipment.isError && (
                          <RequestError error={equipment.error} />
                        )}
                        {equipment.isPending && <RequestLoading />}
                        {equipment.data?.equipment.map((item) => (
                          <p key={item.id}>
                            {[item.model_name, item.serial_number, item.status]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        ))}
                        {equipment.data && (
                          <History
                            headings={[
                              "Дата",
                              "Событие",
                              "Узел",
                              "S/N",
                              "Монтёр",
                            ]}
                            rows={equipment.data.history.map((item) => [
                              item.event_date || dateText(item.ts),
                              item.action_type,
                              item.model_name,
                              item.serial_number,
                              item.person_name,
                            ])}
                          />
                        )}
                      </Block>
                    )}
                    {visits.isEnabled && (
                      <Block title="История выездов">
                        {visits.isPending ? (
                          <RequestLoading />
                        ) : visits.isError ? (
                          <RequestError error={visits.error} />
                        ) : (
                          <History
                            headings={[
                              "Дата",
                              "Работа",
                              "Исполнитель",
                              "Результат",
                              "Комментарий",
                            ]}
                            rows={visits.data.map((item) => [
                              <Link to={reportLink(item.task_id)}>{dateText(item.created_at)}</Link>,
                              item.visit_type,
                              item.created_by,
                              item.outcome || item.result_status,
                              item.comment,
                            ])}
                          />
                        )}
                        {canRequest && <Link to={requestUrl}>Создать заявку</Link>}
                        {!account && can(user, "notifications.view") && <Link to={`/requests?tab=visits&q=${encodeURIComponent(id)}`}>Журнал выездов</Link>}
                        {canPlan && (
                          <Button size="small" onClick={() => setMode("plan")}>В план выездов</Button>
                        )}
                      </Block>
                    )}
                  </div>
                )}
              </>
            )}
          </>
        )
      )}
      {inventory && (
        <InventoryForm
          id={id}
          scope={scope}
          editable={can(user, "accounting.edit")}
          close={() => setInventory(false)}
        />
      )}
      {simForm && (
        <SimForm
          id={id}
          scope={scope}
          kind={simForm}
          close={() => setSimForm(null)}
        />
      )}
    </Modal>
  );
}

function History({
  headings,
  rows,
}: {
  headings: string[];
  rows: ReactNode[][];
}) {
  if (!rows.length) return <p className="apk-note">Записей пока нет.</p>;
  return (
    <div className="apk-history">
      <table>
        <thead>
          <tr>
            {headings.map((value) => (
              <th key={value}>{value}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((value, j) => (
                <td key={j}>{value || "—"}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
