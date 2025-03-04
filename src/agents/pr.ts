import { writeFile, mkdir } from "fs/promises";
import { dirname, join } from "path";
import { Octokit } from "@octokit/rest";
import simpleGit, { type SimpleGit } from "simple-git";
import type {
  RepoContext,
  Plan,
  CodeEdit,
  CriticReview,
  PRPayload,
  PilotTask,
} from "../types/index.js";
import { completeJSON } from "../utils/llm.js";
import { logger } from "../utils/logger.js";

interface PRContentResponse {
  title: string;
  body: string;
  commitMessages: string[];
}

export async function runPRAgent(
  task: PilotTask,
  edits: CodeEdit[],
  review: CriticReview,
  plan: Plan,
  ctx: RepoContext,
  githubToken: string,
  dryRun: boolean
): Promise<PRPayload> {
  logger.phase("pr", "Creating pull request");

  // Step 1: Apply edits to disk
  logger.step("Applying changes to files...");
  await applyEdits(edits, ctx.rootPath);

  // Step 2: Generate PR content via LLM
  logger.step("Writing PR description...");
  const prContent = await generatePRContent(task, edits, plan, review);

  if (dryRun) {
    logger.warn("DRY RUN: Skipping git commit and GitHub PR creation");
    logger.info(`Branch would be: ${task.branchName}`);
    logger.info(`PR Title: ${prContent.title}`);
    logger.info(`\nPR Body:\n${prContent.body}`);

    return {
      title: prContent.title,
      body: prContent.body,
      branchName: task.branchName,
      baseBranch: ctx.defaultBranch,
      commits: edits.map((e, i) => ({
        message: prContent.commitMessages[i] ?? `chore: update ${e.filePath}`,
        files: [e.filePath],
      })),
    };
  }

  // Step 3: Git operations
  const git = simpleGit(ctx.rootPath);

  // Check if we're in a real git repo
  const isRepo = await git.checkIsRepo().catch(() => false);
  if (!isRepo) {
    throw new Error(`${ctx.rootPath} is not a git repository`);
  }

  // Create and checkout new branch
  logger.step(`Creating branch: ${task.branchName}`);
  await git.checkoutLocalBranch(task.branchName);

  // Stage and commit each edit
  logger.step("Committing changes...");
  const commits = await commitEdits(git, edits, prContent.commitMessages);

  // Push branch
  logger.step(`Pushing branch to origin...`);
  try {
    await git.push("origin", task.branchName, ["--set-upstream"]);
  } catch (err) {
    logger.warn(`Could not push to origin: ${String(err)}`);
    logger.info("Skipping GitHub PR creation (no remote)");
    return {
      title: prContent.title,
      body: prContent.body,
      branchName: task.branchName,
      baseBranch: ctx.defaultBranch,
      commits,
    };
  }

  // Step 4: Create GitHub PR
  logger.step("Creating GitHub PR...");
  const octokit = new Octokit({ auth: githubToken });

  try {
    const pr = await octokit.pulls.create({
      owner: ctx.owner,
      repo: ctx.repo,
      title: prContent.title,
      body: prContent.body,
      head: task.branchName,
      base: ctx.defaultBranch,
    });

    logger.success(`PR created: ${pr.data.html_url}`);

    // Add labels if possible
    try {
      await octokit.issues.addLabels({
        owner: ctx.owner,
        repo: ctx.repo,
        issue_number: pr.data.number,
        labels: ["repopilot", "automated"],
      });
    } catch {
      // Labels might not exist — that's fine
    }

    return {
      title: prContent.title,
      body: prContent.body,
      branchName: task.branchName,
      baseBranch: ctx.defaultBranch,
      commits,
      url: pr.data.html_url,
      number: pr.data.number,
    };
  } catch (err) {
    logger.error(`Failed to create GitHub PR: ${String(err)}`);
    logger.info("Changes are committed and pushed. Create the PR manually.");
    return {
      title: prContent.title,
      body: prContent.body,
      branchName: task.branchName,
      baseBranch: ctx.defaultBranch,
      commits,
    };
  }
}

async function applyEdits(edits: CodeEdit[], rootPath: string): Promise<void> {
  for (const edit of edits) {
    const absPath = join(rootPath, edit.filePath);

    if (edit.editType === "delete") {
      const { unlink } = await import("fs/promises");
      await unlink(absPath).catch(() => {});
      logger.fileEdit(edit.filePath, "delete");
      continue;
    }

    if (!edit.newContent) {
      logger.warn(`Skipping ${edit.filePath} — no content generated`);
      continue;
    }

    // Ensure directory exists
    await mkdir(dirname(absPath), { recursive: true });
    await writeFile(absPath, edit.newContent, "utf-8");
    logger.fileEdit(edit.filePath, edit.editType);
  }
}

async function commitEdits(
  git: SimpleGit,
  edits: CodeEdit[],
  commitMessages: string[]
): Promise<Array<{ message: string; files: string[] }>> {
  const commits: Array<{ message: string; files: string[] }> = [];

  for (let i = 0; i < edits.length; i++) {
    const edit = edits[i]!;
    const message = commitMessages[i] ?? generateFallbackCommitMessage(edit);

    await git.add(edit.filePath);
    await git.commit(message);

    commits.push({ message, files: [edit.filePath] });
    logger.step(`Committed: ${message}`);
  }

  return commits;
}

async function generatePRContent(
  task: PilotTask,
  edits: CodeEdit[],
  plan: Plan,
  review: CriticReview
): Promise<PRContentResponse> {
  const editsSummary = edits
    .map((e) => `- **${e.editType}** \`${e.filePath}\`: ${e.description}`)
    .join("\n");

  const userPrompt = `Generate a professional GitHub pull request for these changes.

## Task
${task.description}

## Changes Made
${editsSummary}

## Plan Executed
${plan.steps.map((s) => `- ${s.title}: ${s.description}`).join("\n")}

## Review Notes
Risk level: ${review.riskLevel}
${review.summary}
${review.issues.length > 0 ? `\nIssues addressed:\n${review.issues.map((i) => `- [${i.severity}] ${i.description}`).join("\n")}` : ""}

Return JSON:
{
  "title": "concise PR title (max 72 chars, imperative mood, e.g. 'fix: handle token expiry on iOS login')",
  "body": "full markdown PR body with: ## Summary, ## Changes, ## Testing, ## Notes sections",
  "commitMessages": ${JSON.stringify(edits.map((e) => `placeholder for ${e.filePath}`))}
}

commitMessages: one per edit, conventional commit format (fix:, feat:, refactor:, chore:, test:)`;

  return completeJSON<PRContentResponse>(
    [{ role: "user", content: userPrompt }],
    { maxTokens: 2000 }
  );
}

function generateFallbackCommitMessage(edit: CodeEdit): string {
  const prefix =
    edit.editType === "create"
      ? "feat"
      : edit.editType === "delete"
      ? "chore"
      : "fix";
  const fileName = edit.filePath.split("/").pop() ?? edit.filePath;
  return `${prefix}: update ${fileName}`;
}

export function generateBranchName(taskDescription: string): string {
  const slug = taskDescription
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 50)
    .replace(/-$/, "");

  const timestamp = Date.now().toString(36);
  return `repopilot/${slug}-${timestamp}`;
}