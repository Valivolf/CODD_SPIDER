import { Alert, Button, Spin } from "antd";
import { errorMessage } from "../api/errors";

export function RequestLoading({ label = "Загрузка…" }: { label?: string }) {
  return (
    <div className="request-state" role="status">
      <Spin size="small" /> {label}
    </div>
  );
}

export function RequestError({
  error,
  retry,
}: {
  error: unknown;
  retry?: () => void;
}) {
  return (
    <Alert
      showIcon
      type="error"
      message={errorMessage(error)}
      action={
        retry && (
          <Button size="small" onClick={retry}>
            Повторить
          </Button>
        )
      }
    />
  );
}
