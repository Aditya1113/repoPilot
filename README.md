<div align="center">

# 🚀 RepoPilot

### AI Coding Agent CLI — From Task to Pull Request, Autonomously

[![TypeScript](https://img.shields.io/badge/TypeScript-5.4-blue?logo=typescript)](https://www.typescriptlang.org/)
[![Node](https://img.shields.io/badge/Node-18%2B-green?logo=node.js)](https://nodejs.org/)
[![Claude](https://img.shields.io/badge/Powered%20by-Claude%20AI-orange)](https://anthropic.com)
[![License](https://img.shields.io/badge/license-MIT-lightgrey)](LICENSE)

</div>

---

RepoPilot is an autonomous AI agent that takes a plain-English task description, understands your codebase, plans the changes, writes the code, reviews it, and opens a ready-to-merge GitHub PR — all without human intervention.

```bash
repopilot "add error handling when the backend server is unreachable"
```

```
🧩  [UNDERSTAND] Analyzing repository structure
    ✓ Detected: javascript · Chrome Extension · npm
    ✓ Repo map built (31.3k estimated tokens)

🧠  [PLAN] Building execution plan
    ✓ Created 6 steps across 4 target files

🔍  [RESEARCH] Reading relevant files
    ✓ Read 6 files · Found 3 relevant snippets · 3 patterns

🛠️   [CODE] Writing code changes
    ✓ Generated 4 file edits (confidence: high)

🧪  [CRITIC] Reviewing code changes
    ✓ Corrections applied — changes approved

📦  [PR] Creating pull request
    ✓ PR created: https://github.com/you/repo/pull/1

Pipeline complete in 197s
```

---

## How It Works

RepoPilot runs a sequential 6-phase agent pipeline. Each phase is a focused Claude call with a tailored system prompt and structured JSON I/O.

```
┌──────────────────────────────────────────────────────────────┐
│                                                              │
│   Task: "add rate limiting to /api/login"                    │
│                          │                                   │
│                          ▼                                   │
│   ┌──────────┐    ┌──────────┐    ┌────────────┐            │
│   │🧩Understand│──▶│ 🧠 Plan  │──▶│ 🔍 Research│            │
│   │           │    │          │    │            │            │
│   │Scan files │    │Break into│    │Read files  │            │
│   │Detect stack│   │steps     │    │Find patterns│           │
│   │Build map  │    │ID targets│    │Key snippets│            │
│   └──────────┘    └──────────┘    └─────┬──────┘            │
│                                         │                    │
│                                         ▼                    │
│   ┌──────────┐    ┌──────────┐    ┌────────────┐            │
│   │  📦 PR   │◀──│ 🧪 Critic│◀──│  🛠️  Code  │            │
│   │           │    │          │    │            │            │
│   │Commit     │    │Review for│    │Write patches│           │
│   │Push branch│    │bugs/types│    │Follow style│            │
│   │Open PR    │    │Self-correct│  │Patch format│            │
│   └──────────┘    └──────────┘    └────────────┘            │
│                          │                                   │
│                          ▼                                   │
│            https://github.com/you/repo/pull/42              │
│                                                              │
└──────────────────────────────────────────────────────────────┘
```

### Phase Breakdown

**🧩 Understand** — Scans the repo using glob (respects `.gitignore`), extracts symbols and imports from each file, detects the tech stack from `package.json` / `tsconfig.json` / lock files, and builds a lightweight `RepoMap` used as LLM context throughout the pipeline.

**🧠 Plan** — Sends the repo map and task to Claude with a planner system prompt. Returns a structured JSON plan: ordered steps with target files and dependencies. This is the agent "thinking out loud" before touching any code.

**🔍 Research** — Reads all files identified in the plan in parallel (with per-file token budgets). Sends content to Claude to identify the most relevant code snippets and existing patterns — error handling style, API call conventions, naming — that the Code agent should replicate.

**🛠 Code** — The core agent. For small files (<100 lines) returns complete new content. For large files returns structured patches (`<<<REPLACE>>>` / `<<<ADD_AFTER>>>`) applied locally, avoiding token-limit truncation entirely. Runs at temperature 0.1 for determinism.

**🧪 Critic** — A separate Claude call reviews the generated code: checks for bugs, edge cases, type errors, broken imports, and regressions. If errors are found, it returns corrected edits which are applied before writing to disk. This self-correction loop catches the majority of common mistakes before they reach the PR.

**📦 PR** — Writes files to disk, creates a git branch (`repopilot/<task-slug>-<timestamp>`), commits each file with a Claude-generated conventional commit message, pushes the branch, and opens a GitHub PR with a structured description including a testing checklist.

---

## Installation

**Prerequisites:** Node.js 18+, Git

```bash
git clone https://github.com/Aditya1113/repopilot
cd repopilot
npm install
npm run build
npm link
```

`npm link` makes `repopilot` available as a global command from any directory.

### API Keys

You need two keys:

| Key | Where to get it |
|---|---|
| `ANTHROPIC_API_KEY` | [console.anthropic.com/keys](https://console.anthropic.com/keys) |
| `GITHUB_TOKEN` | [github.com/settings/tokens](https://github.com/settings/tokens) — needs `repo` scope |

```bash
# Add to your shell profile for persistence
export ANTHROPIC_API_KEY=sk-ant-...
export GITHUB_TOKEN=ghp_...
```

Or use a `.env` file:

```bash
repopilot init        # generates .env.example
cp .env.example .env  # fill in your keys
```

---

## Usage

### Quickstart

```bash
# Run from inside any local git repo
cd /path/to/your/project
repopilot "your task description here"
```

### Common Examples

```bash
# Bug fix
repopilot "fix the token refresh race condition in AuthContext"

# Feature
repopilot "add input validation to the signup form"

# Refactor
repopilot "migrate from moment.js to date-fns"

# Error handling
repopilot "add proper error boundaries to the dashboard page"

# Dry run first — see the plan and generated code without committing
repopilot "add rate limiting to /api/login" --dry-run --verbose
```

### Options

```
repopilot <task> [options]

Arguments:
  task                     Plain-English task description

Options:
  -r, --repo <path>        Path to local repo  (default: current directory)
  -s, --slug <owner/repo>  GitHub repo slug    (default: inferred from git remote)
  -m, --model <model>      Claude model        (default: claude-opus-4-5)
  --dry-run                Plan + generate without writing files or creating PR
  --verbose                Show agent reasoning and LLM responses
  -V, --version            Print version
  -h, --help               Show help
```

---

## Project Structure

```
repopilot/
├── src/
│   ├── agents/
│   │   ├── understand.ts   # Repo scanning, stack detection, RepoMap
│   │   ├── planner.ts      # Task decomposition into ordered steps
│   │   ├── research.ts     # Parallel file reading, pattern extraction
│   │   ├── code.ts         # Code generation with patch-based editing
│   │   ├── critic.ts       # Code review with self-correction loop
│   │   ├── pr.ts           # Git operations + GitHub PR via Octokit
│   │   └── pipeline.ts     # Orchestrator with phase tracking
│   ├── cli/
│   │   └── index.ts        # CLI entry point (Commander.js)
│   ├── utils/
│   │   ├── config.ts       # Env var loading with Zod validation
│   │   ├── llm.ts          # Anthropic client, retry logic, JSON repair
│   │   ├── logger.ts       # Colored phase-aware terminal output
│   │   ├── scanner.ts      # File scanning, symbol/import extraction
│   │   └── tokens.ts       # Token budget estimation + truncation
│   └── types/
│       └── index.ts        # All TypeScript interfaces
└── tests/
    └── unit.test.ts        # Vitest unit tests
```

---

## Technical Decisions

| Decision | Approach | Rationale |
|---|---|---|
| **LLM** | Claude (Anthropic) | Best instruction-following and JSON reliability at large context |
| **Code edits** | Patch format for large files | Full rewrites truncate; patches apply targeted changes without token limits |
| **JSON parsing** | Fence stripping + bracket repair | LLM responses truncate mid-JSON — repair closes unclosed structures gracefully |
| **Structured output** | `completeJSON<T>()` with retry | Type-safe JSON extraction with 3-attempt exponential backoff |
| **File scanning** | glob + ignore | Respects `.gitignore`, handles binary files, zero AST overhead |
| **Symbol extraction** | Regex over AST | Fast enough for 500-file repos; ts-morph available for deeper analysis |
| **Concurrency** | p-limit on file reads | Prevents overwhelming the filesystem on large repos |
| **Git** | simple-git | Clean async wrapper over git CLI, no native module issues |
| **GitHub** | @octokit/rest | Official, typed, handles pagination and rate limits |
| **Config** | Zod schema on `process.env` | Fails fast with clear error messages on missing/invalid keys |

---

## Development

```bash
npm run dev -- "task" --repo /path/to/repo --dry-run   # run without building
npm run build                                            # compile TypeScript
npm run typecheck                                        # type check only
npm test                                                 # run unit tests
```

### Running Tests

```bash
npm test
# ✓ tests/unit.test.ts (9 tests) 6ms
```

---

## Limitations

- Works best on **JavaScript/TypeScript** repos. Python and Go support is functional but less precise.
- Requires a **local clone** — does not pull repos automatically.
- Very large files (>800 lines) may still see partial patches. Split logic into smaller files for best results.
- The critic phase catches most issues but is not a substitute for human review before merging.

## Roadmap

- [ ] Streaming output — see tokens arrive in real time
- [ ] Interactive mode — approve each phase before continuing  
- [ ] Cost estimation — show token usage before running
- [ ] GitHub Actions integration — run RepoPilot as a CI bot
- [ ] Multi-repo support — coordinate changes across related repos
- [ ] Web UI — browser-based task submission and diff viewer

---

## License

MIT © Aditya Mazumdar