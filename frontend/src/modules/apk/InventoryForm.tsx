import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Form, Input, Modal, Space } from "antd";
import { useState } from "react";
import { Link } from "react-router-dom";
import { downloadBlob } from "../../shared/api/download";
import { ApiError } from "../../shared/api/errors";
import { request } from "../../shared/api/http";
import { newRequestKey } from "../../shared/api/request-key";
import { RequestError, RequestLoading } from "../../shared/ui/RequestState";
import { accountingPath, refreshAccounting, useAccounting, type Card } from "../accounting/api";
import { Files } from "./Attachments";
import { Block } from "./PointForms";
import type { PointFile } from "./api";
import "./registry.css";

const groups = [
  [
    "Шапка карточки",
    {
      card_number: "Номер карточки",
      inventory_number: "Инвентарный номер",
      full_name: "Полное наименование",
      purpose: "Назначение",
      manufacturer: "Изготовитель",
      object_type: "Вид объекта",
      amortization_group: "Амортизационная группа",
      okpo: "ОКПО",
      account_number: "Номер счёта",
      analytic_group_number: "Номер аналитической группы",
      opening_date: "Дата открытия",
      responsible_person: "Ответственное лицо",
    },
  ],
  [
    "Сведения об объекте",
    {
      location: "Место нахождения",
      condition: "Состояние",
      brand_model: "Марка, модель",
      factory_number: "Заводской №",
      registry_number: "Реестровый №",
      release_date: "Дата выпуска",
      commissioning_date: "Дата ввода в эксплуатацию",
      right_kind: "Вид права",
      right_date: "Дата права",
      right_number: "Номер права",
    },
  ],
  [
    "Стоимость и амортизация",
    {
      initial_cost: "Первоначальная стоимость",
      book_value: "Балансовая стоимость",
      residual_value: "Остаточная стоимость",
      useful_life_months: "СПИ, мес.",
      useful_life_until: "СПИ до",
      monthly_rate: "Норма месячная, %",
      annual_rate: "Норма годовая, %",
      depreciation_method: "Метод начисления",
      depreciation_start: "Начало начисления",
      depreciation_end: "Окончание начисления",
      accrued_depreciation: "Начисленная амортизация",
    },
  ],
  [
    "Принятие к учёту и выбытие",
    {
      acceptance_document: "Документ принятия",
      acceptance_date: "Дата принятия",
      acceptance_number: "Номер принятия",
      disposal_document: "Документ выбытия",
      disposal_date: "Дата выбытия",
      disposal_number: "Номер выбытия",
      disposal_reason: "Причина списания",
    },
  ],
  [
    "Гарантия и характеристика",
    {
      warranty_number: "Номер гарантии",
      warranty_date: "Дата гарантии",
      warranty_until: "Гарантия до",
      short_characteristic: "Краткая характеристика",
      filled_by_name: "Карточку заполнил",
      filled_by_position: "Должность",
    },
  ],
] as const;

type Location = { id: string; cardId?: never; create?: never } | { id?: never; cardId: number; create?: never }
  | { id?: never; cardId?: never; create: true };

export function InventoryForm({ id, cardId, create, scope, editable, close }: Location & {
  scope: string; editable: boolean; close: () => void;
}) {
  const path = cardId === undefined ? accountingPath("/api/accounting/inventory-card", { point_id: id })
    : `/api/accounting/cards/${cardId}` as const;
  const data = useAccounting<Card>(scope, path, !create);
  if (!create && !data.data) return <Modal rootClassName="apk-modal" open title="Форма 0504031"
    footer={<Button onClick={close}>Закрыть</Button>} onCancel={close}>
    {data.isError ? <RequestError error={data.error} retry={() => void data.refetch()} /> : <RequestLoading />}
  </Modal>;
  return <Editor scope={scope} id={id} create={Boolean(create)} path={path} initial={data.data} editable={editable}
    close={close} latest={async () => (await data.refetch({ throwOnError: true })).data} />;
}

function Editor({ scope, id, create, path, initial, editable, close, latest }: {
  scope: string; id?: string; create: boolean; path: `/api/${string}`; initial?: Card;
  editable: boolean; close: () => void; latest: () => Promise<Card | undefined>;
}) {
  const client = useQueryClient();
  const [base, setBase] = useState(initial);
  const [server, setServer] = useState<Card>();
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<unknown>();
  const [key] = useState(newRequestKey);
  const [form] = Form.useForm<Record<string, string>>();
  const pointId = base?.point_id;
  const docs = useAccounting<PointFile[]>(scope, `/api/accounting/cards/${base?.id || 0}/files`, Boolean(base?.id));
  const pointDocs = useAccounting<PointFile[]>(scope, accountingPath("/api/point-files", { point_id: pointId }), Boolean(pointId));
  const draftChanges = (values: Record<string, string>) => Object.fromEntries(
    Object.entries(values).filter(([field, value]) => (value ?? "") !== (base?.card[field] ?? "")),
  );
  const save = useMutation({
    mutationFn: (card: Record<string, string>) => create && !base
      ? request<Card>("/api/accounting/cards", { method: "POST", body: { client_key: key, card } })
      : request<Card>(create && base?.id ? `/api/accounting/cards/${base.id}` : path, {
        method: "PUT", body: { expected_revision: base?.revision ?? 0, card },
      }),
    retry: false,
    onSuccess: async (saved) => {
      setBase({ ...saved, point: saved.point_id === base?.point_id ? base?.point : undefined });
      await refreshAccounting(client, scope);
    },
  });
  const conflict = save.error instanceof ApiError && save.error.status === 409;
  const revision = base?.revision;
  const title = create && !base ? "Новая инвентарная карточка"
    : `Инвентарная карточка 0504031${pointId || id ? ` · ${pointId || id}` : ""}`;
  function download() {
    if (!base) return;
    const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const data = base.card;
    const inventory = data.inventory_number || base.point?.accounting_inventory || base.point?.inventory_number;
    const reference = [pointId && "АПК " + pointId, inventory && "Инв. № " + inventory].filter(Boolean).join(" · ");
    const sections = groups.map(([group, values]) => `<h2>${escape(group)}</h2><table border="1" cellspacing="0" cellpadding="5">${Object.entries(values)
      .map(([k, label]) => `<tr><th align="left">${escape(label)}</th><td>${escape(data[k] || "").replace(/\r?\n/g, "<br>")}</td></tr>`).join("")}</table>`).join("");
    downloadBlob(new Blob(["\uFEFF", `<html lang="ru"><head><meta charset="utf-8"><style>@page{size:A4;margin:16mm}body{font:10pt Arial}h1{text-align:center;font-size:14pt}h2{font-size:11pt}table{width:100%;border-collapse:collapse}th{width:38%;background:#eee}</style></head>
      <body><h1>Инвентарная карточка нефинансовых активов (ф. 0504031)</h1><p>${escape(reference)}</p>${sections}</body></html>`],
      { type: "application/msword;charset=utf-8" }), "inventory-0504031.doc");
  }
  async function loadLatest() {
    setLoading(true);
    setLoadError(undefined);
    try { setServer(create && base?.id ? await request<Card>(`/api/accounting/cards/${base.id}`) : await latest()); }
    catch (error) { setLoadError(error); }
    finally { setLoading(false); }
  }
  return <Modal rootClassName="apk-modal" open title={title} width={880} footer={null} onCancel={() => { if (!save.isPending) close(); }}>
    {pointId && <p><Link to={`/apk?point=${encodeURIComponent(pointId)}`}>АПК {pointId}</Link>
      {base?.point?.inventory_number && ` · Номер в реестре ${base.point.inventory_number}`}
      {base?.point?.accounting_inventory && ` · Бухгалтерский номер ${base.point.accounting_inventory}`}</p>}
    <Form form={form} layout="vertical" size="small" initialValues={initial?.card} onFinish={(values) => save.mutate(draftChanges(values))}>
      {save.isError && <RequestError error={save.error} />}
      {conflict && (!create || base) && <Alert showIcon type="warning" message="Черновик сохранён в форме" description={<Space direction="vertical">
        <Button size="small" loading={loading} onClick={() => void loadLatest()}>Сверить актуальную карточку</Button>
        {loadError ? <RequestError error={loadError} /> : null}
        {server && <>
          <dl>{Object.entries(server.card).filter(([field, value]) => value && value !== form.getFieldValue(field)).map(([field, value]) => {
            const label = groups.flatMap(([, fields]) => Object.entries(fields)).find(([key]) => key === field)?.[1];
            return label ? <div key={field}><dt>{label}</dt><dd>{value}</dd></div> : null;
          })}</dl>
          <Button size="small" onClick={() => {
            const changes = draftChanges(form.getFieldsValue());
            const merged = Object.fromEntries(groups.flatMap(([, fields]) => Object.keys(fields))
              .map((field) => [field, changes[field] ?? server.card[field] ?? ""]));
            form.setFieldsValue(merged);
            setBase(server);
            setServer(undefined);
            save.reset();
          }}>Принять актуальную версию и сохранить свой ввод</Button>
        </>}
      </Space>} />}
      {groups.map(([group, fields]) => <Block key={group} title={group}>
        <div className="apk-inventory-fields">{Object.entries(fields).map(([field, label]) => (
          <Form.Item key={field} name={field} label={label}
            rules={create && (field === "full_name" || field === "inventory_number") ? [{ required: true, whitespace: true }] : undefined}>
            {field === "short_characteristic" ? <Input.TextArea readOnly={!editable} /> : <Input readOnly={!editable}
              type={field.endsWith("_date") || field.endsWith("_until") || field === "depreciation_start" || field === "depreciation_end" ? "date" : "text"} />}
          </Form.Item>
        ))}</div>
      </Block>)}
      <Space wrap>
        {editable && <Button type="primary" htmlType="submit" disabled={conflict} loading={save.isPending}>{create && !revision ? "Создать" : "Сохранить"}</Button>}
        {base?.filled && <Button onClick={download}>Скачать Word</Button>}
        <Button disabled={save.isPending} onClick={close}>Закрыть</Button>
        {save.isSuccess && <span role="status">Карточка сохранена</span>}
      </Space>
    </Form>
    {base?.id && (docs.isPending ? <RequestLoading label="Загрузка документов карточки…" />
      : docs.isError ? <RequestError error={docs.error} retry={() => void docs.refetch()} />
        : <Files id={pointId || ""} cardId={base.id} scope={scope} files={docs.data} writable={editable} removable={editable} />)}
    {pointId && pointDocs.data && <Files id={pointId} scope={scope} files={pointDocs.data} writable={editable} removable={false} />}
    {pointId && pointDocs.isError && <RequestError error={pointDocs.error} retry={() => void pointDocs.refetch()} />}
  </Modal>;
}
