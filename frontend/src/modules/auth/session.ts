import { useQuery, type QueryClient } from "@tanstack/react-query";
import { currentUser, type SessionUser } from "./api";

export const sessionKey = ["session"] as const;

export function useSession() {
  return useQuery({
    queryKey: sessionKey,
    queryFn: ({ signal }) => currentUser(signal),
    refetchInterval: 60_000,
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
