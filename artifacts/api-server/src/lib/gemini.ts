import { GoogleGenAI } from "@google/genai";
import { logger } from "./logger";

const MODEL = "gemini-2.5-flash";
const MAX_RETRIES = 4;
const BASE_DELAY_MS = 2000;

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set");
  return new GoogleGenAI({ apiKey });
}

function isRetryable(err: unknown): boolean {
  if (err && typeof err === "object" && "status" in err) {
    const status = (err as { status: number }).status;
    return status === 503 || status === 429 || status === 500;
  }
  const msg = String(err);
  return msg.includes("503") || msg.includes("UNAVAILABLE") || msg.includes("429") || msg.includes("overloaded");
}

export type RetryCallback = (attempt: number, maxRetries: number, error: string) => void;

async function withRetry<T>(
  fn: () => Promise<T>,
  label: string,
  onRetry?: RetryCallback
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isRetryable(err) || attempt === MAX_RETRIES) throw err;
      const delay = BASE_DELAY_MS * Math.pow(2, attempt);
      const errMsg = err instanceof Error ? err.message : String(err);
      logger.warn({ label, attempt: attempt + 1, delay, err: errMsg }, "Gemini transient error — retrying");
      onRetry?.(attempt + 1, MAX_RETRIES, errMsg);
      await new Promise((r) => setTimeout(r, delay));
    }
  }
  throw lastErr;
}

export async function generate(
  prompt: string,
  systemPrompt?: string,
  onRetry?: RetryCallback
): Promise<string> {
  const ai = getClient();
  logger.info({ model: MODEL, promptLength: prompt.length }, "Calling Gemini");

  const contents = systemPrompt
    ? [{ role: "user" as const, parts: [{ text: systemPrompt + "\n\n" + prompt }] }]
    : prompt;

  const response = await withRetry(
    () =>
      ai.models.generateContent({
        model: MODEL,
        contents,
        config: { thinkingConfig: { thinkingBudget: 0 } },
      }),
    "generate",
    onRetry
  );

  return response.text ?? "";
}

export interface WebSource {
  title: string;
  url: string;
  snippet: string;
}

export interface ResearchResult {
  text: string;
  sources: WebSource[];
}

export async function researchWithGrounding(
  query: string,
  onRetry?: RetryCallback
): Promise<ResearchResult> {
  const ai = getClient();
  logger.info({ model: MODEL, query }, "Calling Gemini with Google Search grounding");

  const response = await withRetry(
    () =>
      ai.models.generateContent({
        model: MODEL,
        contents: `You are a research expert. Conduct thorough research on the following topic using web sources:

Topic: "${query}"

Provide a comprehensive research overview covering:
1. Background and context
2. Current state of the field
3. Key findings and developments
4. Important subtopics and themes
5. Key players, organizations, or researchers involved

Be thorough, factual, and detailed. Write at least 600 words. Cite facts from real web sources.`,
        config: {
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingBudget: 0 },
        },
      }),
    "researchWithGrounding",
    onRetry
  );

  const text = response.text ?? "";

  const sources: WebSource[] = [];
  const groundingMeta = response.candidates?.[0]?.groundingMetadata;
  const chunks = (groundingMeta as Record<string, unknown> | undefined)?.groundingChunks as
    | Array<{ web?: { uri?: string; title?: string } }>
    | undefined;
  const supports = (groundingMeta as Record<string, unknown> | undefined)?.groundingSupports as
    | Array<{ segment?: { text?: string }; groundingChunkIndices?: number[] }>
    | undefined;

  if (chunks && chunks.length > 0) {
    const seen = new Set<string>();
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const uri = chunk.web?.uri ?? "";
      if (!uri || seen.has(uri)) continue;
      seen.add(uri);
      const support = supports?.find((s) => s.groundingChunkIndices?.includes(i));
      const snippet = support?.segment?.text ?? "";
      sources.push({ title: chunk.web?.title ?? uri, url: uri, snippet: snippet.slice(0, 300) });
    }
  }

  return { text, sources };
}

export function extractJson<T>(text: string): T {
  const cleaned = text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();

  const jsonMatch =
    cleaned.match(/```json\s*([\s\S]*?)\s*```/) ??
    cleaned.match(/```\s*([\s\S]*?)\s*```/) ??
    cleaned.match(/(\[[\s\S]*\])/) ??
    cleaned.match(/(\{[\s\S]*\})/);

  if (jsonMatch) {
    return JSON.parse(jsonMatch[1]) as T;
  }
  return JSON.parse(cleaned) as T;
}
