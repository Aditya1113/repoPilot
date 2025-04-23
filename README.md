# 🚀 RepoPilot — AI Coding Agent CLI

Give it a task. Get back a ready-to-merge PR.

```bash
repopilot "fix login crash on iOS when token expires"
```

## How it works

RepoPilot runs a 6-phase agent pipeline:
1. 🧩 **Understand** — scans repo, detects stack
2. 🧠 **Plan** — breaks task into ordered steps
3. 🔍 **Research** — reads relevant files, finds patterns
4. 🛠 **Code** — writes the changes
5. 🧪 **Critic** — reviews for bugs, self-corrects
6. 📦 **PR** — commits, pushes, opens GitHub PR

## Setup

```bash
npm install
npm run build
npm link

export ANTHROPIC_API_KEY=sk-ant-...
export GITHUB_TOKEN=ghp_...
```

## Usage

```bash
repopilot "your task" --dry-run    # preview without committing
repopilot "your task" --verbose    # show agent reasoning
```
