import { ApiError } from "./errors";

type Options = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
  responseType?: "blob";
};

export async function request<T>(
  path: `/api/${string}`,
  options: Options = {},
): Promise<T> {
  const timeout = AbortSignal.timeout(45_000);
  const signal = options.signal
    ? AbortSignal.any([options.signal, timeout])
    : timeout;
  const multipart = options.body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method,
      body:
        options.body instanceof FormData
          ? options.body
          : options.body === undefined
            ? undefined
            : JSON.stringify(options.body),
      signal,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(options.body === undefined || multipart
          ? {}
          : { "Content-Type": "application/json" }),
      },
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new ApiError(
      0,
      timeout.aborted
        ? "Сервер не ответил вовремя."
        : "Нет связи с сервером Spider.",
    );
  }

  if (!response.ok) {
    const payload: { detail?: unknown } | null = await response
      .json()
      .catch(() => null);
    const detail =
      typeof payload?.detail === "string"
        ? payload.detail
        : `Ошибка сервера (${response.status}).`;
    throw new ApiError(response.status, detail);
  }

  try {
    return (
      options.responseType === "blob"
        ? await response.blob()
        : await response.json()
    ) as T;
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new ApiError(
      response.status,
      "Сервер вернул ответ в неожиданном формате.",
    );
  }
}
