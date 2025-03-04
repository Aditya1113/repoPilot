import type { RepoContext, PilotTask, Plan, PlanStep } from "../types/index.js";
import { completeJSON } from "../utils/llm.js";
import { renderRepoMap } from "../utils/scanner.js";
import { logger } from "../utils/logger.js";

interface PlannerResponse {
  taskSummary: string;
  steps: Array<{
    id: string;
    title: string;
    description: string;
    targetFiles: string[];
    dependsOn: string[];
  }>;
  filesToRead: string[];
  reasoning: string;
}

export async function runPlannerAgent(
  task: PilotTask,
  ctx: RepoContext
): Promise<Plan> {
  logger.phase("plan", "Building execution plan");

  const mapText = renderRepoMap(ctx.repoMap, 200);

  const systemPrompt = `You are RepoPilot's Planner Agent — an expert software architect who decomposes coding tasks into precise, actionable steps.

You have access to a codebase's file structure and must create a detailed execution plan.

Rules:
- Be specific about which files to read and modify
- Order steps by dependency (setup → find → read → modify → verify)  
- Identify ALL files that need changes, not just the obvious ones
- Consider: tests, types, interfaces, config, and related modules
- Keep steps focused: one concern per step
- filesToRead should include ALL files the Code agent will need`;

  const userPrompt = `Repository: ${ctx.repoSlug}
Stack: ${ctx.stack.primaryLanguage} / ${ctx.stack.frameworks.join(", ") || "no framework"}

Task: "${task.description}"

File structure:
${mapText}

Create a detailed plan to complete this task. Return JSON matching this exact schema:
{
  "taskSummary": "one sentence describing what will be done",
  "steps": [
    {
      "id": "step_1",
      "title": "Short action title",
      "description": "Detailed description of exactly what to do",
      "targetFiles": ["path/to/file.ts"],
      "dependsOn": []
    }
  ],
  "filesToRead": ["all/files/needed/to/complete/task.ts"],
  "reasoning": "brief explanation of your approach"
}`;

  const response = await completeJSON<PlannerResponse>(
    [{ role: "user", content: userPrompt }],
    { system: systemPrompt, maxTokens: 3000 }
  );

  const steps: PlanStep[] = response.steps.map((s) => ({
    ...s,
    status: "pending" as const,
  }));

  logger.success(`Task: ${response.taskSummary}`);
  logger.step(`Created ${steps.length} steps:`);
  for (const step of steps) {
    logger.step(`  [${step.id}] ${step.title}`);
  }

  if (response.filesToRead.length > 0) {
    logger.step(`Files to read: ${response.filesToRead.length}`);
  }

  logger.verbose(`Planner reasoning: ${response.reasoning}`);

  return {
    taskSummary: response.taskSummary,
    steps,
    filesToRead: response.filesToRead,
  };
}
