import { writeFile } from "fs/promises";
import { join } from "path";

// TODO: add git operations and GitHub API
export async function applyEdits(edits: Record<string, string>, repoPath: string): Promise<void> {
  for (const [filePath, content] of Object.entries(edits)) {
    await writeFile(join(repoPath, filePath), content, "utf-8");
    console.log(`  wrote: ${filePath}`);
  }
}
