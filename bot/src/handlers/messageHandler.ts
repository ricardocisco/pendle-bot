// src/handlers/messageHandler.ts
import { Message } from "discord.js";
import axios from "axios";
import { config } from "../config";
import type { Alert } from "../types";

const PREFIX = "!alerta";

export async function handleMessage(message: Message): Promise<void> {
  // Ignora mensagens de bots
  if (message.author.bot) return;

  console.log(`input recebido: "${message.content}" de ${message.author.tag}`);

  // Verifica se é um comando de alerta
  if (!message.content.startsWith(PREFIX)) return;

  // Remove o prefixo e divide os argumentos
  const args = message.content.slice(PREFIX.length).trim().split(/\s+/);

  // Validação de Argumentos
  if (args.length !== 3) {
    await message.reply({
      content: `❌ **Uso incorreto!**\n\n**Formato correto:**\n\`!alerta <ENDEREÇO_TOKEN> <PREÇO_ALVO> <COMPRA|VENDA>\`\n\n**Exemplo:**\n\`!alerta 0x1234...abcd 0.95 COMPRA\``
    });
    return;
  }

  console.log(`Output: ${args.join(", ")}`);

  const [tokenAddress, priceStr, typeStr] = args;
  const targetPrice = parseFloat(priceStr || "0");
  const alertType = typeStr?.toUpperCase() || "";

  // Validação do preço
  if (isNaN(targetPrice) || targetPrice <= 0) {
    await message.reply({
      content: `❌ O preço alvo deve ser um número positivo!\n\n**Exemplo:** \`!alerta 0x1234...abcd 0.95 COMPRA\``
    });
    return;
  }

  // Validação do tipo de alerta
  if (alertType !== "COMPRA" && alertType !== "VENDA") {
    await message.reply({
      content: `❌ O tipo de alerta deve ser **COMPRA** ou **VENDA**!\n\n**Exemplos:**\n- \`!alerta 0x1234...abcd 0.95 COMPRA\` (alerta quando preço <= 0.95)\n- \`!alerta 0x1234...abcd 1.05 VENDA\` (alerta quando preço >= 1.05)`
    });
    return;
  }

  // Validação básica do endereço (deve começar com 0x e ter 42 caracteres)
  if (
    !tokenAddress ||
    !tokenAddress.startsWith("0x") ||
    tokenAddress.length !== 42
  ) {
    await message.reply({
      content: `❌ O endereço do token parece inválido!\n\n**Formato esperado:** \`0x\` seguido de 40 caracteres hexadecimais\n**Exemplo:** \`0x1234567890abcdef1234567890abcdef12345678\``
    });
    return;
  }

  // Cria o alerta
  await createAlert(message, tokenAddress, targetPrice, alertType as "COMPRA" | "VENDA");
}

async function createAlert(
  message: Message,
  tokenAddress: string,
  targetPrice: number,
  alertType: "COMPRA" | "VENDA"
): Promise<void> {
  try {
    const response = await axios.post<Alert>(
      `${config.api.backend}/alerts`,
      {
        userId: message.author.id,
        channelId: message.channelId,
        tokenAddress: tokenAddress,
        targetPrice: targetPrice,
        alertType: alertType,
        isActive: true
      },
      {
        headers: {
          "Content-Type": "application/json"
        }
      }
    );

    const newAlert = response.data;
    console.log(`[CreateAlert] ✅ Alerta criado com ID: ${newAlert.id}`);

    // Emoji baseado no tipo
    const emoji = alertType === "COMPRA" ? "📉" : "📈";

    // Confirmação no canal
    await message.reply({
      content:
        `${emoji} **Alerta Criado com Sucesso!**\n\n` +
        `**Token:** \`${tokenAddress}\`\n` +
        `**Preço Alvo:** $${targetPrice.toFixed(6)}\n` +
        `**Tipo:** ${alertType}\n` +
        `**Condição:** ${alertType === "COMPRA" ? "Preço ≤ alvo" : "Preço ≥ alvo"}\n\n` +
        `🔔 Você será notificado **neste canal** quando o preço for atingido!`
    });
  } catch (error) {
    console.error(`Erro ao criar o caraio do alerta:`, error);
    await message.reply({
      content: `Erro ao criar o caraio do alerta. tenta essa merda de novo.\n\n**Erro:** ${
        error instanceof Error ? error.message : "Erro desconhecido"
      }`
    });
  }
}
