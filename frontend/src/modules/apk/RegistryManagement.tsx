import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Checkbox,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
} from "antd";
import { useState } from "react";
import { request } from "../../shared/api/http";
import { RequestError, RequestLoading } from "../../shared/ui/RequestState";
import { escId, type DetailField, type Point } from "./api";

type Props = { scope: string; close: () => void };
type Group = {
  id: number;
  name: string;
  description: string;
  auto_remove: boolean;
  kind?: string;
  count?: number;
};
type MembershipResult = {
  added: number;
  already: number;
  unknown: string[];
  ambiguous?: { label: string }[];
  created?: string[];
};

export function GroupsDialog({
  scope,
  close,
  selected,
}: Props & { selected: string[] }) {
  const client = useQueryClient();
  const [group, setGroup] = useState<Group>();
  const [paste, setPaste] = useState("");
  const [createMissing, setCreateMissing] = useState(false);
  const [form] = Form.useForm<Group>();
  const groups = useQuery({
    queryKey: ["apk", scope, "groups"],
    queryFn: ({ signal }) => request<Group[]>("/api/apk-groups", { signal }),
  });
  const change = useMutation({
    mutationFn: ({
      path,
      method,
      body,
    }: {
      path: `/api/${string}`;
      method: "POST" | "PUT" | "DELETE";
      body?: unknown;
    }) => request<MembershipResult | undefined>(path, { method, body }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["apk", scope] }),
  });
  function choose(id: number | undefined) {
    const item = groups.data?.find((row) => row.id === id);
    setGroup(item);
    setPaste("");
    setCreateMissing(false);
    form.setFieldsValue({
      name: item?.name || "",
      description: item?.description || "",
      auto_remove: item?.auto_remove || false,
    });
    change.reset();
  }
  const path = group
    ? (`/api/apk-groups/${group.id}` as const)
    : ("/api/apk-groups" as const);
  const membership = (kind: "add" | "remove") =>
    group &&
    change.mutate({
      path: `/api/apk-groups/${group.id}/points${kind === "remove" ? "/remove" : ""}`,
      method: "POST",
      body: { point_ids: selected },
    });
  function importMembers(file: File) {
    if (!group) return;
    const body = new FormData();
    body.append("file", file);
    body.append("create_missing", String(createMissing));
    change.mutate({
      path: `/api/apk-groups/${group.id}/import`,
      method: "POST",
      body,
    });
  }
  const membershipResult =
    typeof change.data?.added === "number" ? change.data : undefined;
  return (
    <Modal
      rootClassName="apk-modal"
      open
      title="Подгруппы АПК"
      footer={null}
      onCancel={close}
    >
      {groups.isPending ? (
        <RequestLoading />
      ) : groups.isError ? (
        <RequestError error={groups.error} />
      ) : (
        <Select
          aria-label="Подгруппа"
          style={{ width: "100%" }}
          placeholder="Новая подгруппа"
          allowClear
          value={group?.id}
          onChange={choose}
          options={groups.data.map((row) => ({
            value: row.id,
            label: row.name,
          }))}
        />
      )}
      {group?.kind && (
        <Alert
          type="info"
          message="Состав этой подгруппы ведётся автоматически."
        />
      )}
      <Form
        form={form}
        layout="vertical"
        disabled={Boolean(group?.kind) || change.isPending}
        onFinish={(body) =>
          change.mutate(
            { path, method: group ? "PUT" : "POST", body },
            {
              onSuccess: () => {
                if (!group) form.resetFields();
              },
            },
          )
        }
      >
        <Form.Item
          name="name"
          label="Название"
          rules={[{ required: true, whitespace: true }]}
        >
          <Input />
        </Form.Item>
        <Form.Item name="description" label="Описание">
          <Input.TextArea rows={2} />
        </Form.Item>
        <Form.Item name="auto_remove" valuePropName="checked">
          <Checkbox>Убирать комплексы после выезда</Checkbox>
        </Form.Item>
        <Space wrap>
          <Button type="primary" htmlType="submit">
            {group ? "Сохранить" : "Создать подгруппу"}
          </Button>
          {group && !group.kind && (
            <Popconfirm
              title="Удалить подгруппу?"
              onConfirm={() =>
                change
                  .mutateAsync({ path, method: "DELETE" })
                  .then(() => choose(undefined))
              }
            >
              <Button danger>Удалить</Button>
            </Popconfirm>
          )}
          {group && selected.length > 0 && (
            <>
              <Button onClick={() => membership("add")}>
                Добавить выбранные ({selected.length})
              </Button>
              <Button onClick={() => membership("remove")}>
                Убрать выбранные
              </Button>
            </>
          )}
        </Space>
      </Form>
      {group && !group.kind && (
        <Space direction="vertical" className="apk-management-actions">
          <Input.TextArea
            aria-label="Номера комплексов для подгруппы"
            placeholder="Номера АПК через пробел, запятую или с новой строки"
            rows={2}
            value={paste}
            onChange={(event) => setPaste(event.target.value)}
          />
          <Button
            disabled={!paste.trim() || change.isPending}
            onClick={() =>
              change.mutate(
                {
                  path: `/api/apk-groups/${group.id}/paste`,
                  method: "POST",
                  body: { text: paste },
                },
                { onSuccess: () => setPaste("") },
              )
            }
          >
            Добавить по номерам
          </Button>
          <Checkbox
            checked={createMissing}
            onChange={(event) => setCreateMissing(event.target.checked)}
          >
            Создавать отсутствующие АПК, если в файле указаны координаты
          </Checkbox>
          <label>
            Импорт состава из файла{" "}
            <input
              type="file"
              accept=".kml,.kmz,.geojson,.json,.gpx,.xlsx,.csv,.txt"
              disabled={change.isPending}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) importMembers(file);
                event.target.value = "";
              }}
            />
          </label>
        </Space>
      )}
      {change.isError && <RequestError error={change.error} />}
      {change.isSuccess &&
        (membershipResult ? (
          <Alert
            showIcon
            type={
              membershipResult.unknown.length ||
              membershipResult.ambiguous?.length
                ? "warning"
                : "success"
            }
            message={`Добавлено: ${membershipResult.added}. Уже в подгруппе: ${membershipResult.already}. Создано АПК: ${membershipResult.created?.length || 0}`}
            description={
              [
                ...membershipResult.unknown,
                ...(membershipResult.ambiguous || []).map((row) => row.label),
              ].join(", ") || undefined
            }
          />
        ) : (
          <Alert showIcon type="success" message="Операция выполнена" />
        ))}
    </Modal>
  );
}

type Duplicate = { id: string; address: string };
type DuplicateGroup = { base: Duplicate; dups: Duplicate[] };
export function DuplicatesDialog({ scope, close }: Props) {
  const client = useQueryClient();
  const [selected, setSelected] = useState<string[]>([]);
  const data = useQuery({
    queryKey: ["apk", scope, "duplicates"],
    queryFn: ({ signal }) =>
      request<{ groups: DuplicateGroup[] }>("/api/points/duplicates", {
        signal,
      }),
  });
  const merge = useMutation({
    mutationFn: () =>
      request("/api/points/merge-duplicates", {
        method: "POST",
        body: {
          groups: data
            .data!.groups.filter((group) => selected.includes(group.base.id))
            .map((group) => ({
              base: group.base.id,
              dups: group.dups.map((point) => point.id),
            })),
        },
      }),
    onSettled: async () => {
      setSelected([]);
      await client.invalidateQueries({ queryKey: ["apk", scope] });
    },
  });
  return (
    <Modal
      rootClassName="apk-modal"
      open
      title="Объединение дублей АПК"
      footer={null}
      onCancel={close}
    >
      {data.isPending ? (
        <RequestLoading />
      ) : data.isError ? (
        <RequestError error={data.error} />
      ) : data.data.groups.length ? (
        <Checkbox.Group
          value={selected}
          onChange={setSelected}
          className="apk-dupes"
        >
          {data.data.groups.map((group) => (
            <Checkbox key={group.base.id} value={group.base.id}>
              {group.base.id} · {group.base.address} → дубли:{" "}
              {group.dups.map((point) => point.id).join(", ")}
            </Checkbox>
          ))}
        </Checkbox.Group>
      ) : (
        <p>Дубли не найдены.</p>
      )}
      {merge.isError && <RequestError error={merge.error} />}
      {merge.isSuccess && (
        <Alert showIcon type="success" message="Выбранные группы объединены" />
      )}
      <Popconfirm
        title="Объединить выбранные группы?"
        description="Связанные записи перейдут на основные АПК. Дубли будут удалены."
        onConfirm={() => merge.mutateAsync()}
      >
        <Button danger disabled={!selected.length} loading={merge.isPending}>
          Объединить
        </Button>
      </Popconfirm>
    </Modal>
  );
}

export function AccountingAdd({
  scope,
  close,
  done,
}: Props & { done: (id: string) => void }) {
  const client = useQueryClient();
  const [inventory, setInventory] = useState("");
  const [point, setPoint] = useState("");
  const [offset, setOffset] = useState(0);
  const candidates = useQuery({
    queryKey: ["apk", scope, "candidates", inventory, offset],
    enabled: Boolean(inventory),
    queryFn: ({ signal }) =>
      request<Point[]>(
        `/api/accounting/candidates?inventory=${escId(inventory)}&offset=${offset}`,
        { signal },
      ),
  });
  const fields = useQuery({
    queryKey: ["apk", scope, "fields", point],
    enabled: Boolean(point),
    queryFn: ({ signal }) =>
      request<DetailField[]>(
        `/api/point-category-fields/point/${escId(point)}`,
        { signal },
      ),
  });
  const name = fields.data?.find((field) =>
    /наименование в бухгалтерском уч[её]те/i.test(field.name),
  );
  const number = fields.data?.find(
    (field) => field.accounting_only && /^инвентарный номер$/i.test(field.name),
  );
  const save = useMutation({
    mutationFn: (values: { name: string; number: string }) =>
      request(`/api/point-category-fields/point/${escId(point)}`, {
        method: "PUT",
        body: {
          expected_revision: name!.accounting_revision,
          values: { [name!.id]: values.name, [number!.id]: values.number },
        },
      }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["apk", scope] });
      done(point);
    },
  });
  return (
    <Modal
      rootClassName="apk-modal"
      open
      title="Добавить АПК в бухгалтерский реестр"
      footer={null}
      onCancel={close}
    >
      <Input.Search
        aria-label="Поиск по инвентарному номеру"
        placeholder="Введите инвентарный номер существующего АПК"
        enterButton="Найти"
        onSearch={(value) => {
          setPoint("");
          setOffset(0);
          setInventory(value.trim());
        }}
      />
      {inventory &&
        (candidates.isPending ? (
          <RequestLoading />
        ) : candidates.isError ? (
          <RequestError error={candidates.error} />
        ) : (
          <>
            <Select
              style={{ width: "100%", marginBlock: 8 }}
              aria-label="Выберите существующий АПК"
              placeholder="Выберите существующий АПК"
              value={point || undefined}
              onChange={setPoint}
              options={candidates.data.map((p) => ({
                value: p.id,
                label: `${p.id} · ${p.address} · ${p.inventory_number}`,
              }))}
            />
            {!candidates.data.length && <p>Совпадений нет.</p>}
            <Space>
              {offset > 0 && (
                <Button onClick={() => setOffset(offset - 50)}>Назад</Button>
              )}
              {candidates.data.length === 50 && (
                <Button onClick={() => setOffset(offset + 50)}>Далее</Button>
              )}
            </Space>
          </>
        ))}
      {fields.isError && <RequestError error={fields.error} />}
      {point &&
        fields.data &&
        (name && number ? (
          <Form
            key={point}
            layout="vertical"
            initialValues={{
              name: name.value,
              number: number.value || inventory,
            }}
            onFinish={(values) => {
              if (name.value || number.value)
                Modal.confirm({
                  title: "Заменить существующие бухгалтерские поля?",
                  onOk: () => save.mutateAsync(values),
                });
              else save.mutate(values);
            }}
          >
            <Form.Item
              name="name"
              label="Наименование в бухгалтерском учёте"
              rules={[{ required: true, whitespace: true }]}
            >
              <Input />
            </Form.Item>
            <Form.Item
              name="number"
              label="Инвентарный №"
              rules={[{ required: true, whitespace: true }]}
            >
              <Input />
            </Form.Item>
            {save.isError && <RequestError error={save.error} />}
            <Button htmlType="submit" type="primary" loading={save.isPending}>
              Сохранить
            </Button>
          </Form>
        ) : (
          <Alert
            type="warning"
            message="У комплекса отсутствуют обязательные поля бухгалтерского учёта"
          />
        ))}
    </Modal>
  );
}
