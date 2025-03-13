import { readFile } from "fs/promises";
import { join } from "path";
import { complete } from "../utils/llm.js";
import type { Plan } from "./planner.js";

export interface ResearchResult {
  fileContents: Record<string, string>;
  relevantSnippets: Array<{ filePath: string; content: string; reason: string }>;
}

export async function runResearchAgent(plan: Plan, repoPath: string): Promise<ResearchResult> {
  const fileContents: Record<string, string> = {};
  
  for (const filePath of plan.filesToRead) {
    try {
      const content = await readFile(join(repoPath, filePath), "utf-8");
      fileContents[filePath] = content;
    } catch {
      // skip unreadable files
    }
  }
  
  // TODO: ask Claude to identify most relevant snippets
  return { fileContents, relevantSnippets: [] };
}
