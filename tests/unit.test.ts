import { describe, it, expect } from "vitest";
import { buildFileSummary } from "../src/utils/scanner.js";
import { estimateTokens, truncateToTokenBudget } from "../src/utils/tokens.js";
import { generateBranchName } from "../src/agents/pr.js";

describe("buildFileSummary", () => {
  it("extracts TypeScript exports correctly", () => {
    const content = `
export function authenticate(token: string): boolean {
  return token.length > 0;
}

export class AuthService {
  login() {}
}

export interface User {
  id: string;
  email: string;
}
`;
    const summary = buildFileSummary("src/auth/service.ts", content);
    expect(summary.language).toBe("typescript");
    expect(summary.symbols).toContain("authenticate");
    expect(summary.symbols).toContain("AuthService");
    expect(summary.symbols).toContain("User");
  });

  it("detects auth-related files from path", () => {
    const summary = buildFileSummary("src/auth/token.ts", "export const TOKEN = 'x';");
    expect(summary.summary).toMatch(/token|auth/i);
  });

  it("extracts imports", () => {
    const content = `
import { useState } from 'react';
import { api } from '../utils/api';
import type { User } from './types';
`;
    const summary = buildFileSummary("src/hook.ts", content);
    expect(summary.imports).toContain("react");
    expect(summary.imports).toContain("../utils/api");
  });
});

describe("token utilities", () => {
  it("estimates tokens roughly correctly", () => {
    const text = "hello world"; // 11 chars → ~3 tokens
    expect(estimateTokens(text)).toBeGreaterThan(0);
    expect(estimateTokens(text)).toBeLessThan(10);
  });

  it("truncates long text to budget", () => {
    const longText = "a".repeat(10000);
    const truncated = truncateToTokenBudget(longText, 100);
    expect(estimateTokens(truncated)).toBeLessThanOrEqual(110); // slight buffer
    expect(truncated).toContain("[truncated");
  });

  it("does not truncate short text", () => {
    const shortText = "short text";
    expect(truncateToTokenBudget(shortText, 1000)).toBe(shortText);
  });
});

describe("generateBranchName", () => {
  it("creates valid branch name from task description", () => {
    const branch = generateBranchName("fix login crash on iOS when token expires");
    expect(branch).toMatch(/^repopilot\//);
    expect(branch).toMatch(/fix-login-crash/);
    expect(branch).not.toMatch(/[^a-z0-9/-]/);
  });

  it("handles special characters", () => {
    const branch = generateBranchName("Fix: Bug #123 — crashes on <iOS>!");
    expect(branch).toMatch(/^repopilot\//);
    expect(branch).not.toMatch(/[^a-z0-9/-]/);
  });

  it("truncates long descriptions", () => {
    const long = "a ".repeat(100);
    const branch = generateBranchName(long);
    expect(branch.length).toBeLessThan(80);
  });
});
