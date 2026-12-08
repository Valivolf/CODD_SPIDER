import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { accessRejected } from "../../shared/api/http";
import { currentUser, type SessionUser } from "./api";

export const sessionKey = ["session"] as const;

export function useSession() {
  const client = useQueryClient();
  useEffect(() => {
    const reject = (event: Event) => {
      if ((event as CustomEvent<number>).detail === 401) {
        void client.cancelQueries({ queryKey: sessionKey });
        clearPrivateData(client);
        client.setQueryData(sessionKey, null);
      } else {
        void client.invalidateQueries({ queryKey: sessionKey });
      }
    };
    window.addEventListener(accessRejected, reject);
    return () => window.removeEventListener(accessRejected, reject);
  }, [client]);
  return useQuery({
    queryKey: sessionKey,
    queryFn: ({ signal }) => currentUser(signal),
    refetchInterval: 10_000,
    refetchOnWindowFocus: "always",
  });
}

export function can(user: SessionUser, ...permissions: string[]) {
  return (
    user.permissions.includes("*") ||
    permissions.some((permission) => user.permissions.includes(permission))
  );
}

export function accessKey(user: SessionUser | null | undefined) {
  return user
    ? JSON.stringify([
        user.id,
        user.role,
        user.must_change_password,
        user.permissions,
        user.access,
      ])
    : null;
}

export function clearPrivateData(client: QueryClient, retainScope?: string) {
  client.removeQueries({
    predicate: (query) =>
      query.queryKey[0] !== sessionKey[0] &&
      (retainScope === undefined || query.queryKey[1] !== retainScope),
  });
}
