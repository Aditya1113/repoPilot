import { glob } from "glob";
import { readFile } from "fs/promises";
import { join, extname } from "path";

// Rough first pass — just list files
export async function scanRepo(rootPath: string): Promise<string[]> {
  const files = await glob("**/*", {
    cwd: rootPath,
    nodir: true,
    ignore: ["node_modules/**", ".git/**", "dist/**"],
  });
  return files;
}
