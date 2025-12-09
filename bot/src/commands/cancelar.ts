// src/commands/cancelar.ts
import { SlashCommandBuilder, ChatInputCommandInteraction } from "discord.js";
import axios from "axios";
import { config } from "../config";

export const data = new SlashCommandBuilder()
  .setName("cancelar")
  .setDescription("Cancela um alerta pelo ID")
  .addStringOption((option) =>
    option
      .setName("id")
      .setDescription("ID do alerta para cancelar")
      .setRequired(true)
  );

export async function execute(
  interaction: ChatInputCommandInteraction
): Promise<void> {
  const alertId = interaction.options.getString("id", true);

  await interaction.deferReply({ ephemeral: true });

  try {
    // Verifica se o alerta existe e pertence ao usuário
    const checkResponse = await axios.get(
      `${config.api.backend}/alerts/${alertId}`,
      { timeout: 5000 }
    );

    const alert = checkResponse.data;

    if (alert.userId !== interaction.user.id) {
      await interaction.editReply({
        content: "❌ Você não tem permissão para cancelar este alerta."
      });
      return;
    }

    // Deleta o alerta
    await axios.delete(`${config.api.backend}/alerts/${alertId}`, {
      timeout: 5000
    });

    const shortAddr = `${alert.tokenAddress.substring(0, 6)}...${alert.tokenAddress.slice(-4)}`;

    await interaction.editReply({
      content: `✅ Alerta cancelado com sucesso!\n\n**Token:** ${alert.tokenSymbol || shortAddr}\n**Preço Alvo:** $${alert.targetPrice.toFixed(6)}`
    });
  } catch (error: unknown) {
    console.error(`[Cancelar] ❌ Erro:`, error);

    if (axios.isAxiosError(error) && error.response?.status === 404) {
      await interaction.editReply({
        content: "❌ Alerta não encontrado. Verifique o ID e tente novamente."
      });
      return;
    }

    await interaction.editReply({
      content: `❌ Erro ao cancelar alerta.\n\n**Erro:** ${
        error instanceof Error ? error.message : "Erro desconhecido"
      }`
    });
  }
}
