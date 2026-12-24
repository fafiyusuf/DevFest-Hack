import { QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { suggestLanguage } from "../../shared/i18n";
import { queryClient } from "../../shared/useLoad";
import { languageCode, startTelegram } from "./telegram";
import "./index.css";

startTelegram();
suggestLanguage(languageCode ?? navigator.language);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </React.StrictMode>,
);
