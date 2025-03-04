import chalk, { type ChalkInstance } from "chalk";
import type { AgentPhase } from "../types/index.js";

const PHASE_ICONS: Record<AgentPhase, string> = {
  understand: "🧩",
  plan: "🧠",
  research: "🔍",
  code: "🛠️ ",
  critic: "🧪",
  pr: "📦",
};

const PHASE_COLORS: Record<AgentPhase, ChalkInstance> = {
  understand: chalk.cyan,
  plan: chalk.magenta,
  research: chalk.yellow,
  code: chalk.green,
  critic: chalk.red,
  pr: chalk.blue,
};

let verboseMode = false;

export function setVerbose(v: boolean): void {
  verboseMode = v;
}

export const logger = {
  phase(phase: AgentPhase, message: string): void {
    const icon = PHASE_ICONS[phase];
    const color = PHASE_COLORS[phase];
    const label = color.bold(`[${phase.toUpperCase()}]`);
    console.log(`\n${icon}  ${label} ${chalk.white(message)}`);
  },

  step(message: string): void {
    console.log(chalk.dim("  →") + " " + message);
  },

  success(message: string): void {
    console.log(chalk.green("  ✓") + " " + chalk.green(message));
  },

  warn(message: string): void {
    console.log(chalk.yellow("  ⚠") + " " + chalk.yellow(message));
  },

  error(message: string): void {
    console.error(chalk.red("  ✗") + " " + chalk.red(message));
  },

  verbose(message: string): void {
    if (verboseMode) {
      console.log(chalk.dim("  [verbose] " + message));
    }
  },

  info(message: string): void {
    console.log(chalk.cyan("  ℹ") + " " + message);
  },

  divider(): void {
    console.log(chalk.dim("─".repeat(60)));
  },

  banner(): void {
    console.log(
      chalk.bold.white("\n╔══════════════════════════════════════╗")
    );
    console.log(chalk.bold.white("║  🚀  RepoPilot — AI Coding Agent      ║"));
    console.log(chalk.bold.white("╚══════════════════════════════════════╝\n"));
  },

  fileEdit(filePath: string, editType: "create" | "modify" | "delete"): void {
    const icons = { create: chalk.green("+"), modify: chalk.yellow("~"), delete: chalk.red("-") };
    console.log(`  ${icons[editType]} ${chalk.white(filePath)}`);
  },

  json(label: string, data: unknown): void {
    if (verboseMode) {
      console.log(chalk.dim(`  [${label}]`), JSON.stringify(data, null, 2));
    }
  },
};
