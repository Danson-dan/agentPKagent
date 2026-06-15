/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 前端入口：React 19 + React Router + Tailwind CSS，挂载App组件
 */

import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter basename="/app">
      <App />
    </BrowserRouter>
  </React.StrictMode>
);
