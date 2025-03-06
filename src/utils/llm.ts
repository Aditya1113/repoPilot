import Anthropic from "@anthropic-ai/sdk";

// Quick spike — does a basic API call work?
export async function testCall(): Promise<string> {
  const client = new Anthropic();
  const res = await client.messages.create({
    model: "claude-opus-4-5",
    max_tokens: 256,
    messages: [{ role: "user", content: "Say hello" }],
  });
  const block = res.content[0];
  return block?.type === "text" ? block.text : "";
}
