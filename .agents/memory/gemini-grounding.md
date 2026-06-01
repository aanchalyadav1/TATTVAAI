---
name: Gemini Google Search grounding
description: How to call Gemini with Google Search grounding and extract real source URLs from the response
---

## Setup

Use `@google/genai` package. Client: `new GoogleGenAI({ apiKey })`.

## Grounding call

```typescript
const response = await ai.models.generateContent({
  model: "gemini-2.5-flash",
  contents: "your prompt",
  config: {
    tools: [{ googleSearch: {} }],
    thinkingConfig: { thinkingBudget: 0 },
  },
});
```

## Extracting real URLs

Real web sources are in `response.candidates[0].groundingMetadata`:

```typescript
const groundingMeta = response.candidates?.[0]?.groundingMetadata;
const chunks = groundingMeta?.groundingChunks; // Array of { web: { uri, title } }
const supports = groundingMeta?.groundingSupports; // Array of { segment: { text }, groundingChunkIndices }
```

Each `chunk.web.uri` is a real URL. Match `supports[i].groundingChunkIndices` to get the snippet text.

**Why:** groundingMetadata is typed loosely — cast to `Record<string, unknown>` and narrow manually. The chunks array maps 1:1 with cited URLs from the live search.

**How to apply:** Always deduplicate by URI (use a `Set<string>`). Pass these real URLs directly to the Citation Agent so it can display real sources instead of hallucinated ones.

## No-think mode

```typescript
config: { thinkingConfig: { thinkingBudget: 0 } }
```

Disables chain-of-thought for regular `generate()` calls — reduces latency and cost. Do NOT use for complex reasoning tasks.
