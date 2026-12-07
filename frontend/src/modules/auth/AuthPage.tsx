import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Card, Form, Input } from "antd";
import { Activity } from "lucide-react";
import { changePassword, login } from "./api";
import { clearPrivateData, sessionKey } from "./session";
import { RequestError } from "../../shared/ui/RequestState";

export function AuthPage({ forced = false }: { forced?: boolean }) {
  const client = useQueryClient();
  const signIn = useMutation({
    mutationFn: login,
    gcTime: 0,
    onSuccess: async (user) => {
      clearPrivateData(client);
      await client.cancelQueries({ queryKey: sessionKey });
      client.setQueryData(sessionKey, user);
      await client.invalidateQueries({ queryKey: sessionKey });
    },
  });
  const password = useMutation({
    mutationFn: changePassword,
    gcTime: 0,
    onSuccess: async () => {
      await client.cancelQueries({ queryKey: sessionKey });
      await client.invalidateQueries({ queryKey: sessionKey });
    },
  });

  return (
    <main className="auth-page">
      <Card className="auth-card">
        <div className="auth-brand">
          <Activity size={21} /> ЦОДД <span>Spider</span>
        </div>
        <h1>{forced ? "Смена временного пароля" : "Вход в Spider"}</h1>
        {(forced ? password.error : signIn.error) && (
          <RequestError error={forced ? password.error : signIn.error} />
        )}
        {forced ? (
          <Form
            layout="vertical"
            requiredMark={false}
            onFinish={(values) => password.mutate(values)}
          >
            <Form.Item
              name="current_password"
              label="Текущий пароль"
              rules={[{ required: true, message: "Введите текущий пароль" }]}
            >
              <Input.Password autoComplete="current-password" />
            </Form.Item>
            <Form.Item
              name="new_password"
              label="Новый пароль"
              rules={[{ required: true, message: "Введите новый пароль" }]}
            >
              <Input.Password autoComplete="new-password" />
            </Form.Item>
            <Button
              type="primary"
              htmlType="submit"
              loading={password.isPending}
              block
            >
              Сменить пароль
            </Button>
          </Form>
        ) : (
          <Form
            layout="vertical"
            requiredMark={false}
            onFinish={(values) => signIn.mutate(values)}
          >
            <Form.Item
              name="username"
              label="Логин"
              rules={[
                { required: true, whitespace: true, message: "Введите логин" },
              ]}
            >
              <Input autoComplete="username" autoFocus />
            </Form.Item>
            <Form.Item
              name="password"
              label="Пароль"
              rules={[{ required: true, message: "Введите пароль" }]}
            >
              <Input.Password autoComplete="current-password" />
            </Form.Item>
            <Button
              type="primary"
              htmlType="submit"
              loading={signIn.isPending}
              block
            >
              Войти
            </Button>
          </Form>
        )}
        <a className="auth-legacy" href={forced ? "/" : "/login"}>
          Открыть прежний интерфейс
        </a>
      </Card>
    </main>
  );
}
