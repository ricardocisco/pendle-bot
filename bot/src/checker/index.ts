// src/checker/index.ts
// Checker local de APY - roda no bot sem depender do GitHub Actions

import { Client } from "discord.js";
import { config } from "../config";
import { sendAlertNotification, type TriggeredAlert } from "../server";
import axios from "axios";

interface CheckResponse {
  success: boolean;
  checked: number;
  triggered: TriggeredAlert[];
  reactivated: number;
  timestamp: string;
}

export function startLocalChecker(client: Client): void {
  const intervalMs = config.checker?.intervalMs || 60000; // 1 minuto padrão

  console.log(`[Checker] 🚀 Checker local iniciado (intervalo: ${intervalMs / 1000}s)`);
  console.log(`[Checker] 🔗 Backend: ${config.api.backend}`);

  // Primeira execução após 5 segundos (dar tempo do bot conectar)
  setTimeout(() => checkAndNotify(client), 5000);

  // Intervalo regular
  setInterval(() => checkAndNotify(client), intervalMs);
}

async function checkAndNotify(client: Client): Promise<void> {
  try {
    console.log(`[Checker] 🔍 Verificando APYs...`);

    const response = await axios.post<CheckResponse>(
      `${config.api.backend}/price-checker/check`,
      {},
      {
        headers: {
          "Content-Type": "application/json",
          "x-api-key": config.checker?.apiKey || ""
        },
        timeout: 30000
      }
    );

    const { checked, triggered, reactivated } = response.data;

    // Log de status
    if (triggered.length === 0 && reactivated === 0) {
      console.log(`[Checker] 💤 ${checked} mercados verificados, nenhuma ação`);
    } else {
      if (reactivated > 0) {
        console.log(`[Checker] 🔄 ${reactivated} alertas reativados`);
      }
    }

    // Envia notificações para alertas disparados
    if (triggered.length > 0) {
      console.log(`[Checker] 🔔 ${triggered.length} alertas disparados!`);

      for (const alert of triggered) {
        const success = await sendAlertNotification(client, alert);
        if (success) {
          console.log(`[Checker] ✅ Notificação enviada: ${alert.marketName || alert.marketAddress}`);
        }
      }
    }
  } catch (error) {
    if (axios.isAxiosError(error)) {
      if (error.code === "ECONNREFUSED") {
        console.error(`[Checker] ❌ Backend offline (${config.api.backend})`);
      } else if (error.response?.status === 401) {
        console.error(`[Checker] ❌ API Key inválida`);
      } else {
        console.error(`[Checker] ❌ Erro: ${error.message}`);
      }
    } else {
      console.error(`[Checker] ❌ Erro:`, error);
    }
  }
}
