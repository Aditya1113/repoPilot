#!/usr/bin/env node
import "dotenv/config";
import { Command } from "commander";
import chalk from "chalk";
import { resolve } from "path";
import { existsSync } from "fs";
import { runPipeline } from "../agents/pipeline.js";
import { loadConfig } from "../utils/config.js";
import { logger } from "../utils/logger.js";

const program = new Command();

program
  .name("repopilot")
  .description("AI-powered coding agent — plans, edits code, and opens PRs from a task description")
  .version("1.0.0")
  .argument("<task>", "Task description (e.g. 'fix login crash on iOS when token expires')")
  .option("-r, --repo <path>", "Path to local repo (default: current directory)", ".")
  .option("-s, --slug <owner/repo>", "GitHub repo slug (e.g. vercel/next.js)")
  .option("-m, --model <model>", "Claude model to use")
  .option("--dry-run", "Plan and generate changes without committing or creating PR")
  .option("--verbose", "Show detailed debug output")
  .option("--no-critic", "Skip the critic review phase")
  .action(async (task: string, options: {
    repo: string;
    slug?: string;
    model?: string;
    dryRun?: boolean;
    verbose?: boolean;
    critic?: boolean;
  }) => {
    const repoPath = resolve(options.repo);

    if (!existsSync(repoPath)) {
      logger.error(`Repo path does not exist: ${repoPath}`);
      process.exit(1);
    }

    // Infer repo slug from git remote if not provided
    let repoSlug = options.slug ?? await inferRepoSlug(repoPath);

    try {
      const config = loadConfig({
        ...(options.model ? { model: options.model } : {}),
        ...(options.dryRun ? { dryRun: true } : {}),
        ...(options.verbose ? { verbose: true } : {}),
      });

      const state = await runPipeline(task, repoPath, repoSlug, config);

      if (state.errors.length > 0) {
        process.exit(1);
      }

      process.exit(0);
    } catch (err) {
      if (err instanceof Error && err.message.includes("configuration error")) {
        console.error(chalk.red("\n" + err.message));
        console.error(chalk.dim("\nQuickstart:"));
        console.error(chalk.dim("  export ANTHROPIC_API_KEY=sk-ant-..."));
        console.error(chalk.dim("  export GITHUB_TOKEN=ghp_..."));
        console.error(chalk.dim("  repopilot 'your task here'\n"));
      } else {
        console.error(chalk.red("Fatal error:"), err);
      }
      process.exit(1);
    }
  });

program
  .command("init")
  .description("Create a .env.example file with required environment variables")
  .action(async () => {
    const { writeFile } = await import("fs/promises");
    const content = `# RepoPilot Configuration
# Copy this file to .env and fill in your values

# Required
ANTHROPIC_API_KEY=sk-ant-your-key-here
GITHUB_TOKEN=ghp_your-github-token-here

# Optional
REPOPILOT_MODEL=claude-opus-4-5
REPOPILOT_MAX_TOKENS_PER_FILE=8000
REPOPILOT_MAX_FILES_IN_CONTEXT=20
REPOPILOT_DRY_RUN=false
REPOPILOT_VERBOSE=false
`;
    await writeFile(".env.example", content);
    console.log(chalk.green("✓ Created .env.example"));
    console.log(chalk.dim("  Copy to .env and fill in your API keys"));
  });

async function inferRepoSlug(repoPath: string): Promise<string> {
  try {
    const { default: simpleGit } = await import("simple-git");
    const git = simpleGit(repoPath);
    const remotes = await git.getRemotes(true);
    const origin = remotes.find((r) => r.name === "origin");
    if (origin?.refs?.fetch) {
      const url = origin.refs.fetch;
      // Handle both HTTPS and SSH formats
      const httpsMatch = url.match(/github\.com\/([^/]+\/[^/]+?)(?:\.git)?$/);
      const sshMatch = url.match(/github\.com:([^/]+\/[^/]+?)(?:\.git)?$/);
      const match = httpsMatch ?? sshMatch;
      if (match?.[1]) return match[1];
    }
  } catch {
    // Not a git repo or no remote
  }
  return "local/repo";
}

program.parse();
