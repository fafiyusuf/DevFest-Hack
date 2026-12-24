import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { startTelegram } from "./telegram";
import "./index.css";

startTelegram();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
