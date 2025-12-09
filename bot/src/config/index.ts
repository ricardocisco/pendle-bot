// src/config/index.ts
import { env } from "process";

export const config = {
  discord: {
    token: env.DISCORD_BOT_TOKEN || "",
    clientId: env.DISCORD_CLIENT_ID || ""
  },
  api: {
    backend: process.env.BACKEND_API_URL || "http://localhost:3001/api"
  },
  server: {
    port: parseInt(process.env.BOT_PORT || "3002"),
    apiKey: process.env.BOT_WEBHOOK_API_KEY || ""
  },
  checker: {
    enabled: process.env.LOCAL_CHECKER_ENABLED === "true" || true, // habilitado por padrão
    intervalMs: parseInt(process.env.CHECKER_INTERVAL_MS || "60000"), // 1 minuto
    apiKey: process.env.PRICE_CHECKER_API_KEY || ""
  }
};
