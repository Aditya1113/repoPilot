import { glob } from "glob";
import { readFile } from "fs/promises";
import { existsSync } from "fs";
import { join, extname } from "path";
import ignore from "ignore";
import type { RepoMap, FileSummary, StackInfo } from "../types/index.js";
import { estimateTokens } from "./tokens.js";
import { logger } from "./logger.js";

const LANGUAGE_MAP: Record<string, string> = {
  ".ts": "typescript",
  ".tsx": "typescript",
  ".js": "javascript",
  ".jsx": "javascript",
  ".mjs": "javascript",
  ".py": "python",
  ".go": "go",
  ".rs": "rust",
  ".java": "java",
  ".kt": "kotlin",
  ".swift": "swift",
  ".rb": "ruby",
  ".php": "php",
  ".cs": "csharp",
  ".cpp": "cpp",
  ".c": "c",
  ".h": "c",
  ".json": "json",
  ".yaml": "yaml",
  ".yml": "yaml",
  ".md": "markdown",
  ".sh": "shell",
  ".bash": "shell",
};

const ALWAYS_IGNORE = [
  "node_modules/**",
  ".git/**",
  "dist/**",
  "build/**",
  ".next/**",
  "out/**",
  "coverage/**",
  "*.min.js",
  "*.bundle.js",
  "*.lock",
  "yarn.lock",
  "package-lock.json",
  "pnpm-lock.yaml",
  "*.png",
  "*.jpg",
  "*.jpeg",
  "*.gif",
  "*.svg",
  "*.ico",
  "*.woff",
  "*.woff2",
  "*.ttf",
  "*.eot",
  "*.pdf",
  "*.zip",
  "*.tar.gz",
];

export async function scanRepo(rootPath: string): Promise<RepoMap> {
  logger.step("Scanning repository structure...");

  // Load .gitignore rules
  const ig = ignore();
  ig.add(ALWAYS_IGNORE);

  const gitignorePath = join(rootPath, ".gitignore");
  if (existsSync(gitignorePath)) {
    const gitignoreContent = await readFile(gitignorePath, "utf-8");
    ig.add(gitignoreContent);
  }

  // Glob all files
  const allFiles = await glob("**/*", {
    cwd: rootPath,
    nodir: true,
    dot: false,
  });

  const filteredFiles = allFiles.filter((f) => !ig.ignores(f));

  logger.step(`Found ${filteredFiles.length} files to analyze`);

  const repoMap: RepoMap = {};
  const MAX_FILES = 500; // Safety cap

  for (const filePath of filteredFiles.slice(0, MAX_FILES)) {
    const absPath = join(rootPath, filePath);
    try {
      const content = await readFile(absPath, "utf-8");
      const summary = buildFileSummary(filePath, content);
      repoMap[filePath] = summary;
    } catch {
      // Binary or unreadable file — skip
    }
  }

  return repoMap;
}

export function buildFileSummary(filePath: string, content: string): FileSummary {
  const ext = extname(filePath).toLowerCase();
  const language = LANGUAGE_MAP[ext] ?? "unknown";

  const symbols = extractSymbols(content, language);
  const imports = extractImports(content, language);

  return {
    path: filePath,
    language,
    summary: inferFilePurpose(filePath, content, language),
    symbols,
    imports,
    sizeBytes: Buffer.byteLength(content, "utf-8"),
    tokenEstimate: estimateTokens(content),
  };
}

function extractSymbols(content: string, language: string): string[] {
  const symbols: string[] = [];

  if (language === "typescript" || language === "javascript") {
    // Functions
    const fnMatches = content.matchAll(
      /(?:export\s+)?(?:async\s+)?function\s+(\w+)/g
    );
    for (const m of fnMatches) symbols.push(m[1] as string);

    // Classes
    const classMatches = content.matchAll(/(?:export\s+)?class\s+(\w+)/g);
    for (const m of classMatches) symbols.push(m[1] as string);

    // Exported consts (arrow functions, objects)
    const constMatches = content.matchAll(/export\s+(?:const|let)\s+(\w+)/g);
    for (const m of constMatches) symbols.push(m[1] as string);

    // Interfaces and types
    const typeMatches = content.matchAll(
      /export\s+(?:interface|type)\s+(\w+)/g
    );
    for (const m of typeMatches) symbols.push(m[1] as string);
  } else if (language === "python") {
    const defMatches = content.matchAll(/^(?:def|class|async def)\s+(\w+)/gm);
    for (const m of defMatches) symbols.push(m[1] as string);
  }

  return [...new Set(symbols)].slice(0, 20);
}

function extractImports(content: string, language: string): string[] {
  const imports: string[] = [];

  if (language === "typescript" || language === "javascript") {
    const matches = content.matchAll(/import\s+.*?from\s+['"]([^'"]+)['"]/g);
    for (const m of matches) imports.push(m[1] as string);

    const requires = content.matchAll(/require\(['"]([^'"]+)['"]\)/g);
    for (const m of requires) imports.push(m[1] as string);
  } else if (language === "python") {
    const matches = content.matchAll(
      /(?:^import|^from)\s+([^\s]+)/gm
    );
    for (const m of matches) imports.push(m[1] as string);
  }

  return [...new Set(imports)].slice(0, 20);
}

function inferFilePurpose(
  filePath: string,
  _content: string,
  language: string
): string {
  const lower = filePath.toLowerCase();

  // Path-based heuristics
  if (lower.includes("auth")) return "Authentication logic";
  if (lower.includes("login") || lower.includes("signin")) return "Login/sign-in UI or logic";
  if (lower.includes("token")) return "Token management";
  if (lower.includes("middleware")) return "Middleware / request interceptor";
  if (lower.includes("router") || lower.includes("routes")) return "Route definitions";
  if (lower.includes("api")) return "API client or server handler";
  if (lower.includes("store") || lower.includes("redux") || lower.includes("zustand")) return "State management store";
  if (lower.includes("hook")) return "React custom hook";
  if (lower.includes("component") || lower.includes(".tsx") || lower.includes(".jsx")) return "UI component";
  if (lower.includes("utils") || lower.includes("helpers")) return "Utility helpers";
  if (lower.includes("config")) return "Configuration";
  if (lower.includes("test") || lower.includes("spec")) return "Test suite";
  if (lower.includes("schema")) return "Data schema / validation";
  if (lower.includes("service")) return "Service layer";
  if (lower.includes("model")) return "Data model";
  if (lower.includes("controller")) return "Controller / request handler";

  return `${language} source file`;
}

export async function detectStack(rootPath: string): Promise<StackInfo> {
  const check = (file: string) => existsSync(join(rootPath, file));

  const configFiles: string[] = [];
  const frameworks: string[] = [];
  let primaryLanguage: StackInfo["primaryLanguage"] = "other";
  let packageManager: StackInfo["packageManager"] = "unknown";
  let testFramework: string | null = null;

  // Package manager
  if (check("package.json")) {
    const pkg = JSON.parse(
      await readFile(join(rootPath, "package.json"), "utf-8")
    );
    const allDeps = {
      ...pkg.dependencies,
      ...pkg.devDependencies,
    };

    // Language
    if (allDeps["typescript"] || check("tsconfig.json")) {
      primaryLanguage = "typescript";
    } else {
      primaryLanguage = "javascript";
    }

    // Frameworks
    if (allDeps["next"]) frameworks.push("Next.js");
    if (allDeps["react"]) frameworks.push("React");
    if (allDeps["vue"]) frameworks.push("Vue");
    if (allDeps["svelte"]) frameworks.push("Svelte");
    if (allDeps["express"]) frameworks.push("Express");
    if (allDeps["fastify"]) frameworks.push("Fastify");
    if (allDeps["react-native"]) frameworks.push("React Native");
    if (allDeps["@nestjs/core"]) frameworks.push("NestJS");
    if (allDeps["hono"]) frameworks.push("Hono");

    // Test framework
    if (allDeps["vitest"]) testFramework = "vitest";
    else if (allDeps["jest"]) testFramework = "jest";
    else if (allDeps["mocha"]) testFramework = "mocha";

    // Package manager
    if (check("pnpm-lock.yaml")) packageManager = "pnpm";
    else if (check("yarn.lock")) packageManager = "yarn";
    else if (check("bun.lockb")) packageManager = "bun";
    else packageManager = "npm";

    configFiles.push("package.json");
  } else if (check("requirements.txt") || check("pyproject.toml") || check("setup.py")) {
    primaryLanguage = "python";
    packageManager = "pip";
    if (check("requirements.txt")) configFiles.push("requirements.txt");
    if (check("pyproject.toml")) configFiles.push("pyproject.toml");
  } else if (check("go.mod")) {
    primaryLanguage = "go";
    packageManager = "go";
    configFiles.push("go.mod");
  } else if (check("Cargo.toml")) {
    primaryLanguage = "rust";
    packageManager = "cargo";
    configFiles.push("Cargo.toml");
  }

  if (check("tsconfig.json")) configFiles.push("tsconfig.json");
  if (check(".eslintrc.json") || check(".eslintrc.js")) configFiles.push(".eslintrc");
  if (check("vitest.config.ts") || check("vitest.config.js")) configFiles.push("vitest.config");
  if (check("jest.config.js") || check("jest.config.ts")) configFiles.push("jest.config");

  return {
    primaryLanguage,
    frameworks,
    packageManager,
    hasTests: testFramework !== null,
    testFramework,
    configFiles,
  };
}

/**
 * Render the repo map as a compact string for LLM context
 */
export function renderRepoMap(repoMap: RepoMap, maxEntries = 200): string {
  const entries = Object.values(repoMap).slice(0, maxEntries);

  const grouped: Record<string, FileSummary[]> = {};
  for (const entry of entries) {
    const parts = entry.path.split("/");
    const dir = parts.length > 1 ? parts.slice(0, -1).join("/") : ".";
    if (!grouped[dir]) grouped[dir] = [];
    grouped[dir]!.push(entry);
  }

  const lines: string[] = [];
  for (const [dir, files] of Object.entries(grouped)) {
    lines.push(`\n📁 ${dir}/`);
    for (const f of files) {
      const syms = f.symbols.length > 0 ? ` [${f.symbols.slice(0, 5).join(", ")}]` : "";
      lines.push(`  ${f.path.split("/").pop()} — ${f.summary}${syms}`);
    }
  }

  return lines.join("\n");
}
