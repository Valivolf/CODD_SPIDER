import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  AutoComplete,
  Button,
  Checkbox,
  Form,
  Input,
  Modal,
  Select,
  Space,
} from "antd";
import { can } from "../auth/session";
import type { SessionUser } from "../auth/api";
import { invalidateSimData } from "../sim/api";
import { verificationKey } from "../verification/api";
import { refreshCalendar } from "../calendar/api";
import { request } from "../../shared/api/http";
import { RequestError } from "../../shared/ui/RequestState";
import { currentDay, escId, pointApi, type Point } from "./api";

export function Block({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="apk-block">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

export function PointForm({
  point,
  scope,
  user,
  done,
  cancel,
}: {
  point?: Point;
  scope: string;
  user: SessionUser;
  done: (point: Point) => void;
  cancel: () => void;
}) {
  const client = useQueryClient();
  const categories = useQuery({
    queryKey: ["apk", scope, "categories"],
    queryFn: ({ signal }) =>
      request<{ name: string; color: string }[]>("/api/point-categories", {
        signal,
      }),
  });
  const statuses = useQuery({
    queryKey: ["apk", scope, "statuses"],
    queryFn: ({ signal }) =>
      request<{ name: string }[]>("/api/point-statuses", { signal }),
  });
  const save = useMutation({
    mutationFn: (values: Point) => {
      const { login, password, ip_address, port, ...body } = {
        ...point,
        ...values,
      };
      const category = categories.data?.find(
        (item) => item.name === body.category_name,
      );
      return request<Point>(point ? pointApi(point.id) : "/api/points", {
        method: point ? "PUT" : "POST",
        body: {
          ...body,
          category_color:
            category?.color ||
            (body.category_name === point?.category_name
              ? point?.category_color
              : undefined),
          ...(can(user, "points.secrets") ? { login, password } : {}),
          ...(can(user, "points.network") ? { ip_address, port } : {}),
        },
      });
    },
    onSuccess: async (saved) => {
      await Promise.all([invalidateSimData(client, scope), client.invalidateQueries({ queryKey: verificationKey(scope) })]);
      done(saved);
    },
  });

  const field = (name: keyof Point, label: string, type = "text") => (
    <Form.Item
      name={name}
      label={label}
      key={name}
      rules={
        name === "id"
          ? [{ required: true, whitespace: true, message: "Укажите номер АПК" }]
          : name === "lat" || name === "lon"
            ? [
                {
                  validator: (_, value: string) =>
                    !value?.trim() ||
                    (Number.isFinite(Number(value)) &&
                      Math.abs(Number(value)) <= (name === "lat" ? 90 : 180))
                      ? Promise.resolve()
                      : Promise.reject(
                          new Error("Укажите корректную координату"),
                        ),
                },
              ]
            : []
      }
    >
      {type === "textarea" ? (
        <Input.TextArea rows={2} />
      ) : (
        <Input type={type} autoComplete="off" />
      )}
    </Form.Item>
  );
  return (
    <Form<Point>
      layout="vertical"
      size="small"
      initialValues={
        point || { status: "", category_name: "", power_source: "" }
      }
      onFinish={(values) => save.mutate(values)}
    >
      {save.isError && <RequestError error={save.error} />}
      {(categories.isError || statuses.isError) && (
        <RequestError error={categories.error || statuses.error} />
      )}
      <div className="apk-card-grid">
        <div>
          <Block title="Адресация и технический паспорт">
            {field("id", "Номер АПК")}
            {field("address", "Адрес")}
            <Form.Item name="category_name" label="Тип комплекса">
              <AutoComplete
                options={categories.data?.map((item) => ({ value: item.name }))}
                filterOption={(text, option) =>
                  (option?.value || "")
                    .toLowerCase()
                    .includes(text.toLowerCase())
                }
              />
            </Form.Item>
            {field("description", "Описание", "textarea")}
            {field("lat", "Широта")}
            {field("lon", "Долгота")}
          </Block>
          <Block title="Поверка и учёт">
            {field("verification_valid_until", "Сертификат поверки до", "date")}
            {field("inventory_number", "Инвентарный №")}
            {field("notes", "Примечание", "textarea")}
            <p className="apk-note">
              Паспортные и бухгалтерские поля справочника редактируются из
              карточки существующего комплекса.
            </p>
          </Block>
        </div>
        <div>
          <Block title="Связь, состояние и питание">
            <Form.Item name="status" label="Состояние">
              <Select
                options={[
                  { value: "", label: "Не указан" },
                  ...Array.from(
                    new Set([
                      ...(statuses.data?.map((x) => x.name) || []),
                      ...(point?.status ? [point.status] : []),
                    ]),
                  ).map((name) => ({ value: name, label: name })),
                ]}
              />
            </Form.Item>
            <Form.Item name="power_source" label="Питание">
              <Select
                options={["", "Электросеть", "СЭС"].map((value) => ({
                  value,
                  label: value || "Не указано",
                }))}
              />
            </Form.Item>
            {field("sim_number", "Номер SIM")}
            {field("fault_reason", "Причина неисправности")}
            {field("fault_need", "Что нужно для восстановления", "textarea")}
            {can(user, "points.network") && (
              <>
                {field("ip_address", "IP-адрес")}
                {field("port", "Порт")}
              </>
            )}
            {can(user, "points.secrets") && (
              <>
                {field("login", "Логин")}
                <Form.Item name="password" label="Пароль">
                  <Input.Password autoComplete="new-password" />
                </Form.Item>
              </>
            )}
          </Block>
        </div>
      </div>
      <Space>
        <Button type="primary" htmlType="submit" loading={save.isPending}>
          Сохранить
        </Button>
        <Button disabled={save.isPending} onClick={cancel}>
          Отмена
        </Button>
      </Space>
    </Form>
  );
}

export function PlanForm({
  ids,
  point,
  scope,
  done,
  cancel,
}: {
  ids: string[];
  point?: Point;
  scope: string;
  done: () => void;
  cancel: () => void;
}) {
  const client = useQueryClient();
  const types = useQuery({
    queryKey: ["apk", scope, "work-types"],
    queryFn: ({ signal }) =>
      request<{ name: string }[]>("/api/work-types", { signal }),
  });
  const save = useMutation({
    mutationFn: (values: {
      description: string;
      priority: boolean;
      work_type: string;
      group_name: string;
    }) =>
      ids.length === 1
        ? request("/api/point-plans", {
            method: "POST",
            body: { ...values, point_id: ids[0] },
          })
        : request("/api/point-plans/bulk", {
            method: "POST",
            body: { ...values, point_ids: ids },
          }),
    onSuccess: async () => {
      await refreshCalendar(client, scope);
      done();
    },
  });
  return (
    <Form
      layout="vertical"
      size="small"
      initialValues={{
        description: [point?.fault_reason, point?.fault_need]
          .filter(Boolean)
          .join("\n"),
        priority: false,
      }}
      onFinish={(values) => save.mutate(values)}
    >
      <Alert
        type="info"
        message="Можно сохранить запись в действующем плане выездов. Для отдельной заявки с источником и жизненным циклом из макета API пока нет."
      />
      {save.isError && <RequestError error={save.error} />}
      {types.isError && <RequestError error={types.error} />}
      <div className="apk-card-grid">
        <Block title="Что нужно сделать">
          <Form.Item name="work_type" label="Тип работ">
            <Select
              allowClear
              options={types.data?.map((x) => ({ value: x.name }))}
            />
          </Form.Item>
          <Form.Item name="group_name" label="Группа плана">
            <Input />
          </Form.Item>
          <Form.Item name="priority" valuePropName="checked">
            <Checkbox>Высокий приоритет</Checkbox>
          </Form.Item>
        </Block>
        <Block title="Описание проблемы">
          <Form.Item name="description" label="Что нужно сделать">
            <Input.TextArea rows={6} />
          </Form.Item>
        </Block>
      </div>
      <Space>
        <Button type="primary" htmlType="submit" loading={save.isPending}>
          Добавить в план
        </Button>
        <Button onClick={cancel}>Отмена</Button>
      </Space>
    </Form>
  );
}

export function AssignmentForm({
  ids = [],
  planIds,
  scope,
  done,
  cancel,
}: {
  ids?: string[];
  planIds?: number[];
  scope: string;
  done: () => void;
  cancel: () => void;
}) {
  const client = useQueryClient();
  const [form] = Form.useForm();
  const date = Form.useWatch("date", form) || currentDay();
  const crews = useQuery({
    queryKey: ["apk", scope, "crews", date],
    queryFn: ({ signal }) =>
      request<{ id: number; name: string }[]>(
        `/api/crews?date=${encodeURIComponent(date)}`,
        { signal },
      ),
  });
  const types = useQuery({
    queryKey: ["apk", scope, "work-types"],
    queryFn: ({ signal }) =>
      request<{ name: string }[]>("/api/work-types", { signal }),
  });
  const save = useMutation({
    mutationFn: ({
      date,
      team,
      type,
    }: {
      date: string;
      team: number;
      type: string;
    }) =>
      request<{ created: number; skipped: number }>(
        planIds ? "/api/point-plans/assign" : "/api/points/assign",
        {
          method: "POST",
          body: {
            date,
            team,
            items: planIds
              ? planIds.map((plan_id) => ({ plan_id, type }))
              : ids.map((point_id) => ({ point_id, type })),
          },
        },
      ),
    onSuccess: () => refreshCalendar(client, scope),
  });
  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={{ date: currentDay() }}
      onFinish={(values) => save.mutate(values)}
    >
      {save.isError && <RequestError error={save.error} />}
      {(crews.isError || types.isError) && (
        <RequestError error={crews.error || types.error} />
      )}
      {save.data ? (
        <>
          <Alert
            showIcon
            type="success"
            message={`Добавлено: ${save.data.created}. Пропущено: ${save.data.skipped}.`}
          />
          <Button onClick={done}>Закрыть</Button>
        </>
      ) : (
        <>
          <Form.Item
            name="date"
            label="Дата выезда"
            rules={[{ required: true }]}
          >
            <Input
              type="date"
              onChange={() => form.setFieldValue("team", undefined)}
            />
          </Form.Item>
          <Form.Item name="team" label="Бригада" rules={[{ required: true }]}>
            <Select
              options={crews.data?.map((x) => ({ value: x.id, label: x.name }))}
            />
          </Form.Item>
          <Form.Item
            name="type"
            label="Вид работы"
            rules={[{ required: true }]}
          >
            <Select options={types.data?.map((x) => ({ value: x.name }))} />
          </Form.Item>
          <Space>
            <Button htmlType="submit" type="primary" loading={save.isPending}>
              Назначить
            </Button>
            <Button onClick={cancel}>Отмена</Button>
          </Space>
        </>
      )}
    </Form>
  );
}

export function SimForm({
  id,
  scope,
  kind,
  close,
}: {
  id: string;
  scope: string;
  kind: "replace" | "fix";
  close: () => void;
}) {
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: (values: {
      serial_number: string;
      reason?: string;
      comment?: string;
    }) =>
      request(`/api/equipment/points/${escId(id)}/sim/${kind}`, {
        method: "POST",
        body: values,
      }),
    onSuccess: async () => {
      await invalidateSimData(client, scope);
      close();
    },
  });
  return (
    <Modal
      rootClassName="apk-modal"
      open
      title={kind === "replace" ? "Заменить SIM" : "Исправить номер SIM"}
      footer={null}
      onCancel={() => {
        if (!save.isPending) close();
      }}
    >
      <Form layout="vertical" onFinish={(values) => save.mutate(values)}>
        {save.isError && <RequestError error={save.error} />}
        <Form.Item
          name="serial_number"
          label="Новый номер SIM"
          rules={[{ required: true, whitespace: true }]}
        >
          <Input />
        </Form.Item>
        {kind === "replace" && (
          <Form.Item name="reason" label="Причина замены">
            <Input />
          </Form.Item>
        )}
        <Form.Item name="comment" label="Комментарий">
          <Input.TextArea rows={2} />
        </Form.Item>
        <Button type="primary" htmlType="submit" loading={save.isPending}>
          Сохранить
        </Button>
      </Form>
    </Modal>
  );
}
