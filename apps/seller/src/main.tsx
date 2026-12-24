import { StyleProvider } from "@ant-design/cssinjs";
import { QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import ReactDOM from "react-dom/client";
import { App as AntApp, ConfigProvider } from "antd";
import { suggestLanguage } from "../../shared/i18n";
import { queryClient } from "../../shared/useLoad";
import App from "./App";
import "./index.css";

suggestLanguage(navigator.language);

const theme = {
  token: {
    colorPrimary: "#1f4d3a",
    colorInfo: "#1f4d3a",
    colorLink: "#1f4d3a",
    colorSuccess: "#0b7a53",
    colorWarning: "#9a6512",
    colorError: "#9c3a28",
    colorText: "#26302b",
    colorTextSecondary: "#696558",
    colorBorder: "#d8cfbb",
    colorBorderSecondary: "#e4dccb",
    colorBgContainer: "#fffdf8",
    colorBgElevated: "#fffdf8",
    borderRadius: 8,
    borderRadiusLG: 12,
    controlHeight: 38,
    fontSize: 15,
    fontFamily: '"Hanken Grotesk Variable", "Noto Sans Ethiopic", system-ui, sans-serif',
  },
  components: { Table: { headerBg: "transparent", headerColor: "#696558", rowHoverBg: "#f7f3ea" } },
};

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <StyleProvider layer>
      <ConfigProvider theme={theme}>
        <AntApp>
          <QueryClientProvider client={queryClient}>
            <App />
          </QueryClientProvider>
        </AntApp>
      </ConfigProvider>
    </StyleProvider>
  </React.StrictMode>,
);
