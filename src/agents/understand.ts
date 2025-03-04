import { readFile } from "fs/promises";
import { join } from "path";
import type { RepoContext, PilotTask } from "../types/index.js";
import { scanRepo, detectStack, renderRepoMap } from "../utils/scanner.js";
import { logger } from "../utils/logger.js";
import { complete } from "../utils/llm.js";

export async function runUnderstandAgent(
  _task: PilotTask,
  repoPath: string,
  repoSlug: string
): Promise<RepoContext> {
  logger.phase("understand", "Analyzing repository structure");

  const [stack, repoMap] = await Promise.all([
    detectStack(repoPath),
    scanRepo(repoPath),
  ]);

  logger.success(
    `Detected: ${stack.primaryLanguage} · ${stack.frameworks.join(", ") || "no framework"} · ${stack.packageManager}`
  );
  logger.step(`Mapped ${Object.keys(repoMap).length} files`);

  if (stack.hasTests && stack.testFramework) {
    logger.success(`Test framework: ${stack.testFramework}`);
  }

  // Ask Claude to generate a one-paragraph summary of the codebase architecture
  const mapText = renderRepoMap(repoMap, 150);
  const archSummary = await complete([
    {
      role: "user",
      content: `Here is the file structure of a codebase:\n\n${mapText}\n\nStack: ${stack.primaryLanguage}, frameworks: ${stack.frameworks.join(", ") || "none"}\n\nProvide a single concise paragraph (max 100 words) describing the overall architecture and codebase layout. Be factual, not generic.`,
    },
  ]);

  logger.step(`Architecture: ${archSummary.trim().slice(0, 120)}...`);

  // Parse owner/repo from slug
  const [owner, repo] = repoSlug.includes("/")
    ? repoSlug.split("/")
    : ["local", repoSlug];

  const totalTokens = Object.values(repoMap).reduce(
    (sum, f) => sum + f.tokenEstimate,
    0
  );

  logger.success(`Repo map built (${(totalTokens / 1000).toFixed(1)}k estimated tokens)`);

  return {
    rootPath: repoPath,
    repoSlug,
    owner: owner!,
    repo: repo!,
    defaultBranch: await detectDefaultBranch(repoPath),
    stack,
    repoMap,
    repoMapTokens: totalTokens,
  };
}

async function detectDefaultBranch(repoPath: string): Promise<string> {
  try {
    const headPath = join(repoPath, ".git", "HEAD");
    const headContent = await readFile(headPath, "utf-8");
    const match = headContent.match(/ref: refs\/heads\/(.+)/);
    return match?.[1]?.trim() ?? "main";
  } catch {
    return "main";
  }
}
