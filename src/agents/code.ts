import type {
  RepoContext,
  Plan,
  ResearchResult,
  CodeEdit,
} from "../types/index.js";
import { completeJSON } from "../utils/llm.js";
import { logger } from "../utils/logger.js";

interface CodeAgentResponse {
  edits: Array<{
    filePath: string;
    newContent: string;
    description: string;
    editType: "create" | "modify" | "delete";
  }>;
  reasoning: string;
  confidence: "high" | "medium" | "low";
  warnings: string[];
}

export async function runCodeAgent(
  plan: Plan,
  research: ResearchResult,
  ctx: RepoContext
): Promise<CodeEdit[]> {
  logger.phase("code", "Writing code changes");

  const systemPrompt = `You are RepoPilot's Code Agent — an expert software engineer who writes precise, production-quality code changes.

Rules:
- For SMALL files (<100 lines): return the complete file content in newContent
- For LARGE files (>100 lines): return ONLY the changed/added functions in newContent using patch format
- Follow the existing code style, patterns, and conventions EXACTLY
- Do not add unnecessary comments or change unrelated code

PATCH FORMAT for large files:
<<<REPLACE>>>
function oldFunctionName() {
  // exact existing code to find and replace
}
<<<WITH>>>
function oldFunctionName() {
  // new implementation
}
<<<END>>>

<<<ADD_AFTER>>> exactLineOrFunctionToInsertAfter
// new code to add
<<<END>>>

CRITICAL: editType must be exactly "modify", "create", or "delete". Never leave undefined.
CRITICAL: Never use "..." or truncate. Split into more patches if needed.`;

  const fileContext = Object.entries(research.fileContents)
    .map(([path, content]) => {
      const lines = content.split("\n").length;
      const preview = lines > 100
        ? content.split("\n").slice(0, 60).join("\n") + `\n... [${lines} total lines, use patch format]`
        : content;
      return `### ${path} (${lines} lines)\n\`\`\`\n${preview}\n\`\`\``;
    })
    .join("\n\n");

  const snippetContext = research.relevantSnippets.length > 0
    ? `\n## Key Code Locations\n` +
      research.relevantSnippets
        .map((s) => `**${s.filePath}** lines ${s.startLine}-${s.endLine} — ${s.relevanceReason}\n\`\`\`\n${s.content}\n\`\`\``)
        .join("\n\n")
    : "";

  const patternContext = research.patterns.length > 0
    ? `\n## Patterns to Follow\n` +
      research.patterns.map((p) => `**${p.name}**: ${p.description}`).join("\n")
    : "";

  const userPrompt = `Repository: ${ctx.repoSlug}
Stack: ${ctx.stack.primaryLanguage} / ${ctx.stack.frameworks.join(", ") || "none"}

## Task
${plan.taskSummary}

## Plan
${plan.steps.map((s, i) => `${i + 1}. **${s.title}**: ${s.description}`).join("\n")}
${patternContext}
${snippetContext}

## Source Files
${fileContext}

Implement the required changes. Return JSON:
{
  "edits": [
    {
      "filePath": "relative/path/from/repo/root.js",
      "newContent": "full content for small files OR patch format for large files",
      "description": "what was changed (one sentence)",
      "editType": "modify"
    }
  ],
  "reasoning": "one sentence",
  "confidence": "high",
  "warnings": []
}`;

  logger.step("Generating code changes (this may take a moment)...");

  const response = await completeJSON<CodeAgentResponse>(
    [{ role: "user", content: userPrompt }],
    { system: systemPrompt, maxTokens: 16000, temperature: 0.1 }
  );

  const edits: CodeEdit[] = (response.edits ?? [])
    .filter((e) => e && e.filePath && e.newContent)
    .map((e) => {
      const original = research.fileContents[e.filePath] ?? null;
      const newContent =
        e.newContent.includes("<<<REPLACE>>>") || e.newContent.includes("<<<ADD_AFTER>>>")
          ? applyPatches(original ?? "", e.newContent)
          : e.newContent;

      return {
        filePath: e.filePath,
        originalContent: original,
        newContent,
        description: e.description ?? `Update ${e.filePath}`,
        editType: e.editType ?? "modify",
      };
    });

  logger.success(`Generated ${edits.length} file edits (confidence: ${response.confidence ?? "unknown"})`);
  for (const edit of edits) {
    logger.fileEdit(edit.filePath, edit.editType);
    logger.step(`  ${edit.description}`);
  }

  if (response.warnings?.length > 0) {
    for (const warning of response.warnings) {
      logger.warn(warning);
    }
  }

  logger.verbose(`Reasoning: ${response.reasoning ?? "none"}`);

  return edits;
}

/**
 * Apply patch-format changes to original file content
 */
function applyPatches(original: string, patches: string): string {
  let result = original;

  // Handle REPLACE patches
  const replaceRegex = /<<<REPLACE>>>\n([\s\S]*?)<<<WITH>>>\n([\s\S]*?)<<<END>>>/g;
  let match;
  while ((match = replaceRegex.exec(patches)) !== null) {
    const oldCode = match[1]!.trim();
    const newCode = match[2]!.trim();
    if (result.includes(oldCode)) {
      result = result.replace(oldCode, newCode);
    } else {
      // Fuzzy: match on first line
      const firstLine = oldCode.split("\n")[0]!.trim();
      const idx = result.indexOf(firstLine);
      if (idx !== -1) {
        const endIdx = result.indexOf("\n}", idx) + 2;
        result = result.slice(0, idx) + newCode + (endIdx > 1 ? result.slice(endIdx) : "");
      } else {
        result += "\n\n" + newCode;
      }
    }
  }

  // Handle ADD_AFTER patches
  const addAfterRegex = /<<<ADD_AFTER>>>\s*(.+)\n([\s\S]*?)<<<END>>>/g;
  while ((match = addAfterRegex.exec(patches)) !== null) {
    const anchor = match[1]!.trim();
    const newCode = match[2]!.trim();
    const idx = result.indexOf(anchor);
    if (idx !== -1) {
      const insertAt = result.indexOf("\n", idx) + 1;
      result = result.slice(0, insertAt) + newCode + "\n" + result.slice(insertAt);
    } else {
      result += "\n\n" + newCode;
    }
  }

  // If nothing matched, treat patches as full file content
  if (result === original) {
    return patches;
  }

  return result;
}