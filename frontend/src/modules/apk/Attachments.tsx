import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Image,
  Input,
  Modal,
  Popconfirm,
  Space,
  Upload,
} from "antd";
import { Download, FileText, Upload as UploadIcon } from "lucide-react";
import { createElement, useState, type ReactNode } from "react";
import { request } from "../../shared/api/http";
import { RequestError, RequestLoading } from "../../shared/ui/RequestState";
import {
  currentDay,
  fileBody,
  objectParam,
  type PointFile,
  type PointPhoto,
} from "./api";
import { Block } from "./PointForms";

const previewTags = new Set([
  "p",
  "div",
  "span",
  "table",
  "thead",
  "tbody",
  "tr",
  "td",
  "th",
  "h1",
  "h2",
  "h3",
  "h4",
  "b",
  "strong",
  "i",
  "em",
  "br",
  "ol",
  "ul",
  "li",
  "sup",
  "sub",
  "u",
]);
function previewNode(node: Node, key: number): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent;
  if (!(node instanceof HTMLElement)) return null;
  const tag = node.tagName.toLowerCase();
  if (
    tag === "img" &&
    node instanceof HTMLImageElement &&
    /^data:image\/(?:png|jpeg|gif|webp);base64,/i.test(node.src)
  ) {
    return <img key={key} src={node.src} alt="" />;
  }
  if (!previewTags.has(tag)) return null;
  const children = [...node.childNodes].map(previewNode);
  return tag === "br" ? (
    <br key={key} />
  ) : (
    createElement(tag, { key }, children)
  );
}

function FilePreview({ file, scope, root }: { file: PointFile; scope: string; root: `/api/${string}` }) {
  const url = `${root}/${file.id}/file`;
  const preview = useQuery({
    queryKey: ["apk", scope, "preview", root, file.id],
    queryFn: ({ signal }) =>
      request<{
        kind: string;
        html?: string;
        text?: string;
        note?: string;
        truncated?: boolean;
      }>(`${root}/${file.id}/preview`, { signal }),
    enabled: ["xlsx", "docx", "text"].includes(file.kind),
  });
  if (file.kind === "image")
    return <Image src={url} alt={file.name} preview={false} />;
  if (file.kind === "pdf")
    return (
      <Button href={url} target="_blank" rel="noopener noreferrer">
        Открыть PDF в браузере
      </Button>
    );
  if (!preview.isEnabled)
    return <Button href={`${url}?download=1`}>Скачать файл</Button>;
  if (preview.isPending) return <RequestLoading />;
  if (preview.isError) return <RequestError error={preview.error} />;
  const data = preview.data;
  return (
    <>
      {data.truncated && (
        <Alert type="info" message="Показана часть документа" />
      )}
      {data.html ? (
        <div className="apk-doc-preview">
          {[
            ...new DOMParser().parseFromString(data.html, "text/html").body
              .childNodes,
          ].map(previewNode)}
        </div>
      ) : data.text !== undefined ? (
        <pre className="apk-doc-preview">{data.text}</pre>
      ) : (
        <p>{data.note}</p>
      )}
    </>
  );
}

export function Files({
  id,
  scope,
  files,
  writable,
  removable,
  cardId,
}: {
  id: string;
  scope: string;
  files: PointFile[];
  writable: boolean;
  removable: boolean;
  cardId?: number;
}) {
  const client = useQueryClient();
  const [comment, setComment] = useState("");
  const [selected, setSelected] = useState<PointFile | null>(null);
  const root = cardId === undefined ? "/api/point-files" : "/api/accounting/cards/files";
  const uploadPath = cardId === undefined ? "/api/point-files" : `/api/accounting/cards/${cardId}/files` as const;
  const refresh = async () => {
    if (cardId === undefined) await client.invalidateQueries({ queryKey: ["apk", scope, "card", id] });
    await client.invalidateQueries({ queryKey: ["accounting", scope] });
  };
  const upload = useMutation({
    mutationFn: (files: File[]) =>
      Promise.allSettled(
        files.map((file) =>
          request(uploadPath, {
            method: "POST",
            body: fileBody(file, cardId === undefined ? { point_id: id, comment } : { comment }),
          }),
        ),
      ),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (fileId: number) =>
      request(`${root}/${fileId}`, { method: "DELETE" }),
    onSuccess: refresh,
  });
  const failures =
    upload.data?.filter((item) => item.status === "rejected") || [];
  return (
    <Block title={cardId === undefined ? "Документы и вложения АПК" : "Документы формы 0504031"}>
      {files.map((file) => (
        <div key={file.id} className="apk-file">
          <Button
            type="link"
            size="small"
            icon={<FileText size={14} />}
            onClick={() => setSelected(file)}
          >
            {file.name}
          </Button>
          <span>{file.comment}</span>
          <Button
            size="small"
            aria-label="Скачать"
            icon={<Download size={14} />}
            href={`${root}/${file.id}/file?download=1`}
          />
          {removable && (
            <Popconfirm
              title="Удалить файл?"
              onConfirm={() => remove.mutateAsync(file.id)}
            >
              <Button size="small" danger>
                Удалить
              </Button>
            </Popconfirm>
          )}
        </div>
      ))}
      {!files.length && <p className="apk-note">Вложений пока нет.</p>}
      {writable && (
        <>
          <Input
            size="small"
            aria-label="Комментарий к файлам"
            placeholder="Комментарий к файлам (необязательно)"
            value={comment}
            onChange={(event) => setComment(event.target.value)}
          />
          <Upload
            multiple
            showUploadList={false}
            beforeUpload={(file, list) => {
              if (file.uid === list[0].uid) upload.mutate(list);
              return false;
            }}
          >
            <Button
              size="small"
              loading={upload.isPending}
              icon={<UploadIcon size={14} />}
            >
              Добавить файлы…
            </Button>
          </Upload>
        </>
      )}
      {failures.map((item, index) => (
        <RequestError key={index} error={item.reason} />
      ))}
      {remove.isError && <RequestError error={remove.error} />}
      <Modal
        open={Boolean(selected)}
        title={selected?.name}
        width={860}
        footer={null}
        onCancel={() => setSelected(null)}
        destroyOnHidden
      >
        {selected && <FilePreview file={selected} scope={scope} root={root} />}
      </Modal>
    </Block>
  );
}

export function Photos({
  id,
  scope,
  writable,
  removable,
  taskId,
  initialDate = currentDay(),
}: {
  id: string;
  scope: string;
  writable: boolean;
  removable: boolean;
  taskId?: string;
  initialDate?: string;
}) {
  const client = useQueryClient();
  const [date, setDate] = useState(initialDate);
  const [all, setAll] = useState(false);
  const key = ["apk", scope, "photos", id];
  const photos = useQuery({
    queryKey: key,
    queryFn: ({ signal }) =>
      request<{
        days: {
          date: string;
          photos: (PointPhoto & { imported?: boolean; task_id?: string })[];
        }[];
      }>(`/api/monitoring/photos/point-items?${objectParam(id)}`, { signal }),
    select: (data) => taskId ? { days: data.days.map((day) => ({
      ...day, photos: day.photos.filter((photo) => photo.task_id === taskId),
    })).filter((day) => day.photos.length > 0) } : data,
  });
  const refresh = () => Promise.all([
    client.invalidateQueries({ queryKey: key }),
    client.invalidateQueries({ queryKey: ["monitoring", scope, "photos"] }),
  ]);
  const upload = useMutation({
    mutationFn: (file: File) =>
      request("/api/monitoring/photos/upload", {
        method: "POST",
        body: fileBody(file, { point_id: id, date, ...(taskId ? { task_id: taskId } : {}) }),
      }),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (photoId: number) =>
      request(`/api/monitoring/photos/${photoId}`, { method: "DELETE" }),
    onSuccess: refresh,
  });
  const items = (list: (PointPhoto & { imported?: boolean })[]) => (
    <Image.PreviewGroup>
      <div className="apk-photos">
        {list.map((photo) => (
          <div key={photo.id}>
            <Image
              width={94}
              height={72}
              src={`/api/monitoring/photos/${photo.id}/file`}
              alt={`Фото АПК ${id}`}
            />
            <Button type="link" size="small" href={`/api/monitoring/photos/${photo.id}/file?download=true`}>Скачать</Button>
            {removable && !photo.imported && (
              <Popconfirm
                title="Удалить фото?"
                onConfirm={() => remove.mutateAsync(photo.id)}
              >
                <Button type="link" size="small" danger>
                  Удалить
                </Button>
              </Popconfirm>
            )}
          </div>
        ))}
      </div>
    </Image.PreviewGroup>
  );
  return (
    <Block title="Фото">
      {photos.isPending ? (
        <RequestLoading />
      ) : photos.isError ? (
        <RequestError error={photos.error} />
      ) : photos.data.days.length ? (
        items(photos.data.days.flatMap((day) => day.photos).slice(0, 6))
      ) : (
        <p className="apk-note">Фотографий пока нет.</p>
      )}
      <Space wrap>
        <Button
          disabled={!photos.data?.days.length}
          size="small"
          onClick={() => setAll(true)}
        >
          Все фото по дням
        </Button>
        {writable && (
          <>
            <Input
              type="date"
              aria-label="Дата съёмки"
              size="small"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
            <Upload
              accept="image/*"
              showUploadList={false}
              beforeUpload={(file) => {
                if (date) upload.mutate(file);
                return false;
              }}
            >
              <Button size="small" disabled={!date} loading={upload.isPending}>
                Загрузить фото
              </Button>
            </Upload>
          </>
        )}
      </Space>
      {(upload.isError || remove.isError) && (
        <RequestError error={upload.error || remove.error} />
      )}
      <Modal
        open={all}
        onCancel={() => setAll(false)}
        title="Фото по дням"
        footer={null}
        width={780}
      >
        {photos.data?.days.map((day) => (
          <section key={day.date}>
            <h4>{day.date}</h4>
            {items(day.photos)}
          </section>
        ))}
      </Modal>
    </Block>
  );
}
