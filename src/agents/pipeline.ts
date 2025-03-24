// Wiring all agents together for the first time
// This is the integration pass — expect bugs

import { initLLM } from "../utils/llm.js";

export async function runPipeline(task: string, repoPath: string, repoSlug: string) {
  console.log("Starting pipeline...");
  initLLM(process.env.ANTHROPIC_API_KEY!, "claude-opus-4-5");
  
  // TODO: call each agent in sequence
  // understand → plan → research → code → critic → pr
  throw new Error("Pipeline not yet complete");
}
