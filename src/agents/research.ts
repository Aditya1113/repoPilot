import { readFile } from "fs/promises";
import { join } from "path";
import pLimit from "p-limit";
import type {
  RepoContext,
  Plan,
  ResearchResult,
} from "../types/index.js";
import { completeJSON } from "../utils/llm.js";
import { truncateToTokenBudget } from "../utils/tokens.js";
import { logger } from "../utils/logger.js";

interface ResearchResponse {
  relevantSnippets: Array<{
    filePath: string;
    startLine: number;
    endLine: number;
    content: string;
    relevanceReason: string;
  }>;
  patterns: Array<{
    name: string;
    description: string;
    examples: string[];
  }>;
  additionalFilesNeeded: string[];
  analysisNotes: string;
}

const MAX_FILE_TOKENS = 8000;
const MAX_PARALLEL_READS = 5;

export async function runResearchAgent(
  plan: Plan,
  ctx: RepoContext
): Promise<ResearchResult> {
  logger.phase("research", "Reading relevant files");

  const limit = pLimit(MAX_PARALLEL_READS);
  const fileContents: Record<string, string> = {};

  // Read all files the planner requested
  const filesToRead = deduplicateFiles(plan.filesToRead, ctx);

  logger.step(`Reading ${filesToRead.length} files...`);

  const readTasks = filesToRead.map((filePath) =>
    limit(async () => {
      try {
        const absPath = join(ctx.rootPath, filePath);
        const content = await readFile(absPath, "utf-8");
        const truncated = truncateToTokenBudget(content, MAX_FILE_TOKENS);
        fileContents[filePath] = truncated;
        logger.verbose(`  Read: ${filePath} (${content.split("\n").length} lines)`);
      } catch {
        logger.verbose(`  Could not read: ${filePath}`);
      }
    })
  );

  await Promise.all(readTasks);

  const filesRead = Object.keys(fileContents).length;
  logger.success(`Read ${filesRead} files`);

  if (filesRead === 0) {
    return {
      fileContents: {},
      relevantSnippets: [],
      patterns: [],
    };
  }

  // Ask Claude to analyze and find patterns
  const filesSummary = Object.entries(fileContents)
    .map(([path, content]) => `### ${path}\n\`\`\`\n${content}\n\`\`\``)
    .join("\n\n");

  const systemPrompt = `You are RepoPilot's Research Agent. You analyze source code files to find:
1. The specific code locations most relevant to the task
2. Coding patterns used throughout the codebase (error handling, API calls, state management, etc.)
3. Any additional files that should be read

Be precise with line numbers. Identify patterns that the Code Agent should follow to maintain consistency.`;

  const userPrompt = `Task: ${plan.taskSummary}

Plan steps:
${plan.steps.map((s) => `- ${s.title}: ${s.description}`).join("\n")}

Source files:
${filesSummary}

Analyze these files. Return JSON (be concise, max 2-3 snippets, max 3 patterns):
{
  "relevantSnippets": [
    {
      "filePath": "path/to/file.ts",
      "startLine": 10,
      "endLine": 25,
      "content": "the actual code (max 20 lines each)",
      "relevanceReason": "one sentence"
    }
  ],
  "patterns": [
    {
      "name": "Pattern name",
      "description": "one sentence",
      "examples": ["example1"]
    }
  ],
  "additionalFilesNeeded": [],
  "analysisNotes": "2-3 sentences max"
}`;

  logger.step("Analyzing patterns and relevance...");

  const response = await completeJSON<ResearchResponse>(
    [{ role: "user", content: userPrompt }],
    { system: systemPrompt, maxTokens: 16000 }
  );

  logger.success(
    `Found ${response.relevantSnippets.length} relevant snippets, ${response.patterns.length} patterns`
  );
  logger.verbose(`Analysis: ${response.analysisNotes}`);

  // Read any additional files the research agent discovered
  if (response.additionalFilesNeeded?.length > 0) {
    logger.step(`Reading ${response.additionalFilesNeeded.length} additional files...`);
    for (const filePath of response.additionalFilesNeeded.slice(0, 5)) {
      try {
        const content = await readFile(join(ctx.rootPath, filePath), "utf-8");
        fileContents[filePath] = truncateToTokenBudget(content, MAX_FILE_TOKENS);
      } catch {
        // Skip
      }
    }
  }

  return {
    fileContents,
    relevantSnippets: response.relevantSnippets,
    patterns: response.patterns,
  };
}

function deduplicateFiles(files: string[], ctx: RepoContext): string[] {
  // Also add target files from plan steps
  const fromMap = Object.keys(ctx.repoMap);
  const normalized = new Set(files.map((f) => f.replace(/^\//, "")));

  // Fuzzy match — handle cases where planner gives approximate paths
  const resolved: string[] = [];
  for (const requested of normalized) {
    if (fromMap.includes(requested)) {
      resolved.push(requested);
    } else {
      // Try to find a close match
      const match = fromMap.find(
        (f) =>
          f.endsWith(requested) ||
          requested.endsWith(f.split("/").pop() ?? "")
      );
      if (match) resolved.push(match);
      else resolved.push(requested); // Try anyway
    }
  }

  return [...new Set(resolved)];
}