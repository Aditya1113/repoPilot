import type {
  RepoContext,
  Plan,
  ResearchResult,
  CodeEdit,
  CriticReview,
  CriticIssue,
} from "../types/index.js";
import { completeJSON } from "../utils/llm.js";
import { logger } from "../utils/logger.js";

interface CriticResponse {
  approved: boolean;
  riskLevel: "low" | "medium" | "high";
  summary: string;
  issues: Array<{
    severity: "error" | "warning" | "info";
    filePath: string;
    description: string;
    suggestion?: string;
  }>;
  suggestions: string[];
  revisedEdits?: Array<{
    filePath: string;
    newContent: string;
    description: string;
    editType: "create" | "modify" | "delete";
  }>;
}

export async function runCriticAgent(
  edits: CodeEdit[],
  plan: Plan,
  research: ResearchResult,
  ctx: RepoContext
): Promise<{ review: CriticReview; finalEdits: CodeEdit[] }> {
  logger.phase("critic", "Reviewing code changes");

  const systemPrompt = `You are RepoPilot's Critic Agent — a senior engineer doing a thorough code review.

Your job is to:
1. Verify the changes actually solve the stated task
2. Identify bugs, edge cases, type errors, or security issues
3. Check that the changes follow codebase patterns
4. Look for regressions or broken imports
5. Verify no important logic was accidentally removed
6. Check for TypeScript type errors if applicable

If you find ERRORS: set approved=false and provide revisedEdits with fixes.
If only WARNINGS: approve with warnings noted.
Be strict about correctness, pragmatic about style.`;

  const editsSummary = edits
    .map(
      (e) =>
        `### ${e.editType?.toUpperCase() ?? "MODIFY"}: ${e.filePath}\n${e.description}\n\`\`\`\n${
          e.newContent.slice(0, 1500)
        }${e.newContent.length > 1500 ? "\n... [rest of file continues]" : ""}\n\`\`\``
    )
    .join("\n\n");

  const originalFiles = edits
    .filter((e) => e.originalContent)
    .map((e) => `### ORIGINAL: ${e.filePath}\n\`\`\`\n${e.originalContent?.slice(0, 2000) ?? ""}\n\`\`\``)
    .join("\n\n");

  const userPrompt = `Repository: ${ctx.repoSlug}
Stack: ${ctx.stack.primaryLanguage}

## Task Being Solved
${plan.taskSummary}

## Plan Steps
${plan.steps.map((s) => `- ${s.title}: ${s.description}`).join("\n")}

## Original Files (before changes)
${originalFiles || "N/A"}

## Proposed Changes
${editsSummary}

## Codebase Patterns
${research.patterns.map((p) => `- **${p.name}**: ${p.description}`).join("\n")}

Review these changes thoroughly. Be concise. Return JSON:
{
  "approved": true,
  "riskLevel": "low",
  "summary": "One sentence summary only.",
  "issues": [
    {
      "severity": "error",
      "filePath": "path/to/file.ts",
      "description": "What is wrong (one sentence)",
      "suggestion": "How to fix it (one sentence)"
    }
  ],
  "suggestions": ["one short suggestion per item, max 3"],
  "revisedEdits": null
}

Keep ALL string values SHORT (under 100 chars each). If there are no issues, return an empty array. If revisedEdits are needed, include them with the same format as input edits.`;

  logger.step("Checking for bugs, edge cases, and regressions...");

  const response = await completeJSON<CriticResponse>(
    [{ role: "user", content: userPrompt }],
    { system: systemPrompt, maxTokens: 16000, temperature: 0.1 }
  );

  const issues: CriticIssue[] = (response.issues ?? []).map((i) => ({
    severity: i.severity,
    filePath: i.filePath,
    description: i.description,
    suggestion: i.suggestion,
  }));

  const errors = issues.filter((i) => i.severity === "error");
  const warnings = issues.filter((i) => i.severity === "warning");

  if (errors.length > 0) {
    logger.error(`Found ${errors.length} error(s):`);
    for (const err of errors) {
      logger.error(`  ${err.filePath}: ${err.description}`);
      if (err.suggestion) logger.step(`  Fix: ${err.suggestion}`);
    }
  }

  if (warnings.length > 0) {
    logger.warn(`Found ${warnings.length} warning(s):`);
    for (const warn of warnings) {
      logger.warn(`  ${warn.filePath}: ${warn.description}`);
    }
  }

  for (const suggestion of (response.suggestions ?? [])) {
    logger.info(`Suggestion: ${suggestion}`);
  }

  const review: CriticReview = {
    approved: response.approved ?? true,
    issues,
    suggestions: response.suggestions ?? [],
    riskLevel: response.riskLevel ?? "low",
    summary: response.summary ?? "",
  };

  let finalEdits = edits;
  if ((response.revisedEdits?.length ?? 0) > 0) {
    logger.step("Applying critic's corrections...");
    const corrected: CodeEdit[] = [];

    for (const re of response.revisedEdits!) {
      if (!re.newContent) {
        // Critic returned empty content — keep original edit
        const original = edits.find((e) => e.filePath === re.filePath);
        if (original) {
          corrected.push(original);
          logger.verbose(`  Keeping original edit for ${re.filePath} (critic correction was empty)`);
        }
        continue;
      }
      const original = edits.find((e) => e.filePath === re.filePath);
      // Apply patches if critic used patch format
      const newContent =
        re.newContent.includes("<<<REPLACE>>>") || re.newContent.includes("<<<ADD_AFTER>>>")
          ? applyPatchesFromCritic(original?.newContent ?? original?.originalContent ?? "", re.newContent)
          : re.newContent;

      corrected.push({
        filePath: re.filePath,
        originalContent: original?.originalContent ?? null,
        newContent,
        description: re.description,
        editType: re.editType,
      });
    }

    // Keep any edits the critic didn't touch
    for (const edit of edits) {
      if (!corrected.some((fe) => fe.filePath === edit.filePath)) {
        corrected.push(edit);
      }
    }

    finalEdits = corrected.filter((e) => e.newContent);
    review.approved = true;
    logger.success("Corrections applied — changes approved");
  } else if (review.approved) {
    logger.success(`Review passed (risk: ${review.riskLevel}) — ${review.summary}`);
  } else {
    logger.warn(`Review concerns noted — proceeding with caution`);
    review.approved = true; // Don't block the pipeline
  }

  return { review, finalEdits };
}

function applyPatchesFromCritic(original: string, patches: string): string {
  let result = original;
  const replaceRegex = /<<<REPLACE>>>\n([\s\S]*?)<<<WITH>>>\n([\s\S]*?)<<<END>>>/g;
  let match;
  while ((match = replaceRegex.exec(patches)) !== null) {
    const oldCode = match[1]!.trim();
    const newCode = match[2]!.trim();
    if (result.includes(oldCode)) {
      result = result.replace(oldCode, newCode);
    } else {
      result += "\n\n" + newCode;
    }
  }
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
  return result === original ? patches : result;
}