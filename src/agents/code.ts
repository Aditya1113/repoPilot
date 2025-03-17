import { complete } from "../utils/llm.js";

// First attempt — ask Claude to rewrite full files
// Known issue: truncates on large files, need a better approach
export async function runCodeAgent(task: string, fileContents: Record<string, string>): Promise<Record<string, string>> {
  const results: Record<string, string> = {};
  
  for (const [path, content] of Object.entries(fileContents)) {
    const newContent = await complete([
      { role: "user", content: `Task: ${task}\n\nFile ${path}:\n${content}\n\nRewrite this file with the changes applied.` }
    ], { maxTokens: 4000 });
    results[path] = newContent;
  }
  
  return results;
}
