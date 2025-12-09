// src/commands/meusalertas.ts
import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  EmbedBuilder
} from "discord.js";
import axios from "axios";
import { config } from "../config";
import type { Alert } from "../types";

export const data = new SlashCommandBuilder()
  .setName("meusalertas")
  .setDescription("Lista todos os seus alertas de APY")
  .addBooleanOption((option) =>
    option
      .setName("todos")
      .setDescription("Mostrar também alertas inativos (aguardando reativação)")
      .setRequired(false)
  );

export async function execute(
  interaction: ChatInputCommandInteraction
): Promise<void> {
  await interaction.deferReply({ ephemeral: true });

  const showAll = interaction.options.getBoolean("todos") || false;

  try {
    const response = await axios.get<Alert[]>(`${config.api.backend}/alerts`, {
      params: {
        userId: interaction.user.id,
        ...(showAll ? {} : { isActive: "true" })
      },
      timeout: 5000
    });

    const alerts = response.data;

    if (alerts.length === 0) {
      await interaction.editReply({
        content: showAll 
          ? "📭 Você não tem nenhum alerta cadastrado.\n\nUse `/alerta` para criar um novo!"
          : "📭 Você não tem alertas ativos no momento.\n\nUse `/meusalertas todos:True` para ver alertas inativos ou `/alerta` para criar um novo!"
      });
      return;
    }

    const activeAlerts = alerts.filter(a => a.isActive);
    const inactiveAlerts = alerts.filter(a => !a.isActive);

    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle("🔔 Seus Alertas de APY")
      .setDescription(
        showAll
          ? `**${activeAlerts.length}** ativo(s) | **${inactiveAlerts.length}** aguardando reativação`
          : `Você tem **${alerts.length}** alerta(s) ativo(s)`
      )
      .setTimestamp();

    for (const alert of alerts.slice(0, 15)) {
      const marketName = alert.market?.name || "Mercado";
      const shortAddr = alert.market?.address 
        ? `${alert.market.address.substring(0, 6)}...${alert.market.address.slice(-4)}`
        : "N/A";
      
      const statusEmoji = alert.isActive ? "🟢" : "🟡";
      const typeEmoji = alert.alertType === "ACIMA" ? "📈" : "📉";
      const condition = alert.alertType === "ACIMA" ? "≥" : "≤";
      const apyPercent = (alert.targetApy * 100).toFixed(2);
      const status = alert.isActive ? "Monitorando" : "Aguardando";

      embed.addFields({
        name: `${statusEmoji} ${typeEmoji} ${marketName}`,
        value: `APY ${condition} **${apyPercent}%**\n\`${shortAddr}\`\n${status} | ID: \`${alert.id.slice(-6)}\``,
        inline: true
      });
    }

    if (alerts.length > 15) {
      embed.setFooter({
        text: `Mostrando 15 de ${alerts.length} alertas`
      });
    } else {
      embed.setFooter({
        text: "🟢 Monitorando | 🟡 Disparado (reativa quando APY voltar)"
      });
    }

    await interaction.editReply({ embeds: [embed] });
  } catch (error) {
    console.error(`[MeusAlertas] ❌ Erro:`, error);
    await interaction.editReply({
      content: `❌ Erro ao buscar alertas.\n\n**Erro:** ${
        error instanceof Error ? error.message : "Erro desconhecido"
      }`
    });
  }
}
