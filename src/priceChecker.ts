// src/priceChecker.ts
import axios from "axios";
import { getAllActiveAlerts, deactivateAlert, type Alert } from "./alertsDb";
import { Client } from "discord.js";

// ✅ ENDPOINT CORRETO: /v1/assets/all com query parameters
const PENDLE_ASSETS_API = "https://api-v2.pendle.finance/core/v1/assets/all";

// Cache para evitar spam de notificações
const notificationCache = new Set<string>();

// Interface para tipar a resposta da API
interface PendleAsset {
  name: string;
  decimals: number;
  address: string;
  symbol: string;
  tags: string[];
  expiry: string;
  proIcon: string;
  chainId: number;
  price?: {
    usd: number;
    acc: number;
  };
}

interface PendleApiResponse {
  assets: PendleAsset[];
  total: number;
  limit: number;
  skip: number;
}

export function startPriceCheckerJob(client: Client) {
  // Intervalo de 15 segundos = 4 requisições por minuto (bem abaixo do limite de 100 CU/min)
  const CHECK_INTERVAL_MS = 15000; // 15 segundos

  console.log(
    `[Job] 🚀 Iniciando verificação de preços a cada ${
      CHECK_INTERVAL_MS / 1000
    }s`
  );

  setInterval(async () => {
    const activeAlerts = getAllActiveAlerts();
    if (activeAlerts.length === 0) {
      console.log("[Job] 💤 Nenhum alerta ativo no momento");
      return;
    }

    console.log(`[Job] 🔍 Verificando ${activeAlerts.length} alertas...`);

    // 1. Coleta endereços únicos dos alertas ativos
    const uniqueAddresses = [
      ...new Set(activeAlerts.map((a) => a.tokenAddress))
    ];
    console.log(
      `[Job] 📋 Buscando preços para ${uniqueAddresses.length} tokens únicos`
    );

    // 2. Busca assets na API da Pendle usando GET com query parameters
    let assetsData: PendleAsset[] = [];
    try {
      // ✅ Monta os IDs separados por vírgula (formato: 1-0xADDRESS,1-0xADDRESS2,...)
      // chainId 1 = Ethereum Mainnet (ajuste se seus tokens estão em outra chain)
      const CHAIN_ID = 1; // 1=Ethereum, 42161=Arbitrum, etc.
      const idsParam = uniqueAddresses
        .map((addr) => `${CHAIN_ID}-${addr}`)
        .join(",");

      console.log(`[Job] 📡 Fazendo requisição para a API...`);

      const response = await axios.get<PendleApiResponse>(PENDLE_ASSETS_API, {
        params: {
          ids: idsParam, // ✅ IDs no formato chainId-address
          // chainId: CHAIN_ID, // Chain ID
          skip: 0, // Paginação
          limit: 100 // Máximo de resultados
        },
        timeout: 10000,
        headers: {
          Accept: "application/json"
        }
      });

      // Verifica se a resposta tem a estrutura esperada
      if (
        !response.data ||
        !response.data.assets ||
        !Array.isArray(response.data.assets)
      ) {
        console.error("[Job] ❌ Formato de resposta inesperado da API");
        console.error(
          "[Job] Resposta:",
          JSON.stringify(response.data, null, 2)
        );
        return;
      }

      assetsData = response.data.assets;
      console.log(
        `[Job] ✅ ${assetsData.length} assets recebidos da API (total disponível: ${response.data.total})`
      );

      // Debug: mostra os primeiros 3 assets
      assetsData.slice(0, 3).forEach((asset) => {
        const priceUsd = asset.price?.usd ?? 0;
        console.log(
          `[Job] 💰 ${asset.symbol} (${asset.address.substring(
            0,
            10
          )}...) = $${priceUsd.toFixed(6)}`
        );
      });
    } catch (error) {
      if (axios.isAxiosError(error)) {
        console.error("[Job] ❌ Erro ao buscar assets da API Pendle:");
        console.error(`[Job]    Mensagem: ${error.message}`);
        if (error.response) {
          console.error(`[Job]    Status: ${error.response.status}`);
          console.error(
            `[Job]    Data:`,
            JSON.stringify(error.response.data, null, 2)
          );
        }
        if (error.request && !error.response) {
          console.error(
            `[Job]    Sem resposta do servidor (timeout ou conexão falhou)`
          );
        }
      } else {
        console.error("[Job] ❌ Erro desconhecido:", error);
      }
      return;
    }

    // 3. Cria um mapa de endereços -> assets para acesso rápido
    const assetsMap = new Map<string, PendleAsset>();
    assetsData.forEach((asset) => {
      // Normaliza o endereço para lowercase para comparação
      const address = asset.address.toLowerCase();
      assetsMap.set(address, asset);
    });

    // 4. Processa cada alerta
    let alertsChecked = 0;
    let alertsTriggered = 0;

    for (const alert of activeAlerts) {
      alertsChecked++;

      // Normaliza o endereço do alerta para lowercase
      const normalizedAddress = alert.tokenAddress.toLowerCase();
      const asset = assetsMap.get(normalizedAddress);

      if (!asset) {
        console.log(
          `[Job] ⚠️  Asset não encontrado para ${alert.tokenAddress}`
        );
        console.log(
          `[Job]    Alerta ID: ${alert.id} | Tipo: ${alert.alertType}`
        );
        console.log(
          `[Job]    DICA: Verifique se o endereço está correto e se está na chain ID ${1}`
        );
        continue;
      }

      const currentPrice = asset.price?.usd;

      if (!currentPrice || currentPrice <= 0) {
        console.log(
          `[Job] ⚠️  Preço não disponível para ${asset.symbol} (${alert.tokenAddress})`
        );
        continue;
      }

      // Verifica se o preço cruzou o alvo
      const priceCrossed =
        (alert.alertType === "COMPRA" && currentPrice <= alert.targetPrice) ||
        (alert.alertType === "VENDA" && currentPrice >= alert.targetPrice);

      if (priceCrossed) {
        alertsTriggered++;

        // Evita notificar o mesmo alerta mais de uma vez
        const cacheKey = `${alert.id}-${currentPrice.toFixed(6)}`;
        if (notificationCache.has(cacheKey)) {
          console.log(`[Job] 🔕 Alerta ${alert.id} já notificado neste ciclo`);
          continue;
        }
        notificationCache.add(cacheKey);

        // Remove do cache após 2 minutos
        setTimeout(() => notificationCache.delete(cacheKey), 120000);

        // Notifica o usuário e desativa o alerta
        await sendNotification(client, alert, currentPrice, asset.symbol);
        deactivateAlert(alert.id);

        console.log(`[Job] 🔔 ALERTA DISPARADO!`);
        console.log(`[Job]    ID: ${alert.id}`);
        console.log(`[Job]    Token: ${asset.symbol} (${alert.tokenAddress})`);
        console.log(`[Job]    Tipo: ${alert.alertType}`);
        console.log(`[Job]    Alvo: $${alert.targetPrice.toFixed(6)}`);
        console.log(`[Job]    Preço: $${currentPrice.toFixed(6)}`);
      } else {
        const symbol = alert.alertType === "COMPRA" ? "≤" : "≥";
        const status = alert.alertType === "COMPRA" ? ">" : "<";
        console.log(
          `[Job] ⏳ ${asset.symbol} | Preço $${currentPrice.toFixed(
            6
          )} ${status} $${alert.targetPrice.toFixed(6)} (aguardando ${symbol})`
        );
      }
    }

    console.log(
      `[Job] 📊 Resumo: ${alertsChecked} alertas verificados, ${alertsTriggered} disparados`
    );
    console.log(
      `[Job] ⏰ Próxima verificação em ${CHECK_INTERVAL_MS / 1000}s\n`
    );
  }, CHECK_INTERVAL_MS);
}

// Função para enviar a mensagem no Discord
async function sendNotification(
  client: Client,
  alert: Alert,
  currentPrice: number,
  tokenSymbol: string
) {
  try {
    // 1. Busca o canal
    const channel = await client.channels.fetch(alert.channelId);

    // 2. Verifica se é um canal de texto
    if (channel && channel.isTextBased()) {
      // Menciona o usuário
      const mention = `<@${alert.userId}>`;

      // Determina o emoji baseado no tipo de alerta
      const emoji = alert.alertType === "COMPRA" ? "📉" : "📈";
      const action = alert.alertType === "COMPRA" ? "CAIU" : "SUBIU";

      // Calcula a variação percentual
      const diff = currentPrice - alert.targetPrice;
      const variation = ((diff / alert.targetPrice) * 100).toFixed(2);
      const variationSign = diff > 0 ? "+" : "";

      // Endereço resumido (primeiros 6 e últimos 4 caracteres)
      const shortAddress = `${alert.tokenAddress.substring(
        0,
        6
      )}...${alert.tokenAddress.substring(38)}`;

      // Conteúdo da mensagem
      const messageContent =
        `${mention} ${emoji} **ALERTA DE PREÇO ATINGIDO!**\n\n` +
        `**Token:** **${tokenSymbol}** (\`${shortAddress}\`)\n` +
        `**Endereço:** \`${alert.tokenAddress}\`\n` +
        `**Tipo:** ${alert.alertType}\n` +
        `**Preço Alvo:** $${alert.targetPrice.toFixed(6)}\n` +
        `**Preço Atual:** **$${currentPrice.toFixed(6)}**\n` +
        `**Variação:** ${variationSign}${variation}%\n\n` +
        `🎯 O preço **${action}** para o valor esperado!\n` +
        `*Este alerta foi desativado automaticamente.*`;

      // Envia a mensagem
      await channel.send(messageContent);
      console.log(
        `[Notification] ✅ Mensagem enviada para o canal ${alert.channelId}`
      );
    } else {
      console.error(
        `[Notification] ❌ Canal ${alert.channelId} não encontrado ou não é um canal de texto`
      );
    }
  } catch (error) {
    console.error(
      `[Notification] ❌ Erro ao enviar mensagem para o canal ${alert.channelId}:`,
      error
    );
  }
}
