import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App, ConfigProvider, type ThemeConfig } from "antd";
import ruRU from "antd/locale/ru_RU";
import type { PropsWithChildren } from "react";
import { BrowserRouter } from "react-router-dom";

const queries = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 15_000 } },
});

const theme: ThemeConfig = {
  token: {
    colorPrimary: "#1f6fb2",
    colorText: "#1c2733",
    colorBgLayout: "#f2f4f7",
    borderRadius: 8,
    fontFamily: '"Segoe UI", Arial, sans-serif',
    fontSize: 14,
  },
  components: {
    Menu: {
      darkItemBg: "#1f3a5f",
      darkItemSelectedBg: "#2c4f80",
      darkItemHoverBg: "#2e486b",
      darkItemColor: "#cfdcee",
      darkGroupTitleColor: "#9aa7b8",
      itemHeight: 40,
      itemMarginBlock: 0,
      itemMarginInline: 0,
      itemBorderRadius: 0,
    },
  },
};

export function Providers({ children }: PropsWithChildren) {
  return (
    <ConfigProvider locale={ruRU} theme={theme}>
      <App>
        <QueryClientProvider client={queries}>
          <BrowserRouter basename="/app">{children}</BrowserRouter>
        </QueryClientProvider>
      </App>
    </ConfigProvider>
  );
}
