import axios from "axios";
import { Client } from "discord.js";

const PENDLE_PRICES_API = "https://api-v2.pendle.finance/core/v1/prices/assets";
const BACKEND_API = process.env.BACKEND_API_URL || "http://localhost:3001/api";

interface PendlePricesResponse {
  prices: { [key: string]: number };
  total: number;
  skip: number;
}

export interface Alert {
  id: string;
  userId: string;
  channelId: string;
  tokenAddress: string;
  tokenSymbol?: string;
  targetPrice: number;
  alertType: "COMPRA" | "VENDA";
  isActive: boolean;
}

const recentlyNotified = new Set<string>();

export function startPriceCheckerJob(client: Client) {
  const CHECK_INTERVAL_MS = 15000; // 15 segundos

  console.log(
    `[Job] 🚀 Verificação de preços a cada ${CHECK_INTERVAL_MS / 1000}s`
  );
  console.log(`[Job] 🔗 Backend API: ${BACKEND_API}`);

  setInterval(async () => {
    try {
      await checkPricesAndNotify(client);
    } catch (error) {
      console.error("[Job] ❌ Erro crítico:", error);
    }
  }, CHECK_INTERVAL_MS);
}

async function checkPricesAndNotify(client: Client) {
  // 1️⃣ Busca alertas ativos do backend
  let activeAlerts: Alert[] = [];

  try {
    const response = await axios.get(`${BACKEND_API}/alerts`, {
      params: { isActive: true },
      timeout: 5000
    });
    activeAlerts = response.data;
  } catch (error) {
    console.error("[Job] ❌ Erro ao buscar alertas:", error);
    return;
  }

  if (activeAlerts.length === 0) {
    console.log("[Job] 💤 Nenhum alerta ativo");
    return;
  }

  console.log(`[Job] 🔍 Verificando ${activeAlerts.length} alertas...`);

  // 2️⃣ Coleta endereços únicos
  const uniqueAddresses = [...new Set(activeAlerts.map((a) => a.tokenAddress))];

  // 3️⃣ Busca preços da Pendle
  let pricesData: { [key: string]: number } = {};

  try {
    const CHAIN_ID = 1;
    const idsParam = uniqueAddresses
      .map((addr) => `${CHAIN_ID}-${addr}`)
      .join(",");

    const response = await axios.get<PendlePricesResponse>(PENDLE_PRICES_API, {
      params: { ids: idsParam, chainId: CHAIN_ID },
      timeout: 10000
    });

    if (!response.data?.prices) {
      console.error("[Job] ❌ Resposta inválida da API");
      return;
    }

    pricesData = response.data.prices;
    console.log(`[Job] ✅ ${Object.keys(pricesData).length} preços recebidos`);
  } catch (error) {
    console.error("[Job] ❌ Erro ao buscar preços:", error);
    return;
  }

  // 4️⃣ Verifica cada alerta
  let checked = 0;
  let triggered = 0;

  for (const alert of activeAlerts) {
    checked++;

    const CHAIN_ID = 1;
    const priceKey = `${CHAIN_ID}-${alert.tokenAddress}`;
    const currentPrice = pricesData[priceKey];

    if (!currentPrice || currentPrice <= 0) {
      console.log(`[Job] ⚠️  Preço não disponível: ${alert.tokenAddress}`);
      continue;
    }

    // Verifica se atingiu o alvo
    const shouldTrigger =
      (alert.alertType === "COMPRA" && currentPrice <= alert.targetPrice) ||
      (alert.alertType === "VENDA" && currentPrice >= alert.targetPrice);

    if (shouldTrigger) {
      triggered++;

      // Anti-spam: verifica cache local
      if (recentlyNotified.has(alert.id)) {
        console.log(`[Job] 🔕 Alerta ${alert.id} já notificado recentemente`);
        continue;
      }

      // Marca como notificado (expira em 2 minutos)
      recentlyNotified.add(alert.id);
      setTimeout(() => recentlyNotified.delete(alert.id), 120000);

      // Envia notificação
      const sent = await sendNotification(client, alert, currentPrice);

      if (sent) {
        // Desativa o alerta
        try {
          await axios.post(
            `${BACKEND_API}/alerts/${alert.id}/deactivate`,
            {},
            { timeout: 5000 }
          );

          // 📝 OPCIONAL: Registra no histórico (se você quiser)
          await axios.post(
            `${BACKEND_API}/notifications`,
            {
              alertId: alert.id,
              triggeredPrice: currentPrice
            },
            { timeout: 5000 }
          );

          console.log(`[Job] 🔔 ALERTA DISPARADO!`);
          console.log(
            `[Job]    Token: ${alert.tokenSymbol || alert.tokenAddress}`
          );
          console.log(
            `[Job]    Alvo: $${alert.targetPrice} → Atual: $${currentPrice}`
          );
        } catch (error) {
          console.error("[Job] ❌ Erro ao desativar alerta:", error);
        }
      }
    } else {
      // Log de progresso
      const symbol = alert.alertType === "COMPRA" ? "≤" : "≥";
      const status = alert.alertType === "COMPRA" ? ">" : "<";
      const label =
        alert.tokenSymbol || alert.tokenAddress.substring(0, 10) + "...";

      console.log(
        `[Job] ⏳ ${label} | $${currentPrice.toFixed(
          6
        )} ${status} $${alert.targetPrice.toFixed(6)}`
      );
    }
  }

  console.log(`[Job] 📊 ${checked} verificados, ${triggered} disparados\n`);
}

async function sendNotification(
  client: Client,
  alert: Alert,
  currentPrice: number
): Promise<boolean> {
  try {
    const channel = await client.channels.fetch(alert.channelId);

    if (!channel?.isTextBased()) {
      console.error(`[Notif] ❌ Canal ${alert.channelId} inválido`);
      return false;
    }

    const mention = `<@${alert.userId}>`;
    const emoji = alert.alertType === "COMPRA" ? "📉" : "📈";
    const action = alert.alertType === "COMPRA" ? "CAIU" : "SUBIU";

    const diff = currentPrice - alert.targetPrice;
    const variation = ((diff / alert.targetPrice) * 100).toFixed(2);
    const variationSign = diff > 0 ? "+" : "";

    const shortAddr = `${alert.tokenAddress.substring(
      0,
      6
    )}...${alert.tokenAddress.slice(-4)}`;
    const tokenLabel = alert.tokenSymbol
      ? `**${alert.tokenSymbol}** (\`${shortAddr}\`)`
      : `\`${shortAddr}\``;

    const message =
      `${mention} ${emoji} **ALERTA DE PREÇO ATINGIDO!**\n\n` +
      `**Token:** ${tokenLabel}\n` +
      `**Tipo:** ${alert.alertType}\n` +
      `**Preço Alvo:** $${alert.targetPrice.toFixed(6)}\n` +
      `**Preço Atual:** **$${currentPrice.toFixed(6)}**\n` +
      `**Variação:** ${variationSign}${variation}%\n\n` +
      `🎯 O preço **${action}** para o valor esperado!\n` +
      `*Este alerta foi desativado automaticamente.*`;

    await channel.send(message);
    console.log(`[Notif] ✅ Enviado para canal ${alert.channelId}`);
    return true;
  } catch (error) {
    console.error(`[Notif] ❌ Erro ao enviar:`, error);
    return false;
  }
}
