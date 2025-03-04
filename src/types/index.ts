// ─── Core Domain Types ──────────────────────────────────────────────────────

export interface RepoContext {
  /** Absolute path to the cloned/local repo */
  rootPath: string;
  /** GitHub owner/repo string e.g. "vercel/next.js" */
  repoSlug: string;
  owner: string;
  repo: string;
  defaultBranch: string;
  /** Detected primary language/framework(s) */
  stack: StackInfo;
  /** Lightweight map of files: path → summary */
  repoMap: RepoMap;
  /** Total token estimate of the repo map */
  repoMapTokens: number;
}

export interface StackInfo {
  primaryLanguage: "typescript" | "javascript" | "python" | "go" | "rust" | "java" | "other";
  frameworks: string[];
  packageManager: "npm" | "yarn" | "pnpm" | "bun" | "pip" | "cargo" | "go" | "unknown";
  hasTests: boolean;
  testFramework: string | null;
  configFiles: string[];
}

export type RepoMap = Record<string, FileSummary>;

export interface FileSummary {
  path: string;
  language: string;
  /** One-line description of what this file does */
  summary: string;
  /** Key exports, functions, classes */
  symbols: string[];
  /** Files this file imports */
  imports: string[];
  sizeBytes: number;
  tokenEstimate: number;
}

// ─── Agent Pipeline Types ────────────────────────────────────────────────────

export interface PilotTask {
  /** Raw user-provided task description */
  description: string;
  /** Optional GitHub issue number */
  issueNumber?: number | undefined;
  /** Working branch name (generated) */
  branchName: string;
}

export interface PlanStep {
  id: string;
  title: string;
  description: string;
  /** Files likely to be involved */
  targetFiles: string[];
  /** Dependencies on other step IDs */
  dependsOn: string[];
  status: "pending" | "in_progress" | "done" | "skipped";
}

export interface Plan {
  taskSummary: string;
  steps: PlanStep[];
  /** Files the planner wants read before coding */
  filesToRead: string[];
}

export interface ResearchResult {
  /** path → full file content */
  fileContents: Record<string, string>;
  /** Relevant snippets with context */
  relevantSnippets: CodeSnippet[];
  /** Patterns found across the codebase */
  patterns: Pattern[];
}

export interface CodeSnippet {
  filePath: string;
  startLine: number;
  endLine: number;
  content: string;
  relevanceReason: string;
}

export interface Pattern {
  name: string;
  description: string;
  examples: string[];
}

export interface CodeEdit {
  filePath: string;
  /** Original content (null = new file) */
  originalContent: string | null;
  /** New content */
  newContent: string;
  /** Human-readable description of the change */
  description: string;
  editType: "create" | "modify" | "delete";
}

export interface CriticReview {
  approved: boolean;
  issues: CriticIssue[];
  suggestions: string[];
  riskLevel: "low" | "medium" | "high";
  summary: string;
}

export interface CriticIssue {
  severity: "error" | "warning" | "info";
  filePath: string;
  description: string;
  suggestion?: string | undefined;
}

export interface PRPayload {
  title: string;
  body: string;
  branchName: string;
  baseBranch: string;
  commits: CommitInfo[];
  /** GitHub PR URL after creation */
  url?: string | undefined;
  number?: number | undefined;
}

export interface CommitInfo {
  message: string;
  files: string[];
}

// ─── Pipeline State ──────────────────────────────────────────────────────────

export type AgentPhase =
  | "understand"
  | "plan"
  | "research"
  | "code"
  | "critic"
  | "pr";

export interface PipelineState {
  task: PilotTask;
  repoContext?: RepoContext | undefined;
  plan?: Plan | undefined;
  research?: ResearchResult | undefined;
  edits?: CodeEdit[] | undefined;
  review?: CriticReview | undefined;
  pr?: PRPayload | undefined;
  currentPhase: AgentPhase;
  errors: PipelineError[];
  startedAt: Date;
  completedAt?: Date | undefined;
}

export interface PipelineError {
  phase: AgentPhase;
  message: string;
  fatal: boolean;
  timestamp: Date;
}

// ─── Config ──────────────────────────────────────────────────────────────────

export interface RepoPilotConfig {
  anthropicApiKey: string;
  githubToken: string;
  model: string;
  maxTokensPerFile: number;
  maxFilesInContext: number;
  autoMergePR: boolean;
  dryRun: boolean;
  verbose: boolean;
}
