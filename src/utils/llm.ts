import Anthropic from "@anthropic-ai/sdk";

let _client: Anthropic | null = null;
let _model = "claude-opus-4-5";

export function initLLM(apiKey: string, model: string): void {
  _client = new Anthropic({ apiKey });
  _model = model;
}

export async function complete(messages: Array<{ role: "user" | "assistant"; content: string }>, opts: { system?: string; maxTokens?: number } = {}): Promise<string> {
  if (!_client) throw new Error("LLM not initialized");
  const res = await _client.messages.create({
    model: _model,
    max_tokens: opts.maxTokens ?? 2048,
    ...(opts.system ? { system: opts.system } : {}),
    messages,
  });
  const block = res.content[0];
  if (!block || block.type !== "text") throw new Error("Unexpected response");
  return block.text;
}
