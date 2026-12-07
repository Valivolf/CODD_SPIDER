import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Checkbox,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Upload,
} from "antd";
import { useState } from "react";
import { request } from "../../shared/api/http";
import { RequestError, RequestLoading } from "../../shared/ui/RequestState";
import { fileBody, type Point } from "./api";
import { AssignmentForm } from "./PointForms";

type Props = { scope: string; close: () => void };
type Plan = {
  id: number;
  point_id: string;
  group_name: string;
  work_type: string;
  description: string;
  priority: boolean;
};
type MapKind = "access" | "access_cert" | "list" | "dropped" | "filter";
type LiveMap = {
  id: number;
  name: string;
  kind: MapKind;
  membership: "fixed" | "dynamic";
  interval_minutes: number;
  params: { certificate?: string };
  url?: string;
  enabled: boolean;
  points_count: number;
  last_error?: string;
  job?: { message?: string };
};
const certificateOptions = [
  { value: "", label: "Любая" },
  { value: "valid", label: "Действует" },
  { value: "expired", label: "Истекла" },
  { value: "missing", label: "Нет поверки" },
  { value: "invalid", label: "Нет или истекла" },
];
const membershipOptions = [
  { value: "fixed", label: "Фиксированный состав" },
  { value: "dynamic", label: "Пересчитывать состав" },
];

export function PlansDialog({
  scope,
  close,
  writable,
  open,
}: Props & { writable: boolean; open: (id: string) => void }) {
  const client = useQueryClient();
  const [picked, setPicked] = useState<number[]>([]);
  const [name, setName] = useState("");
  const [type, setType] = useState("");
  const [assign, setAssign] = useState(false);
  const list = useQuery({
    queryKey: ["apk", scope, "plans"],
    queryFn: ({ signal }) => request<Plan[]>("/api/point-plans", { signal }),
  });
  const types = useQuery({
    queryKey: ["apk", scope, "work-types"],
    enabled: writable,
    queryFn: ({ signal }) =>
      request<{ name: string }[]>("/api/work-types", { signal }),
  });
  const change = useMutation({
    mutationFn: ({
      path,
      method,
      body,
    }: {
      path: `/api/point-plans/${string}`;
      method: "POST" | "DELETE";
      body?: unknown;
    }) => request(path, { method, body }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["apk", scope] }),
  });
  const ids = picked.filter((id) => list.data?.some((item) => item.id === id));
  const mass = (action: "priority" | "group" | "work-type", values: object) =>
    change.mutate({
      path: `/api/point-plans/${action}`,
      method: "POST",
      body: { plan_ids: ids, ...values },
    });

  return (
    <Modal
      rootClassName="apk-modal"
      open
      title="План выездов"
      width={1040}
      footer={null}
      onCancel={close}
    >
      {change.isError && <RequestError error={change.error} />}
      {list.isPending ? (
        <RequestLoading />
      ) : list.isError ? (
        <RequestError error={list.error} />
      ) : (
        <div className="apk-table-scroll">
          <table className="apk-table">
            <thead>
              <tr>
                {writable && <th>Выбор</th>}
                <th>АПК</th>
                <th>Группа</th>
                <th>Работа</th>
                <th>Описание</th>
                {writable && <th>Действие</th>}
              </tr>
            </thead>
            <tbody>
              {list.data.map((item) => (
                <tr key={item.id}>
                  {writable && (
                    <td>
                      <Checkbox
                        aria-label={`Выбрать ${item.point_id}`}
                        checked={ids.includes(item.id)}
                        onChange={(event) =>
                          setPicked((current) =>
                            event.target.checked
                              ? [...current, item.id]
                              : current.filter((id) => id !== item.id),
                          )
                        }
                      />
                    </td>
                  )}
                  <td>
                    <button
                      className="apk-point-link"
                      onClick={() => {
                        close();
                        open(item.point_id);
                      }}
                    >
                      {item.point_id}
                    </button>
                  </td>
                  <td>{item.group_name || "—"}</td>
                  <td>{item.work_type || "—"}</td>
                  <td>
                    {item.priority && <strong>Приоритет · </strong>}
                    {item.description}
                  </td>
                  {writable && (
                    <td>
                      <Popconfirm
                        title="Удалить запись из плана?"
                        onConfirm={() =>
                          change.mutateAsync({
                            path: `/api/point-plans/${item.id}`,
                            method: "DELETE",
                          })
                        }
                      >
                        <Button danger size="small">
                          Удалить
                        </Button>
                      </Popconfirm>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {!list.data.length && <p>План пуст.</p>}
        </div>
      )}
      {writable && (
        <Space wrap className="apk-management-actions">
          <Button href="/api/point-plans/import-template">Шаблон плана</Button>
          <Upload
            accept=".xlsx"
            showUploadList={false}
            beforeUpload={(file) => {
              change.mutate({
                path: "/api/point-plans/import",
                method: "POST",
                body: fileBody(file),
              });
              return false;
            }}
          >
            <Button loading={change.isPending}>Импорт плана</Button>
          </Upload>
          <Button disabled={!ids.length} onClick={() => setAssign(true)}>
            Назначить бригаде
          </Button>
          <Button
            disabled={!ids.length || change.isPending}
            onClick={() => mass("priority", { priority: true })}
          >
            Приоритет
          </Button>
          <Button
            disabled={!ids.length || change.isPending}
            onClick={() => mass("priority", { priority: false })}
          >
            Снять приоритет
          </Button>
          <Input
            aria-label="Группа плана"
            placeholder="Группа плана"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Button
            disabled={!ids.length || change.isPending}
            onClick={() => mass("group", { name })}
          >
            Изменить группу
          </Button>
          <Select
            aria-label="Тип работы в плане"
            placeholder="Вид работы"
            style={{ minWidth: 140 }}
            allowClear
            value={type || undefined}
            options={types.data?.map((item) => ({ value: item.name }))}
            onChange={(value) => setType(value || "")}
          />
          <Button
            disabled={!ids.length || change.isPending}
            onClick={() => mass("work-type", { type })}
          >
            Изменить вид работы
          </Button>
        </Space>
      )}
      {assign && (
        <Modal
          rootClassName="apk-modal"
          open
          title="Назначить записи плана бригаде"
          footer={null}
          onCancel={() => setAssign(false)}
        >
          <AssignmentForm
            planIds={ids}
            scope={scope}
            cancel={() => setAssign(false)}
            done={() => {
              setAssign(false);
              setPicked([]);
              void client.invalidateQueries({ queryKey: ["apk", scope] });
            }}
          />
        </Modal>
      )}
    </Modal>
  );
}

export function LiveMapsDialog({
  scope,
  close,
  writable,
  pointIds,
  points,
}: Props & { writable: boolean; pointIds: string[]; points: Point[] }) {
  const client = useQueryClient();
  const [editing, setEditing] = useState<LiveMap>();
  const [kind, setKind] = useState<MapKind>("list");
  const categories = new Map<number, string>();
  const statuses = new Set<string>();
  for (const point of points) {
    categories.set(point.category_id || 0, point.category_name || "Без типа");
    if (point.status) statuses.add(point.status);
  }
  const key = ["apk", scope, "live-maps"];
  const maps = useQuery({
    queryKey: key,
    refetchInterval: 10_000,
    queryFn: ({ signal }) =>
      request<{
        items: LiveMap[];
        intervals: number[];
        kinds: Record<MapKind, string>;
      }>("/api/live-maps", { signal }),
  });
  const change = useMutation({
    mutationFn: ({
      path,
      method,
      body,
    }: {
      path: `/api/live-maps${string}`;
      method: "POST" | "PUT" | "DELETE";
      body?: unknown;
    }) => request(path, { method, body }),
    onSuccess: () => client.invalidateQueries({ queryKey: key }),
  });
  return (
    <Modal
      rootClassName="apk-modal"
      open
      title="Живые карты"
      width={840}
      footer={null}
      onCancel={close}
    >
      {change.isError && <RequestError error={change.error} />}
      {maps.isPending ? (
        <RequestLoading />
      ) : maps.isError ? (
        <RequestError error={maps.error} />
      ) : (
        <>
          {maps.data.items.map((map) => (
            <div key={map.id} className="apk-block">
              <strong>{map.name}</strong> · {map.points_count} точек ·{" "}
              {map.enabled ? "включена" : "на паузе"}
              {map.last_error && (
                <Alert showIcon type="warning" message={map.last_error} />
              )}
              {map.job?.message && <p>{map.job.message}</p>}
              <Space wrap className="apk-management-actions">
                {map.url && /^https?:\/\//i.test(map.url) && (
                  <Button
                    href={map.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Открыть карту
                  </Button>
                )}
                {writable && (
                  <>
                    <Button
                      disabled={change.isPending}
                      onClick={() => {
                        change.reset();
                        setEditing(map);
                      }}
                    >
                      Настройки
                    </Button>
                    <Button
                      disabled={change.isPending}
                      onClick={() =>
                        change.mutate({
                          path: `/api/live-maps/${map.id}/sync`,
                          method: "POST",
                        })
                      }
                    >
                      Обновить
                    </Button>
                    {map.membership === "fixed" && map.kind !== "list" && (
                      <Popconfirm
                        title="Пересобрать состав по текущему условию?"
                        onConfirm={() =>
                          change.mutateAsync({
                            path: `/api/live-maps/${map.id}/rebuild`,
                            method: "POST",
                          })
                        }
                      >
                        <Button disabled={change.isPending}>
                          Пересобрать состав
                        </Button>
                      </Popconfirm>
                    )}
                    <Button
                      disabled={change.isPending}
                      onClick={() =>
                        change.mutate({
                          path: `/api/live-maps/${map.id}`,
                          method: "PUT",
                          body: { enabled: !map.enabled },
                        })
                      }
                    >
                      {map.enabled ? "Пауза" : "Включить"}
                    </Button>
                    <Popconfirm
                      title="Удалить живую карту?"
                      onConfirm={() =>
                        change.mutateAsync({
                          path: `/api/live-maps/${map.id}`,
                          method: "DELETE",
                        })
                      }
                    >
                      <Button danger>Удалить</Button>
                    </Popconfirm>
                  </>
                )}
              </Space>
            </div>
          ))}
          {!maps.data.items.length && <p>Живых карт пока нет.</p>}
          {writable && (
            <Form
              layout="vertical"
              initialValues={{
                interval_minutes: maps.data.intervals[0],
                kind: "list",
                dropped_hours: 24,
              }}
              onFinish={({ name, interval_minutes, membership, ...values }) =>
                change.mutate({
                  path: "/api/live-maps",
                  method: "POST",
                  body: {
                    name,
                    interval_minutes,
                    membership,
                    kind,
                    params:
                      kind === "list"
                        ? { point_ids: pointIds }
                        : {
                            certificate: values.certificate,
                            search: values.search,
                            dropped_hours: values.dropped_hours,
                            statuses: values.statuses,
                            category_ids: values.category_ids?.filter(
                              (id: number) => id !== 0,
                            ),
                            uncategorized: values.category_ids?.includes(0),
                          },
                  },
                })
              }
            >
              <Form.Item
                name="name"
                label="Название новой карты"
                rules={[{ required: true, whitespace: true }]}
              >
                <Input />
              </Form.Item>
              <Form.Item name="kind" label="Условие">
                <Select
                  onChange={setKind}
                  options={Object.entries(maps.data.kinds)
                    .filter(([value]) => value !== "access_cert")
                    .map(([value, label]) => ({ value, label }))}
                />
              </Form.Item>
              {kind === "filter" && (
                <>
                  <Form.Item
                    name="search"
                    label="Поиск по реестру"
                    preserve={false}
                  >
                    <Input maxLength={100} />
                  </Form.Item>
                  <Form.Item name="statuses" label="Состояние" preserve={false}>
                    <Select
                      mode="multiple"
                      allowClear
                      options={[...statuses].map((value) => ({
                        value,
                        label: value,
                      }))}
                    />
                  </Form.Item>
                </>
              )}
              {kind === "dropped" && (
                <Form.Item
                  name="dropped_hours"
                  label="Отвалились за последние часы"
                  preserve={false}
                  rules={[{ required: true }]}
                >
                  <InputNumber min={1} max={8760} precision={0} />
                </Form.Item>
              )}
              {kind !== "list" && (
                <Form.Item name="certificate" label="Поверка" preserve={false}>
                  <Select allowClear options={certificateOptions} />
                </Form.Item>
              )}
              {kind !== "list" && (
                <Form.Item
                  name="category_ids"
                  label="Типы АПК"
                  preserve={false}
                >
                  <Select
                    mode="multiple"
                    allowClear
                    options={[...categories].map(([value, label]) => ({
                      value,
                      label,
                    }))}
                  />
                </Form.Item>
              )}
              {kind !== "list" && kind !== "dropped" && (
                <Form.Item
                  name="membership"
                  label="Состав карты"
                  preserve={false}
                >
                  <Select options={membershipOptions} />
                </Form.Item>
              )}
              <Form.Item
                name="interval_minutes"
                label="Интервал, минут"
                rules={[{ required: true }]}
              >
                <Select
                  options={maps.data.intervals.map((value) => ({
                    value,
                    label: value,
                  }))}
                />
              </Form.Item>
              <Button
                type="primary"
                htmlType="submit"
                disabled={kind === "list" && !pointIds.length}
                loading={change.isPending}
              >
                {kind === "list"
                  ? `Создать из выбранных (${pointIds.length})`
                  : "Создать живую карту"}
              </Button>
            </Form>
          )}
          {editing && (
            <Modal
              rootClassName="apk-modal"
              open
              title="Настройки живой карты"
              footer={null}
              onCancel={() => setEditing(undefined)}
            >
              <Form
                key={editing.id}
                layout="vertical"
                initialValues={{
                  name: editing.name,
                  interval_minutes: editing.interval_minutes,
                  membership: editing.membership,
                  certificate: editing.params.certificate || "",
                }}
                onFinish={(body) =>
                  change.mutate(
                    {
                      path: `/api/live-maps/${editing.id}`,
                      method: "PUT",
                      body,
                    },
                    { onSuccess: () => setEditing(undefined) },
                  )
                }
              >
                <Form.Item
                  name="name"
                  label="Название"
                  rules={[{ required: true, whitespace: true }]}
                >
                  <Input maxLength={80} />
                </Form.Item>
                <Form.Item
                  name="interval_minutes"
                  label="Интервал, минут"
                  rules={[{ required: true }]}
                >
                  <Select
                    options={maps.data.intervals.map((value) => ({
                      value,
                      label: value,
                    }))}
                  />
                </Form.Item>
                {editing.kind !== "list" && (
                  <Form.Item name="certificate" label="Поверка">
                    <Select options={certificateOptions} />
                  </Form.Item>
                )}
                {editing.kind !== "list" && editing.kind !== "dropped" && (
                  <Form.Item name="membership" label="Состав карты">
                    <Select options={membershipOptions} />
                  </Form.Item>
                )}
                {change.isError && <RequestError error={change.error} />}
                <Button
                  type="primary"
                  htmlType="submit"
                  loading={change.isPending}
                >
                  Сохранить
                </Button>
              </Form>
            </Modal>
          )}
        </>
      )}
    </Modal>
  );
}
