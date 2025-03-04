// WIP — core types for the pipeline

export interface RepoContext {
  rootPath: string;
  repoSlug: string;
  stack: string;
}

export interface PilotTask {
  description: string;
  branchName: string;
}

// TODO: add Plan, ResearchResult, CodeEdit types
