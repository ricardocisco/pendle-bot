// src/index.ts
import { Client, GatewayIntentBits, Events, Message } from "discord.js";
import { startPriceCheckerJob, type Alert } from "./priceChecker";
import { env } from "process";
import axios from "axios";

const DISCORD_BOT_TOKEN = env.DISCORD_BOT_TOKEN;
const BACKEND_API = process.env.BACKEND_API_URL || "http://localhost:3001/api";

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.DirectMessages
  ]
});

client.once(Events.ClientReady, (c) => {
  console.log(`bot logado nesse caraio ${c.user.tag}`);

  // corno job que roda os preço
  startPriceCheckerJob(c);
});

client.on(Events.MessageCreate, async (message: Message) => {
  // Ignora mensagens de bots
  if (message.author.bot) return;

  console.log(`input recebido: "${message.content}" de ${message.author.tag}`);

  // Comando: !alerta <ENDEREÇO> <PREÇO_ALVO> <COMPRA|VENDA>
  const prefix = "!alerta";
  if (!message.content.startsWith(prefix)) return;

  // Remove o prefixo e divide os argumentos
  const args = message.content.slice(prefix.length).trim().split(/\s+/);

  // Validação de Argumentos
  if (args.length !== 3) {
    return message.reply({
      content: `❌ **Uso incorreto!**\n\n**Formato correto:**\n\`!alerta <ENDEREÇO_TOKEN> <PREÇO_ALVO> <COMPRA|VENDA>\`\n\n**Exemplo:**\n\`!alerta 0x1234...abcd 0.95 COMPRA\``
    });
  }

  console.log(`Output: ${args.join(", ")}`);

  const [tokenAddress, priceStr, typeStr] = args;
  const targetPrice = parseFloat(priceStr || "0");
  const alertType = typeStr?.toUpperCase() || "";

  // Validação do preço
  if (isNaN(targetPrice) || targetPrice <= 0) {
    return message.reply({
      content: `❌ O preço alvo deve ser um número positivo!\n\n**Exemplo:** \`!alerta 0x1234...abcd 0.95 COMPRA\``
    });
  }

  // Validação do tipo de alerta
  if (alertType !== "COMPRA" && alertType !== "VENDA") {
    return message.reply({
      content: `❌ O tipo de alerta deve ser **COMPRA** ou **VENDA**!\n\n**Exemplos:**\n- \`!alerta 0x1234...abcd 0.95 COMPRA\` (alerta quando preço <= 0.95)\n- \`!alerta 0x1234...abcd 1.05 VENDA\` (alerta quando preço >= 1.05)`
    });
  }

  // Validação básica do endereço (deve começar com 0x e ter 42 caracteres)
  if (
    !tokenAddress ||
    !tokenAddress.startsWith("0x") ||
    tokenAddress.length !== 42
  ) {
    return message.reply({
      content: `❌ O endereço do token parece inválido!\n\n**Formato esperado:** \`0x\` seguido de 40 caracteres hexadecimais\n**Exemplo:** \`0x1234567890abcdef1234567890abcdef12345678\``
    });
  }

  // Captura o ID do canal
  const channelId = message.channelId;

  // Cria e Salva o Alerta
  try {
    const response = await axios.post<Alert>(
      `${BACKEND_API}/alerts`,
      {
        userId: message.author.id,
        channelId: channelId,
        tokenAddress: tokenAddress || "",
        targetPrice: targetPrice,
        alertType: alertType as "COMPRA" | "VENDA",
        isActive: true
      },
      {
        headers: {
          "Content-Type": "application/json"
        }
      }
    );
    // const newAlert = createAlert({
    //   userId: message.author.id,
    //   channelId: channelId,
    //   tokenAddress: tokenAddress || "",
    //   targetPrice: targetPrice,
    //   alertType: alertType as "COMPRA" | "VENDA",
    //   isActive: true
    // });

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
        `**Condição:** ${
          alertType === "COMPRA" ? "Preço ≤ alvo" : "Preço ≥ alvo"
        }\n\n` +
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
});

client.on(Events.Error, (error) => {
  console.error("Erro no lixo do Discord:", error);
});

client.on(Events.Warn, (info) => {
  console.warn("Aviso do Discord:", info);
});

client.login(DISCORD_BOT_TOKEN).catch((error) => {
  console.error("erro ao fazer login:", error);
  process.exit(1);
});
