import { z } from "zod";
import type { RepoPilotConfig } from "../types/index.js";

const ConfigSchema = z.object({
  ANTHROPIC_API_KEY: z.string().min(1, "ANTHROPIC_API_KEY is required"),
  GITHUB_TOKEN: z.string().min(1, "GITHUB_TOKEN is required"),
  REPOPILOT_MODEL: z.string().default("claude-opus-4-5"),
  REPOPILOT_MAX_TOKENS_PER_FILE: z.coerce.number().default(8000),
  REPOPILOT_MAX_FILES_IN_CONTEXT: z.coerce.number().default(20),
  REPOPILOT_AUTO_MERGE: z
    .string()
    .transform((v) => v === "true")
    .default("false"),
  REPOPILOT_DRY_RUN: z
    .string()
    .transform((v) => v === "true")
    .default("false"),
  REPOPILOT_VERBOSE: z
    .string()
    .transform((v) => v === "true")
    .default("false"),
});

export function loadConfig(overrides: Partial<RepoPilotConfig> = {}): RepoPilotConfig {
  const result = ConfigSchema.safeParse(process.env);

  if (!result.success) {
    const missing = result.error.issues
      .map((i) => `  • ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(
      `RepoPilot configuration error:\n${missing}\n\nSet these environment variables or create a .env file.`
    );
  }

  const env = result.data;

  return {
    anthropicApiKey: overrides.anthropicApiKey ?? env.ANTHROPIC_API_KEY,
    githubToken: overrides.githubToken ?? env.GITHUB_TOKEN,
    model: overrides.model ?? env.REPOPILOT_MODEL,
    maxTokensPerFile: overrides.maxTokensPerFile ?? env.REPOPILOT_MAX_TOKENS_PER_FILE,
    maxFilesInContext: overrides.maxFilesInContext ?? env.REPOPILOT_MAX_FILES_IN_CONTEXT,
    autoMergePR: overrides.autoMergePR ?? env.REPOPILOT_AUTO_MERGE,
    dryRun: overrides.dryRun ?? env.REPOPILOT_DRY_RUN,
    verbose: overrides.verbose ?? env.REPOPILOT_VERBOSE,
  };
}
