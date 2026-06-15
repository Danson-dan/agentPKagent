/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: Vite构建配置：React插件、9761端口、API代理到9760
 */

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "/app/",
  server: {
    port: 9761,
    proxy: {
      "/api": "http://localhost:9760",
    },
  },
});
