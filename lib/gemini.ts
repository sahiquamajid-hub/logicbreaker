import { ApiError, GoogleGenAI } from '@google/genai';

interface KeyEntry {
  slot: 1 | 2 | 3;
  key: string;
}

const FALLBACK_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
] as const;

// Module-level cursor so subsequent requests start on the next healthy key after a rate limit or failure.
let currentKeyIndex = 0;

function getConfiguredKeys(): KeyEntry[] {
  const candidates: Array<{ slot: 1 | 2 | 3; raw: string | undefined }> = [
    { slot: 1, raw: process.env.GEMINI_KEY_1 },
    { slot: 2, raw: process.env.GEMINI_KEY_2 },
    { slot: 3, raw: process.env.GEMINI_KEY_3 },
  ];

  const keys: KeyEntry[] = [];
  for (const candidate of candidates) {
    const trimmed = candidate.raw?.trim();
    if (trimmed) {
      keys.push({ slot: candidate.slot, key: trimmed });
    }
  }

  if (keys.length === 0) {
    throw new Error(
      'No Gemini API keys configured. Set at least one of GEMINI_KEY_1, GEMINI_KEY_2, or GEMINI_KEY_3 in the environment.'
    );
  }

  return keys;
}

function sanitizeErrorMessage(error: unknown, keys: KeyEntry[]): string {
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'Unknown error';

  let sanitized = rawMessage;
  for (const entry of keys) {
    if (sanitized.includes(entry.key)) {
      sanitized = sanitized.split(entry.key).join(`[REDACTED_KEY_SLOT_${entry.slot}]`);
    }
  }
  return sanitized;
}

function formatErrorSummary(error: unknown, keys: KeyEntry[]): string {
  const parts: string[] = [];
  if (error instanceof ApiError) {
    parts.push(`HTTP ${error.status}`);
  } else if (
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    typeof (error as { status?: unknown }).status === 'number'
  ) {
    parts.push(`HTTP ${(error as { status: number }).status}`);
  }

  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (typeof (error as { code?: unknown }).code === 'string' ||
      typeof (error as { code?: unknown }).code === 'number')
  ) {
    parts.push(`code=${String((error as { code: string | number }).code)}`);
  }

  parts.push(sanitizeErrorMessage(error, keys));
  return parts.join(' - ');
}

function isRetryableNetworkOrQuotaError(error: unknown): boolean {
  if (error instanceof ApiError) {
    if (error.status === 429 || error.status === 503) {
      return true;
    }
  }

  const status =
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    typeof (error as { status?: unknown }).status === 'number'
      ? (error as { status: number }).status
      : undefined;

  if (status === 429 || status === 503) {
    return true;
  }

  const message =
    error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();

  return (
    message.includes('429') ||
    message.includes('503') ||
    message.includes('quota') ||
    message.includes('rate limit') ||
    message.includes('resource_exhausted') ||
    message.includes('unavailable') ||
    message.includes('fetch failed') ||
    message.includes('network') ||
    message.includes('econnreset') ||
    message.includes('etimedout') ||
    message.includes('enotfound')
  );
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*\r?\n?([\s\S]*?)\r?\n?```$/i);
  if (fenced) {
    return fenced[1].trim();
  }
  return trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

async function runWithModelAndKeyFallback<T>(
  operationName: string,
  executor: (ai: GoogleGenAI, model: string, keySlot: number) => Promise<T>
): Promise<{ result: T; modelUsed: string; keySlot: number }> {
  const keys = getConfiguredKeys();
  const errors: string[] = [];

  for (const model of FALLBACK_MODELS) {
    const startIndex = currentKeyIndex % keys.length;

    for (let offset = 0; offset < keys.length; offset++) {
      const keyIndex = (startIndex + offset) % keys.length;
      const entry = keys[keyIndex];
      const ai = new GoogleGenAI({ apiKey: entry.key });

      try {
        const result = await executor(ai, model, entry.slot);
        currentKeyIndex = keyIndex;
        console.info(
          `[gemini:${operationName}] Succeeded with model=${model} on keySlot=${entry.slot}`
        );
        return { result, modelUsed: model, keySlot: entry.slot };
      } catch (error) {
        // Advance immediately so subsequent calls skip a key that just hit a limit or failed.
        currentKeyIndex = (keyIndex + 1) % keys.length;
        const summary = formatErrorSummary(error, keys);
        const category = isRetryableNetworkOrQuotaError(error)
          ? 'rate-limit/quota/network'
          : 'error';
        console.warn(
          `[gemini:${operationName}] Failed (${category}) with model=${model} on keySlot=${entry.slot}: ${summary}`
        );
        errors.push(`model=${model} keySlot=${entry.slot}: ${summary}`);
      }
    }

    console.warn(
      `[gemini:${operationName}] All ${keys.length} key(s) failed for model=${model}; falling back to next model.`
    );
  }

  throw new Error(
    `All Gemini models and API key slots failed for ${operationName}. Details: ${errors.join(' | ')}`
  );
}

/**
 * Generates plain text from Gemini using multi-key rotation and model fallback.
 */
export async function callGeminiText(
  prompt: string
): Promise<{ text: string; modelUsed: string; keySlot: number }> {
  const { result, modelUsed, keySlot } = await runWithModelAndKeyFallback(
    'text',
    async (ai, model) => {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
      });

      const text = response.text?.trim();
      if (!text) {
        throw new Error('Gemini returned an empty text response.');
      }
      return text;
    }
  );

  return { text: result, modelUsed, keySlot };
}

/**
 * Generates and parses JSON from Gemini using `application/json` output mode,
 * stripping markdown fences and retrying once on JSON parse failure before fallback.
 */
export async function callGeminiJson<T>(
  prompt: string
): Promise<{ data: T; modelUsed: string; keySlot: number }> {
  const { result, modelUsed, keySlot } = await runWithModelAndKeyFallback(
    'json',
    async (ai, model, keySlot) => {
      const maxJsonAttempts = 2;
      let lastParseError: unknown;

      for (let attempt = 1; attempt <= maxJsonAttempts; attempt++) {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
          },
        });

        const rawText = response.text ?? '';
        const cleaned = stripJsonFences(rawText);

        try {
          if (!cleaned) {
            throw new Error('Gemini returned an empty JSON response.');
          }
          return JSON.parse(cleaned) as T;
        } catch (parseError) {
          lastParseError = parseError;
          const parseMsg =
            parseError instanceof Error ? parseError.message : String(parseError);

          if (attempt < maxJsonAttempts) {
            console.warn(
              `[gemini:json] JSON parse failed on model=${model} keySlot=${keySlot} (${parseMsg}); retrying once before fallback.`
            );
            continue;
          }
        }
      }

      throw lastParseError instanceof Error
        ? lastParseError
        : new Error(`Invalid JSON returned by Gemini: ${String(lastParseError)}`);
    }
  );

  return { data: result, modelUsed, keySlot };
}
