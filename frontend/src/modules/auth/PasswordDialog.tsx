import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Form, Input, Modal, Space } from "antd";
import { RequestError } from "../../shared/ui/RequestState";
import { changePassword } from "./api";
import { sessionKey } from "./session";

type Fields = Parameters<typeof changePassword>[0] & { confirmation: string };
export function PasswordDialog({ close, minimum }: { close: () => void; minimum?: number }) {
  const client = useQueryClient();
  const mutation = useMutation({ mutationFn: changePassword, onSuccess() {
    void client.invalidateQueries({ queryKey: sessionKey });
    close();
  } });
  return <Modal open onCancel={close} title="Сменить пароль" width={560} footer={null} maskClosable={!mutation.isPending}>
    {mutation.error && <RequestError error={mutation.error} />}
    <Form<Fields> layout="vertical" onFinish={({ current_password, new_password }) => mutation.mutate({ current_password, new_password })}>
      <Form.Item name="current_password" label="Текущий пароль" rules={[{ required: true }]}><Input.Password visibilityToggle={false} autoComplete="current-password" /></Form.Item>
      <Form.Item name="new_password" label="Новый пароль" rules={[{ required: true, min: minimum }]}><Input.Password visibilityToggle={false} autoComplete="new-password" /></Form.Item>
      <Form.Item name="confirmation" label="Повторите новый пароль" dependencies={["new_password"]} rules={[
        { required: true },
        ({ getFieldValue }) => ({ validator: (_, value) => value === getFieldValue("new_password") ? Promise.resolve() : Promise.reject(new Error("Пароли не совпадают")) }),
      ]}><Input.Password visibilityToggle={false} autoComplete="new-password" /></Form.Item>
      <Space><Button onClick={close}>Отмена</Button><Button type="primary" htmlType="submit" loading={mutation.isPending}>Сохранить</Button></Space>
    </Form>
  </Modal>;
}
