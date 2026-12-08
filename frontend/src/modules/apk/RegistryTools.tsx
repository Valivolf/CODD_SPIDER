import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Checkbox, Input, Modal, Space, Upload } from "antd";
import { useState } from "react";
import { request } from "../../shared/api/http";
import { RequestError } from "../../shared/ui/RequestState";
import { invalidateSimData } from "../sim/api";
import { verificationKey } from "../verification/api";
import { downloadBlob, fileBody } from "./api";

type ImportResult = {
  created?: number;
  updated?: number;
  inserted?: number;
  skipped?: number;
  warnings?: string[];
  errors?: string[];
  row_errors?: string[];
  dry_run: boolean;
  can_apply: boolean;
  plan: string;
  created_ids: string[];
  updated_ids: string[];
};

export function ImportDialog({
  scope,
  close,
}: {
  scope: string;
  close: () => void;
}) {
  const client = useQueryClient();
  const [file, setFile] = useState<File>();
  const upload = useMutation({
    mutationFn: ({ file, plan }: { file: File; plan?: string }) =>
      request<ImportResult>(`/api/excel/import?${plan ? `plan=${encodeURIComponent(plan)}` : "dry_run=true"}`, {
        method: "POST",
        body: fileBody(file),
      }),
    onSuccess: (result) => {
      if (!result.dry_run && result.can_apply) {
        return Promise.all([invalidateSimData(client, scope), client.invalidateQueries({ queryKey: verificationKey(scope) })]);
      }
    },
  });
  const preview = upload.data?.dry_run ? upload.data : undefined;
  return (
    <Modal
      rootClassName="apk-modal"
      open
      title="Импорт реестра АПК"
      footer={null}
      onCancel={() => {
        if (!upload.isPending) close();
      }}
    >
      <Space wrap>
        <Button href="/api/excel/template">Скачать шаблон</Button>
        <Upload
          accept=".xlsx"
          showUploadList={false}
          beforeUpload={(file) => {
            setFile(file);
            upload.mutate({ file });
            return false;
          }}
        >
          <Button loading={upload.isPending}>
            Проверить Excel
          </Button>
        </Upload>
        {file && preview?.can_apply && (
          <Button type="primary" disabled={upload.isPending} onClick={() => upload.mutate({ file, plan: preview.plan })}>
            Применить изменения
          </Button>
        )}
      </Space>
      {upload.isError && <RequestError error={upload.error} />}
      {upload.data && (
        <div className="apk-import-result" role="status">
          {upload.data.dry_run && <Alert type="info" message="Предпросмотр. Проверьте перечень АПК перед применением." />}
          {!!upload.data.created_ids.length && <p>Новые АПК: {upload.data.created_ids.join(", ")}</p>}
          {!!upload.data.updated_ids.length && <p>Изменяемые АПК: {upload.data.updated_ids.join(", ")}</p>}
          {Object.entries(upload.data)
            .filter(([, value]) => typeof value === "number")
            .map(([key, value]) => (
              <p key={key}>
                {(
                  {
                    created: "Создано",
                    added: "Добавлено",
                    updated: "Обновлено",
                    inserted: "Добавлено",
                    skipped: "Пропущено",
                  } as Record<string, string>
                )[key] || key}
                : {value}
              </p>
            ))}
          {[
            ...(upload.data.warnings || []),
            ...(upload.data.errors || []),
            ...(upload.data.row_errors || []),
          ].map((warning, index) => (
            <p key={index}>{warning}</p>
          ))}
        </div>
      )}
    </Modal>
  );
}

export function RegistryCheck({
  scope,
  open,
}: {
  scope: string;
  open?: (id: string) => void;
}) {
  const [text, setText] = useState("");
  const [selected, setSelected] = useState<string[]>();
  const columns = useQuery({
    queryKey: ["apk", scope, "check-columns"],
    queryFn: ({ signal }) =>
      request<{ key: string; label: string; default: boolean }[]>(
        "/api/check/columns",
        { signal },
      ),
  });
  const check = useMutation({
    mutationFn: (text: string) =>
      request<{
        items: {
          point_id?: string;
          query?: string;
          address?: string;
          status?: string;
          summary?: string;
          found?: boolean;
        }[];
        stats: {
          total: number;
          found: number;
          missing: number;
          ambiguous: number;
        };
        truncated: boolean;
        max_items: number;
      }>("/api/check", { method: "POST", body: { text } }),
  });
  const exportFile = useMutation({
    mutationFn: () =>
      request<Blob>("/api/check/export", {
        method: "POST",
        responseType: "blob",
        body: {
          text,
          columns:
            selected ||
            columns.data
              ?.filter((column) => column.default)
              .map((column) => column.key),
        },
      }),
    onSuccess: (blob) => downloadBlob(blob, "proverka-apk.xlsx"),
  });
  return (
    <section className="apk-panel apk-filter">
      <h2>Проверка комплексов</h2>
      <Input.TextArea
        aria-label="Номера комплексов"
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          check.reset();
        }}
        rows={5}
        placeholder="Введите номера комплексов через пробел или с новой строки"
      />
      <Space wrap>
        <Button
          type="primary"
          disabled={!text.trim()}
          loading={check.isPending}
          onClick={() => check.mutate(text)}
        >
          Проверить
        </Button>
        <Button
          disabled={!text.trim() || !columns.data || selected?.length === 0}
          loading={exportFile.isPending}
          onClick={() => exportFile.mutate()}
        >
          Экспорт в Excel
        </Button>
      </Space>
      {columns.data && (
        <details>
          <summary>Столбцы выгрузки</summary>
          <Checkbox.Group
            value={
              selected ||
              columns.data.filter((c) => c.default).map((c) => c.key)
            }
            options={columns.data.map((c) => ({
              label: c.label,
              value: c.key,
            }))}
            onChange={setSelected}
          />
        </details>
      )}
      {(check.isError || exportFile.isError || columns.isError) && (
        <RequestError
          error={check.error || exportFile.error || columns.error}
        />
      )}
      {check.data && (
        <>
          <p>
            Проверено: {check.data.stats.total} · найдено:{" "}
            {check.data.stats.found} · не найдено: {check.data.stats.missing} ·
            неоднозначно: {check.data.stats.ambiguous}
          </p>
          {check.data.truncated && (
            <Alert
              type="warning"
              message={`Обработаны первые ${check.data.max_items} записей`}
            />
          )}
          <div className="apk-table-scroll">
            <table className="apk-table">
              <thead>
                <tr>
                  <th>АПК</th>
                  <th>Адрес</th>
                  <th>Состояние</th>
                  <th>Результат</th>
                </tr>
              </thead>
              <tbody>
                {check.data.items.map((row, i) => (
                  <tr key={i}>
                    <td>
                      {row.point_id && row.found && open ? (
                        <button
                          className="apk-point-link"
                          onClick={() => open(row.point_id!)}
                        >
                          {row.point_id}
                        </button>
                      ) : (
                        row.point_id || row.query || "—"
                      )}
                    </td>
                    <td>{row.address}</td>
                    <td>{row.status}</td>
                    <td>{row.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
