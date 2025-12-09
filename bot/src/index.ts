// src/index.ts
import { Client, GatewayIntentBits, Events } from "discord.js";
import { config } from "./config";
import { handleInteraction } from "./handlers";
import { startNotificationServer } from "./server";
import { startLocalChecker } from "./checker";

// Debug: verificar se o token está sendo carregado
console.log("[Debug] Token carregado:", config.discord.token ? "✅ Sim" : "❌ Não");
console.log("[Debug] Token length:", config.discord.token?.length || 0);

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.DirectMessages
  ]
});

// Evento: Bot pronto
client.once(Events.ClientReady, (c) => {
  console.log(`🤖 Bot logado como ${c.user.tag}`);

  // Inicia servidor HTTP para receber webhooks (opcional, para GitHub Actions)
  startNotificationServer(c);

  // Inicia checker local de APY
  if (config.checker.enabled) {
    startLocalChecker(c);
  }
});

// Evento: Slash Commands
client.on(Events.InteractionCreate, handleInteraction);

// Evento: Erro
client.on(Events.Error, (error) => {
  console.error("Erro no Discord:", error);
});

// Login
client.login(config.discord.token).catch((error) => {
  console.error("Erro ao fazer login:", error);
  process.exit(1);
});
