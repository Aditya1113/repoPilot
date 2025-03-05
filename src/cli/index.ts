#!/usr/bin/env node
import { Command } from "commander";
import chalk from "chalk";

const program = new Command();

program
  .name("repopilot")
  .description("AI coding agent CLI")
  .version("0.1.0")
  .argument("<task>", "Task description")
  .action((task: string) => {
    console.log(chalk.cyan(`Running task: ${task}`));
    console.log(chalk.dim("(pipeline not yet implemented)"));
  });

program.parse();
