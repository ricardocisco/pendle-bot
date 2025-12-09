// src/handlers/interactionHandler.ts
import { Interaction } from "discord.js";
import { commands } from "../commands";

export async function handleInteraction(interaction: Interaction): Promise<void> {
  // Só processa slash commands
  if (!interaction.isChatInputCommand()) return;

  const command = commands.get(interaction.commandName);

  if (!command) {
    console.error(`[Handler] ❌ Comando não encontrado: ${interaction.commandName}`);
    await interaction.reply({
      content: "❌ Comando não encontrado.",
      ephemeral: true
    });
    return;
  }

  try {
    console.log(
      `[Handler] 🎯 Comando /${interaction.commandName} de ${interaction.user.tag}`
    );
    await command.execute(interaction);
  } catch (error) {
    console.error(`[Handler] ❌ Erro ao executar /${interaction.commandName}:`, error);

    const errorMessage = "❌ Ocorreu um erro ao executar este comando.";

    if (interaction.replied || interaction.deferred) {
      await interaction.followUp({ content: errorMessage, ephemeral: true });
    } else {
      await interaction.reply({ content: errorMessage, ephemeral: true });
    }
  }
}
