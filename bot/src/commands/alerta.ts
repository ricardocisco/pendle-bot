// src/commands/alerta.ts
import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  EmbedBuilder
} from "discord.js";
import axios from "axios";
import { config } from "../config";
import type { Alert } from "../types";

export const data = new SlashCommandBuilder()
  .setName("alerta")
  .setDescription("Cria um alerta de Implied APY para um mercado Pendle")
  .addStringOption((option) =>
    option
      .setName("mercado")
      .setDescription("Endereço do mercado Pendle (0x...)")
      .setRequired(true)
  )
  .addNumberOption((option) =>
    option
      .setName("apy")
      .setDescription("APY alvo em % (ex: 15.5 para 15.5%)")
      .setRequired(true)
      .setMinValue(0)
  )
  .addStringOption((option) =>
    option
      .setName("tipo")
      .setDescription("Tipo de alerta")
      .setRequired(true)
      .addChoices(
        { name: "📈 Acima (APY ≥ alvo)", value: "ACIMA" },
        { name: "📉 Abaixo (APY ≤ alvo)", value: "ABAIXO" }
      )
  );

export async function execute(
  interaction: ChatInputCommandInteraction
): Promise<void> {
  const marketAddress = interaction.options.getString("mercado", true);
  const targetApyPercent = interaction.options.getNumber("apy", true);
  const alertType = interaction.options.getString("tipo", true) as "ACIMA" | "ABAIXO";

  // Converte % para decimal (15.5% -> 0.155)
  const targetApy = targetApyPercent / 100;

  // Validação básica do endereço
  if (!marketAddress.startsWith("0x") || marketAddress.length !== 42) {
    await interaction.reply({
      content: `❌ O endereço do mercado parece inválido!\n\n**Formato esperado:** \`0x\` seguido de 40 caracteres hexadecimais\n**Exemplo:** \`0x1234567890abcdef1234567890abcdef12345678\``,
      ephemeral: true
    });
    return;
  }

  await interaction.deferReply();

  try {
    const response = await axios.post<Alert>(
      `${config.api.backend}/alerts`,
      {
        userId: interaction.user.id,
        channelId: interaction.channelId,
        guildId: interaction.guildId || null,
        marketAddress: marketAddress.toLowerCase(),
        targetApy: targetApy,
        alertType: alertType
      },
      {
        headers: {
          "Content-Type": "application/json"
        }
      }
    );

    const newAlert = response.data;
    console.log(`[CreateAlert] ✅ Alerta criado: ${newAlert.id} | Market: ${marketAddress}`);

    const emoji = alertType === "ACIMA" ? "📈" : "📉";
    const marketName = newAlert.market?.name || "Mercado";
    const chainName = newAlert.market?.chainId ? getChainName(newAlert.market.chainId) : "Desconhecida";

    const embed = new EmbedBuilder()
      .setColor(alertType === "ACIMA" ? 0x00ff00 : 0xff6600)
      .setTitle(`${emoji} Alerta de APY Criado!`)
      .addFields(
        { name: "Mercado", value: `**${marketName}**\n\`${marketAddress}\``, inline: false },
        {
          name: "APY Alvo",
          value: `**${targetApyPercent.toFixed(2)}%**`,
          inline: true
        },
        { name: "Tipo", value: alertType, inline: true },
        {
          name: "Condição",
          value: alertType === "ACIMA" ? "APY ≥ alvo" : "APY ≤ alvo",
          inline: true
        },
        { name: "Chain", value: chainName, inline: true }
      )
      .setFooter({
        text: `🔔 Notificação será enviada neste canal | ID: ${newAlert.id.slice(-6)}`
      })
      .setTimestamp();

    await interaction.editReply({ embeds: [embed] });
  } catch (error) {
    console.error(`[CreateAlert] ❌ Erro:`, error);

    let errorMsg = "Erro desconhecido";
    if (axios.isAxiosError(error) && error.response?.data?.error) {
      errorMsg = error.response.data.error;
    } else if (error instanceof Error) {
      errorMsg = error.message;
    }

    await interaction.editReply({
      content: `❌ Erro ao criar o alerta.\n\n**Erro:** ${errorMsg}`
    });
  }
}

function getChainName(chainId: number): string {
  const chains: Record<number, string> = {
    1: "Ethereum",
    42161: "Arbitrum",
    56: "BNB Chain",
    10: "Optimism",
    8453: "Base"
  };
  return chains[chainId] || `Chain ${chainId}`;
}
