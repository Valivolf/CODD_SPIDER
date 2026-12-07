import { createRoot } from "react-dom/client";
import "antd/dist/reset.css";
import "./shared/styles/app.css";
import { Providers } from "./app/providers";
import { AppRoutes } from "./app/router";

createRoot(document.getElementById("root")!).render(
  <Providers>
    <AppRoutes />
  </Providers>,
);
