import { complete } from "../utils/llm.js";

export interface CriticReview {
  approved: boolean;
  issues: string[];
  summary: string;
}

// Self-review step — catch bugs before writing to disk
export async function runCriticAgent(
  task: string,
  originalFiles: Record<string, string>,
  newFiles: Record<string, string>
): Promise<CriticReview> {
  const diff = Object.entries(newFiles)
    .map(([p, c]) => `=== ${p} ===\n${c.slice(0, 1000)}`)
    .join("\n\n");
    
  const response = await complete([
    { role: "user", content: `Review these code changes for task: "${task}"\n\n${diff}\n\nReturn JSON: { approved, issues, summary }` }
  ], { maxTokens: 2000 });
  
  return JSON.parse(response) as CriticReview;
}
