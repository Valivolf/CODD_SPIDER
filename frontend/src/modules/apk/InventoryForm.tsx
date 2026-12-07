import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Form, Input, Modal } from "antd";
import { request } from "../../shared/api/http";
import { RequestError, RequestLoading } from "../../shared/ui/RequestState";
import { objectParam } from "./api";
import { Block } from "./PointForms";

const groups = [
  [
    "Шапка карточки",
    {
      card_number: "Номер карточки",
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

export function InventoryForm({
  id,
  scope,
  editable,
  close,
}: {
  id: string;
  scope: string;
  editable: boolean;
  close: () => void;
}) {
  const client = useQueryClient();
  const path = `/api/accounting/inventory-card?${objectParam(id)}` as const;
  const data = useQuery({
    queryKey: ["apk", scope, "inventory", id],
    queryFn: ({ signal }) =>
      request<{
        card: Record<string, string>;
        revision: number;
        filled: boolean;
      }>(path, { signal }),
  });
  const save = useMutation({
    mutationFn: (card: Record<string, string>) =>
      request(path, {
        method: "PUT",
        body: { expected_revision: data.data!.revision, card },
      }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["apk", scope] });
      close();
    },
  });
  return (
    <Modal
      rootClassName="apk-modal"
      open
      title={`Инвентарная карточка 0504031 · ${id}`}
      width={880}
      footer={null}
      onCancel={() => {
        if (!save.isPending) close();
      }}
    >
      {data.isPending ? (
        <RequestLoading />
      ) : data.isError ? (
        <RequestError error={data.error} retry={() => void data.refetch()} />
      ) : (
        <Form
          layout="vertical"
          size="small"
          initialValues={data.data.card}
          onFinish={(values) => save.mutate(values)}
        >
          {save.isError && <RequestError error={save.error} />}
          {groups.map(([title, fields]) => (
            <Block key={title} title={title}>
              <div className="apk-inventory-fields">
                {Object.entries(fields).map(([field, label]) => (
                  <Form.Item key={field} name={field} label={label}>
                    {field === "short_characteristic" ? (
                      <Input.TextArea readOnly={!editable} />
                    ) : (
                      <Input
                        readOnly={!editable}
                        type={
                          field.endsWith("_date") ||
                          field.endsWith("_until") ||
                          field === "depreciation_start" ||
                          field === "depreciation_end"
                            ? "date"
                            : "text"
                        }
                      />
                    )}
                  </Form.Item>
                ))}
              </div>
            </Block>
          ))}
          {editable && (
            <Button type="primary" htmlType="submit" loading={save.isPending}>
              Сохранить
            </Button>
          )}
        </Form>
      )}
    </Modal>
  );
}
