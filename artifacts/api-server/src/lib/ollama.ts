import { Ollama } from "ollama";
import { logger } from "./logger";

const OLLAMA_HOST = process.env.OLLAMA_HOST ?? "http://localhost:11434";
const MODEL = process.env.OLLAMA_MODEL ?? "qwen3:8b";

export const ollama = new Ollama({ host: OLLAMA_HOST });

export async function generate(prompt: string, systemPrompt?: string): Promise<string> {
  const messages: Array<{ role: string; content: string }> = [];
  if (systemPrompt) {
    messages.push({ role: "system", content: systemPrompt });
  }
  messages.push({ role: "user", content: prompt });

  logger.info({ model: MODEL, promptLength: prompt.length }, "Calling Ollama");

  const response = await ollama.chat({
    model: MODEL,
    messages: messages as Parameters<typeof ollama.chat>[0]["messages"],
    think: false,
    options: {
      temperature: 0.7,
      num_predict: 4096,
    },
  });

  return response.message.content;
}

export function extractJson<T>(text: string): T {
  const jsonMatch = text.match(/```json\s*([\s\S]*?)\s*```/) ??
    text.match(/```\s*([\s\S]*?)\s*```/) ??
    text.match(/(\{[\s\S]*\})/);
  if (jsonMatch) {
    return JSON.parse(jsonMatch[1]) as T;
  }
  return JSON.parse(text) as T;
}
