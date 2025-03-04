/**
 * Lightweight token estimator — avoids loading a full tiktoken WASM bundle.
 * Rule of thumb: ~4 characters per token for English/code.
 * Good enough for budget decisions; not used for billing.
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function truncateToTokenBudget(
  text: string,
  maxTokens: number,
  truncationNote = "\n... [truncated to fit context window]"
): string {
  const maxChars = maxTokens * 4;
  if (text.length <= maxChars) return text;
  return text.slice(0, maxChars - truncationNote.length) + truncationNote;
}

export function formatTokenCount(tokens: number): string {
  if (tokens >= 1000) return `${(tokens / 1000).toFixed(1)}k`;
  return `${tokens}`;
}
