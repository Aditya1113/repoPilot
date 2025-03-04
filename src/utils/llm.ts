import Anthropic from "@anthropic-ai/sdk";
import { logger } from "./logger.js";

let _client: Anthropic | null = null;
let _model = "claude-opus-4-5";

export function initLLM(apiKey: string, model: string): void {
  _client = new Anthropic({ apiKey });
  _model = model;
}

export function getClient(): Anthropic {
  if (!_client) throw new Error("LLM client not initialized. Call initLLM() first.");
  return _client;
}

export interface LLMMessage {
  role: "user" | "assistant";
  content: string;
}

export interface LLMOptions {
  system?: string;
  maxTokens?: number;
  temperature?: number;
  /** Parse response as JSON — strips code fences automatically */
  parseJson?: boolean;
}

/**
 * Single completion call with retry logic
 */
export async function complete(
  messages: LLMMessage[],
  options: LLMOptions = {}
): Promise<string> {
  const client = getClient();
  const {
    system,
    maxTokens = 4096,
    temperature = 0.2,
  } = options;

  const MAX_RETRIES = 3;
  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await client.messages.create({
        model: _model,
        max_tokens: maxTokens,
        temperature,
        ...(system ? { system } : {}),
        messages: messages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
      });

      const block = response.content[0];
      if (!block || block.type !== "text") {
        throw new Error("Unexpected response format from Claude");
      }

      return block.text;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      logger.verbose(`LLM attempt ${attempt} failed: ${lastError.message}`);

      if (attempt < MAX_RETRIES) {
        const delay = Math.pow(2, attempt) * 500;
        await sleep(delay);
      }
    }
  }

  throw new Error(`LLM call failed after ${MAX_RETRIES} retries: ${lastError?.message}`);
}

/**
 * Complete and parse JSON from the response
 */
export async function completeJSON<T>(
  messages: LLMMessage[],
  options: LLMOptions = {}
): Promise<T> {
  const raw = await complete(messages, { ...options, parseJson: true });
  const cleaned = raw
    .replace(/^```(?:json)?\s*/m, "")
    .replace(/\s*```$/m, "")
    .trim();

  // Attempt 1: clean parse
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // Attempt 2: extract outermost JSON object
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        return JSON.parse(jsonMatch[0]) as T;
      } catch {
        // Attempt 3: truncated JSON — try to repair by closing open structures
        const repaired = repairTruncatedJSON(jsonMatch[0]);
        try {
          return JSON.parse(repaired) as T;
        } catch {
          // fall through
        }
      }
    }
    throw new Error(`Failed to parse JSON from LLM response: ${cleaned.slice(0, 200)}`);
  }
}

/**
 * Best-effort repair of truncated JSON by closing unclosed brackets/braces/strings.
 */
function repairTruncatedJSON(raw: string): string {
  let result = raw.trimEnd();
  // Remove trailing incomplete key-value (e.g. `,"key": "unfinished`)
  result = result.replace(/,\s*"[^"]*"\s*:\s*"[^"]*$/, "");
  result = result.replace(/,\s*"[^"]*"\s*$/, "");

  // Count unclosed structures
  const stack: string[] = [];
  let inString = false;
  let escape = false;

  for (const ch of result) {
    if (escape) { escape = false; continue; }
    if (ch === "\\" && inString) { escape = true; continue; }
    if (ch === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (ch === "{") stack.push("}");
    else if (ch === "[") stack.push("]");
    else if (ch === "}" || ch === "]") stack.pop();
  }

  // Close any open string
  if (inString) result += '"';

  // Close all open brackets in reverse order
  result += stack.reverse().join("");
  return result;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}