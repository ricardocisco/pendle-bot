// src/server/index.ts
// Servidor HTTP para receber webhooks do GitHub Action

import { Client, TextChannel, EmbedBuilder } from "discord.js";
import { config } from "../config";

export interface TriggeredAlert {
  alertId: string;
  userId: string;
  channelId: string;
  guildId: string | null;
  marketAddress: string;
  marketName: string | null;
  targetApy: number;
  currentApy: number;
  alertType: "ACIMA" | "ABAIXO";
}

interface WebhookPayload {
  triggered: TriggeredAlert[];
  timestamp: string;
}

export function startNotificationServer(client: Client): void {
  const port = config.server.port;
  const apiKey = config.server.apiKey;

  const server = Bun.serve({
    port,
    async fetch(req: Request) {
      const url = new URL(req.url);

      // Health check
      if (url.pathname === "/health" && req.method === "GET") {
        return Response.json({ status: "ok", bot: client.user?.tag });
      }

      // Webhook para receber alertas do GitHub Action
      if (url.pathname === "/webhook/alerts" && req.method === "POST") {
        // Validação de API Key
        const authHeader = req.headers.get("x-api-key");
        if (apiKey && authHeader !== apiKey) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }

        try {
          const payload = (await req.json()) as WebhookPayload;
          const { triggered } = payload;

          if (!triggered || triggered.length === 0) {
            return Response.json({ success: true, sent: 0 });
          }

          console.log(`[Webhook] 📥 Recebido ${triggered.length} alertas`);

          let sent = 0;
          for (const alert of triggered) {
            const success = await sendAlertNotification(client, alert);
            if (success) sent++;
          }

          console.log(`[Webhook] ✅ ${sent}/${triggered.length} notificações enviadas`);
          return Response.json({ success: true, sent, total: triggered.length });
        } catch (error) {
          console.error("[Webhook] ❌ Erro:", error);
          return Response.json({ error: "Invalid payload" }, { status: 400 });
        }
      }

      return Response.json({ error: "Not found" }, { status: 404 });
    }
  });

  console.log(`🌐 Servidor webhook rodando na porta ${server.port}`);
}

export async function sendAlertNotification(
  client: Client,
  alert: TriggeredAlert
): Promise<boolean> {
  try {
    const channel = await client.channels.fetch(alert.channelId);

    if (!channel?.isTextBased() || !("send" in channel)) {
      console.error(`[Notif] ❌ Canal ${alert.channelId} inválido`);
      return false;
    }

    const textChannel = channel as TextChannel;

    // Converte decimal para porcentagem
    const targetApyPercent = (alert.targetApy * 100).toFixed(2);
    const currentApyPercent = (alert.currentApy * 100).toFixed(2);
    const diff = ((alert.currentApy - alert.targetApy) * 100).toFixed(2);
    const diffSign = parseFloat(diff) >= 0 ? "+" : "";

    const emoji = alert.alertType === "ACIMA" ? "📈" : "📉";
    const action = alert.alertType === "ACIMA" ? "SUBIU" : "CAIU";
    const color = alert.alertType === "ACIMA" ? 0x00ff00 : 0xff6600;

    const shortAddr = `${alert.marketAddress.substring(0, 6)}...${alert.marketAddress.slice(-4)}`;

    const embed = new EmbedBuilder()
      .setColor(color)
      .setTitle(`${emoji} Alerta de APY Atingido!`)
      .addFields(
        {
          name: "Mercado",
          value: alert.marketName
            ? `**${alert.marketName}**\n\`${shortAddr}\``
            : `\`${shortAddr}\``,
          inline: false
        },
        {
          name: "Condição",
          value: `APY ${alert.alertType === "ACIMA" ? "≥" : "≤"} ${targetApyPercent}%`,
          inline: true
        },
        { name: "APY Atual", value: `**${currentApyPercent}%**`, inline: true },
        { name: "Diferença", value: `${diffSign}${diff}%`, inline: true }
      )
      .setFooter({ text: `🎯 O APY ${action} para o valor esperado!` })
      .setTimestamp();

    // Envia com menção ao usuário
    await textChannel.send({
      content: `<@${alert.userId}>`,
      embeds: [embed]
    });

    console.log(`[Notif] ✅ Enviado para ${alert.userId} no canal ${alert.channelId}`);
    return true;
  } catch (error) {
    console.error(`[Notif] ❌ Erro ao enviar para ${alert.channelId}:`, error);
    return false;
  }
}
