---
name: Ollama import pattern
description: How to correctly import the Ollama class from the ollama npm package in ESM/TypeScript
---

The `ollama` npm package exports `Ollama` as a **named** export, not a default export.

**Correct:**
```typescript
import { Ollama } from "ollama";
const ollama = new Ollama({ host: OLLAMA_HOST });
```

**Wrong (causes "index is not a constructor" at runtime):**
```typescript
import Ollama from "ollama"; // default import — FAILS
```

**Why:** The package's dist entrypoint does not set a `default` export for the class. The class is exported by name from the source (`export class Ollama extends OllamaBrowser`).

**How to apply:** Any time `ollama` is added as a dependency and the `Ollama` client is instantiated, use the named import.
