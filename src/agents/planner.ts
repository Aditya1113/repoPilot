import { complete } from "../utils/llm.js";

export interface PlanStep {
  id: string;
  title: string;
  description: string;
  targetFiles: string[];
}

export interface Plan {
  steps: PlanStep[];
  filesToRead: string[];
}

export async function runPlannerAgent(task: string, repoSummary: string): Promise<Plan> {
  const response = await complete(
    [{ role: "user", content: `Task: ${task}\n\nRepo: ${repoSummary}\n\nCreate a step-by-step plan. Return JSON.` }],
    { maxTokens: 2000 }
  );
  
  // TODO: proper JSON parsing with error handling
  return JSON.parse(response) as Plan;
}
