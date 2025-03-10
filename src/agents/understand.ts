import { scanRepo } from "../utils/scanner.js";
import { complete } from "../utils/llm.js";

// First pass — just get a summary from Claude
export async function runUnderstandAgent(repoPath: string): Promise<string> {
  const files = await scanRepo(repoPath);
  const fileList = files.slice(0, 50).join("\n");
  
  const summary = await complete([
    { role: "user", content: `Summarize this codebase structure:\n${fileList}` }
  ]);
  
  return summary;
}
