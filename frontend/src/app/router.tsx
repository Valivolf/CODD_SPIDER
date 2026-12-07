import { useQueryClient } from "@tanstack/react-query";
import { Result } from "antd";
import {
  createContext,
  lazy,
  Suspense,
  useContext,
  useEffect,
  useRef,
} from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthPage } from "../modules/auth/AuthPage";
import type { SessionUser } from "../modules/auth/api";
import {
  accessKey,
  can,
  clearPrivateData,
  useSession,
} from "../modules/auth/session";
import { DashboardPage } from "../modules/statistics/DashboardPage";
import { RequestError, RequestLoading } from "../shared/ui/RequestState";
import { AppLayout } from "./layout/AppLayout";
import {
  additionalNavigation,
  navigation,
  registryPermissions,
} from "./navigation";

const UserContext = createContext<SessionUser | null>(null);
const RegistryPage = lazy(() =>
  import("../modules/apk/RegistryPage").then((module) => ({
    default: module.RegistryPage,
  })),
);

function Home() {
  const user = useContext(UserContext)!;
  if (can(user, "stats.view")) return <Navigate to="/dashboard" replace />;
  const hasSections = [
    ...navigation.flatMap((group) => group.links),
    ...additionalNavigation,
  ].some((link) => can(user, ...link.permissions));
  return (
    <Result
      status={hasSections ? "info" : "403"}
      title={hasSections ? "Рабочие разделы" : "Доступ к разделам ограничен"}
      subTitle={
        hasSections
          ? "Выберите доступный раздел в меню."
          : "Обратитесь к администратору Spider."
      }
    />
  );
}

function DashboardRoute() {
  const user = useContext(UserContext)!;
  if (!can(user, "stats.view"))
    return (
      <Result
        status="403"
        title="Нет доступа к статистике"
        extra={<Link to="/">К рабочим разделам</Link>}
      />
    );
  return <DashboardPage user={user} />;
}

function RegistryRoute() {
  const user = useContext(UserContext)!;
  if (!can(user, ...registryPermissions))
    return <Result status="403" title="Нет доступа к реестру АПК" />;
  return (
    <Suspense fallback={<RequestLoading label="Загрузка реестра АПК…" />}>
      <RegistryPage user={user} />
    </Suspense>
  );
}

function MissingPage() {
  return (
    <Result
      status="404"
      title="Страница не найдена"
      extra={<Link to="/">К рабочим разделам</Link>}
    />
  );
}

export function AppRoutes() {
  const session = useSession();
  const client = useQueryClient();
  const location = useLocation();
  const user = session.data;
  const scope = accessKey(user);
  const previousScope = useRef(scope);
  const saved = location.state?.returnTo;
  const pathname = ["/dashboard", "/apk"].includes(location.pathname)
    ? location.pathname
    : saved?.pathname;
  const search =
    pathname === location.pathname ? location.search : saved?.search;
  const returnTo =
    ["/dashboard", "/apk"].includes(pathname) &&
    typeof search === "string" &&
    (search === "" || search.startsWith("?"))
      ? { pathname, search }
      : undefined;
  const afterAuthentication = returnTo ?? "/";
  const returnState = returnTo && { returnTo };

  useEffect(() => {
    if (previousScope.current !== scope) {
      previousScope.current = scope;
      clearPrivateData(client, scope ?? undefined);
    }
  }, [client, scope]);

  if (session.isPending)
    return (
      <main className="standalone-state">
        <RequestLoading label="Проверяем сессию…" />
      </main>
    );
  if (session.isError)
    return (
      <main className="standalone-state">
        <RequestError
          error={session.error}
          retry={() => void session.refetch()}
        />
      </main>
    );
  if (!user) {
    return location.pathname === "/login" ? (
      <AuthPage />
    ) : (
      <Navigate to="/login" replace state={returnState} />
    );
  }
  if (user.must_change_password) {
    return location.pathname === "/change-password" ? (
      <AuthPage key={user.id} forced />
    ) : (
      <Navigate to="/change-password" replace state={returnState} />
    );
  }

  return (
    <UserContext.Provider value={user}>
      <Routes>
        <Route element={<AppLayout key={user.id} user={user} />}>
          <Route index element={<Home />} />
          <Route path="dashboard" element={<DashboardRoute />} />
          <Route path="apk" element={<RegistryRoute />} />
          <Route
            path="login"
            element={<Navigate to={afterAuthentication} replace />}
          />
          <Route
            path="change-password"
            element={<Navigate to={afterAuthentication} replace />}
          />
          <Route path="*" element={<MissingPage />} />
        </Route>
      </Routes>
    </UserContext.Provider>
  );
}
