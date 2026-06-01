import { GoogleGenAI, Type } from "@google/genai";
import { logger } from "./logger";

const MODEL = "gemini-2.5-flash";

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set");
  return new GoogleGenAI({ apiKey });
}

export async function generate(prompt: string, systemPrompt?: string): Promise<string> {
  const ai = getClient();
  logger.info({ model: MODEL, promptLength: prompt.length }, "Calling Gemini");

  const contents = systemPrompt
    ? [
        { role: "user" as const, parts: [{ text: systemPrompt + "\n\n" + prompt }] },
      ]
    : prompt;

  const response = await ai.models.generateContent({
    model: MODEL,
    contents,
    config: { thinkingConfig: { thinkingBudget: 0 } },
  });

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

export async function researchWithGrounding(query: string): Promise<ResearchResult> {
  const ai = getClient();
  logger.info({ model: MODEL, query }, "Calling Gemini with Google Search grounding");

  const response = await ai.models.generateContent({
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
  });

  const text = response.text ?? "";

  // Extract grounding metadata (real URLs from Google Search)
  const sources: WebSource[] = [];
  const groundingMeta = response.candidates?.[0]?.groundingMetadata;
  const chunks = (groundingMeta as Record<string, unknown> | undefined)?.groundingChunks as Array<{
    web?: { uri?: string; title?: string };
  }> | undefined;
  const supports = (groundingMeta as Record<string, unknown> | undefined)?.groundingSupports as Array<{
    segment?: { text?: string };
    groundingChunkIndices?: number[];
  }> | undefined;

  if (chunks && chunks.length > 0) {
    const seen = new Set<string>();
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const uri = chunk.web?.uri ?? "";
      if (!uri || seen.has(uri)) continue;
      seen.add(uri);

      // Find a snippet from the supports that references this chunk
      const support = supports?.find((s) => s.groundingChunkIndices?.includes(i));
      const snippet = support?.segment?.text ?? "";

      sources.push({
        title: chunk.web?.title ?? uri,
        url: uri,
        snippet: snippet.slice(0, 300),
      });
    }
  }

  return { text, sources };
}

export function extractJson<T>(text: string): T {
  // Remove <think>...</think> blocks that some models emit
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
