// src/commands/index.ts
import {
  Collection,
  ChatInputCommandInteraction,
  SlashCommandBuilder
} from "discord.js";
import type { SlashCommandOptionsOnlyBuilder } from "discord.js";

import * as alerta from "./alerta";
import * as meusalertas from "./meusalertas";
import * as cancelar from "./cancelar";

export interface Command {
  data: SlashCommandBuilder | SlashCommandOptionsOnlyBuilder;
  execute: (interaction: ChatInputCommandInteraction) => Promise<void>;
}

// Collection de comandos
export const commands = new Collection<string, Command>();

commands.set(alerta.data.name, alerta);
commands.set(meusalertas.data.name, meusalertas);
commands.set(cancelar.data.name, cancelar);

// Array para registro dos comandos
export const commandsData = [
  alerta.data.toJSON(),
  meusalertas.data.toJSON(),
  cancelar.data.toJSON()
];
