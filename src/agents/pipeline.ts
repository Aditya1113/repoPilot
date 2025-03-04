import type {
  PilotTask,
  PipelineState,
  RepoPilotConfig,
} from "../types/index.js";
import { initLLM } from "../utils/llm.js";
import { logger, setVerbose } from "../utils/logger.js";
import { runUnderstandAgent } from "./understand.js";
import { runPlannerAgent } from "./planner.js";
import { runResearchAgent } from "./research.js";
import { runCodeAgent } from "./code.js";
import { runCriticAgent } from "./critic.js";
import { runPRAgent, generateBranchName } from "./pr.js";

export async function runPipeline(
  taskDescription: string,
  repoPath: string,
  repoSlug: string,
  config: RepoPilotConfig
): Promise<PipelineState> {
  logger.banner();

  setVerbose(config.verbose);
  initLLM(config.anthropicApiKey, config.model);

  const task: PilotTask = {
    description: taskDescription,
    branchName: generateBranchName(taskDescription),
  };

  const state: PipelineState = {
    task,
    currentPhase: "understand",
    errors: [],
    startedAt: new Date(),
  };

  logger.info(`Task: "${taskDescription}"`);
  logger.info(`Repo: ${repoPath}`);
  logger.info(`Branch: ${task.branchName}`);
  logger.divider();

  try {
    // Phase 1: Understand
    state.currentPhase = "understand";
    state.repoContext = await runUnderstandAgent(task, repoPath, repoSlug);

    // Phase 2: Plan
    state.currentPhase = "plan";
    state.plan = await runPlannerAgent(task, state.repoContext);

    // Phase 3: Research
    state.currentPhase = "research";
    state.research = await runResearchAgent(state.plan, state.repoContext);

    // Phase 4: Code
    state.currentPhase = "code";
    state.edits = await runCodeAgent(
      state.plan,
      state.research,
      state.repoContext
    );

    // Phase 5: Critic
    state.currentPhase = "critic";
    const { review, finalEdits } = await runCriticAgent(
      state.edits,
      state.plan,
      state.research,
      state.repoContext
    );
    state.review = review;
    state.edits = finalEdits;

    // Phase 6: PR
    state.currentPhase = "pr";
    state.pr = await runPRAgent(
      task,
      state.edits,
      state.review,
      state.plan,
      state.repoContext,
      config.githubToken,
      config.dryRun
    );

    state.completedAt = new Date();

    const elapsed = (
      (state.completedAt.getTime() - state.startedAt.getTime()) /
      1000
    ).toFixed(1);

    logger.divider();
    logger.success(`Pipeline complete in ${elapsed}s`);

    if (state.pr.url) {
      logger.success(`PR: ${state.pr.url}`);
    } else if (config.dryRun) {
      logger.info("Dry run complete — no PR created");
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    state.errors.push({
      phase: state.currentPhase,
      message,
      fatal: true,
      timestamp: new Date(),
    });

    logger.error(`Pipeline failed at phase "${state.currentPhase}": ${message}`);
    if (config.verbose && err instanceof Error && err.stack) {
      console.error(err.stack);
    }
  }

  return state;
}
