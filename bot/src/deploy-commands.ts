// src/deploy-commands.ts
// Script para registrar os slash commands no Discord
import { REST, Routes } from "discord.js";
import { config } from "./config";
import { commandsData } from "./commands";

const { token, clientId } = config.discord;

if (!token || !clientId) {
  console.error("❌ DISCORD_BOT_TOKEN ou DISCORD_CLIENT_ID não configurados!");
  process.exit(1);
}

const rest = new REST({ version: "10" }).setToken(token);

async function deployCommands() {
  try {
    console.log(`🔄 Registrando ${commandsData.length} slash commands globalmente...`);

    const data = (await rest.put(Routes.applicationCommands(clientId), {
      body: commandsData
    })) as unknown[];

    console.log(`✅ ${data.length} comandos registrados globalmente!`);
    console.log("\n📝 Comandos disponíveis:");
    commandsData.forEach((cmd) => {
      console.log(`   /${cmd.name} - ${cmd.description}`);
    });
    console.log("\n⚠️  Nota: Comandos globais podem levar até 1 hora para aparecer em todos os servidores.");
  } catch (error) {
    console.error("❌ Erro ao registrar comandos:", error);
    process.exit(1);
  }
}

deployCommands();
