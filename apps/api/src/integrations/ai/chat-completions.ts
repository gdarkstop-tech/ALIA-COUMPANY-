import OpenAI from 'openai';
import { AiProviderError, fullSystem, notConfigured, type AiProvider, type AiProviderCode, type AiRequest, type AiResult, type AiTurn } from './types';

type ChatCompletionsOptions = {
  code: Extract<AiProviderCode, 'QWEN' | 'KIMI' | 'MEDGEMMA'>;
  label: string;
  apiKey: string | undefined;
  /** Required: these endpoints are account-, region- or deployment-specific. */
  baseURL: string | undefined;
  timeoutMs: number;
  /** Adapter tests only (no network, no key). */
  fetchImpl?: typeof fetch;
};

// Provider-side content moderation reported as an error rather than a refusal (e.g. Qwen's
// `data_inspection_failed`): the answer was declined, not lost.
const MODERATION = /data_inspection_failed|content[_ ]filter|inappropriate|content_policy|sensitive/i;

/**
 * OpenAI-compatible Chat Completions endpoints, through the official OpenAI SDK with the
 * provider's base URL: Alibaba Cloud Model Studio (Qwen), Moonshot (Kimi), and MedGemma on a hosting
 * service or a company server exposing the same API. Only documented fields are sent. Not exercised
 * against the live services in this build (no keys or endpoints).
 */
const THINK = 'SYSTEM INSTRUCTION: think silently if needed.';
const THOUGHTS = /<unused94>[\s\S]*?(?:<unused95>|$)/g;

/**
 * What MedGemma needs that the others do not: turns that strictly alternate, the sentence of Google's own guide that makes
 * it think first (every effort but "low"), and the JSON shape in words, since servers differ in `response_format`.
 */
function forMedGemma(req: AiRequest): AiRequest {
  const messages: AiTurn[] = [];
  for (const m of req.messages) {
    const last = messages.at(-1);
    if (last?.role === m.role) messages[messages.length - 1] = { role: m.role, content: `${last.content}\n\n${m.content}` };
    else messages.push(m);
  }
  const system = [req.effort === 'low' ? null : THINK, req.system].filter(Boolean).join(' ');
  const shape = req.jsonSchema ? `Answer with one JSON object only, without code fences, that matches this JSON Schema:\n${JSON.stringify(req.jsonSchema.schema)}` : null;
  return { ...req, messages, system, systemExtra: [req.systemExtra, shape].filter(Boolean).join('\n\n') || undefined, jsonSchema: undefined };
}

/** The answer without the model's thoughts (an unfinished thought is no answer) and without a fence around JSON. */
const medGemmaAnswer = (text: string, json: boolean) => {
  const t = text.replace(THOUGHTS, '').trim();
  return json ? t.replace(/^```(?:json)?\s*|\s*```$/g, '') : t;
};

export function createChatCompletionsProvider(o: ChatCompletionsOptions): AiProvider {
  if (!o.apiKey || !o.baseURL) return notConfigured(o.code);
  const client = new OpenAI({ apiKey: o.apiKey, baseURL: o.baseURL, maxRetries: 2, timeout: o.timeoutMs, ...(o.fetchImpl ? { fetch: o.fetchImpl } : {}) });

  const toError = (e: unknown): AiProviderError => {
    if (e instanceof OpenAI.AuthenticationError || e instanceof OpenAI.PermissionDeniedError) return new AiProviderError(o.code, 'AUTH', `${o.label} rejected the credentials`);
    if (e instanceof OpenAI.RateLimitError) return new AiProviderError(o.code, 'RATE_LIMIT', `${o.label} rate limit`);
    if (e instanceof OpenAI.BadRequestError || e instanceof OpenAI.NotFoundError || e instanceof OpenAI.UnprocessableEntityError) return new AiProviderError(o.code, 'BAD_REQUEST', `${o.label} refused the request: ${e.message}`);
    if (e instanceof OpenAI.APIConnectionTimeoutError) return new AiProviderError(o.code, 'TIMEOUT', `${o.label} timed out`);
    if (e instanceof OpenAI.APIConnectionError) return new AiProviderError(o.code, 'NETWORK', `Could not reach ${o.label}`);
    if (e instanceof OpenAI.APIError) return new AiProviderError(o.code, (e.status ?? 500) >= 500 ? 'OVERLOADED' : 'UPSTREAM', `${o.label} error ${e.status ?? ''}`.trim());
    return new AiProviderError(o.code, 'UPSTREAM', `Unexpected ${o.label} failure`);
  };

  return {
    code: o.code,
    status: 'CONFIGURED',
    async complete(request): Promise<AiResult> {
      const medical = o.code === 'MEDGEMMA';
      const req = medical ? forMedGemma(request) : request;
      let res: OpenAI.Chat.Completions.ChatCompletion;
      try {
        res = await client.chat.completions.create({
          model: req.model,
          messages: [
            { role: 'system', content: fullSystem(req) },
            ...req.messages.map((m, i) =>
              i === req.messages.length - 1 && m.role === 'user' && req.attachments?.length
                ? {
                    role: 'user' as const,
                    content: [
                      // Images only: these endpoints take no PDF input (ATTACHMENT_SUPPORT).
                      ...req.attachments.map((a) => {
                        if (a.contentType === 'application/pdf') throw new AiProviderError(o.code, 'BAD_REQUEST', `${o.label} cannot read PDF files`);
                        return { type: 'image_url' as const, image_url: { url: `data:${a.contentType};base64,${a.data.toString('base64')}` } };
                      }),
                      { type: 'text' as const, text: m.content },
                    ],
                  }
                : { role: m.role, content: m.content },
            ),
          ],
          max_tokens: req.maxOutputTokens,
          ...(req.jsonSchema ? { response_format: { type: 'json_schema' as const, json_schema: { name: req.jsonSchema.name, schema: req.jsonSchema.schema, strict: true } } } : {}),
        });
      } catch (e) {
        if (e instanceof AiProviderError) throw e;
        if (e instanceof OpenAI.BadRequestError && MODERATION.test(`${e.code ?? ''} ${e.message}`)) {
          return { outcome: 'REFUSED', text: '', servedModel: req.model, usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 }, refusalCategory: 'provider_moderation' };
        }
        throw toError(e);
      }
      // prompt_tokens includes cached tokens (Kimi documents cache reads under prompt_tokens_details).
      const cached = res.usage?.prompt_tokens_details?.cached_tokens ?? 0;
      const usage = { inputTokens: Math.max(0, (res.usage?.prompt_tokens ?? 0) - cached), outputTokens: res.usage?.completion_tokens ?? 0, cacheReadTokens: cached };
      const choice = res.choices[0];
      if (!choice) throw new AiProviderError(o.code, 'UPSTREAM', `${o.label} returned no choices`);
      if (choice.finish_reason === 'content_filter' || choice.message.refusal) {
        return { outcome: 'REFUSED', text: '', servedModel: res.model ?? req.model, usage, refusalCategory: 'content_filter' };
      }
      const raw = choice.message.content ?? '';
      const text = medical ? medGemmaAnswer(raw, !!request.jsonSchema) : raw.trim();
      return { outcome: choice.finish_reason === 'length' ? 'TRUNCATED' : 'ANSWERED', text, servedModel: res.model ?? req.model, usage };
    },
    async healthCheck(model) {
      const checkedAt = new Date().toISOString();
      try {
        // Listing is the most widely implemented metadata call across compatible servers (no generation billed).
        const ids: string[] = [];
        for await (const m of client.models.list()) ids.push(m.id);
        // A hosting service with thousands of models lists only the first page, so the model is then asked for by name.
        if (!ids.includes(model)) await client.models.retrieve(model);
        return { ok: true, detail: `model ${model} available`, checkedAt };
      } catch (e) {
        if (e instanceof OpenAI.NotFoundError) return { ok: false, detail: 'MODEL_NOT_LISTED', checkedAt };
        return { ok: false, detail: toError(e).kind, checkedAt };
      }
    },
  };
}

export const KIMI_BASE_URL = 'https://api.moonshot.ai/v1';
/** Serves google/medgemma-27b-text-it per token; says prompts and answers are never stored (https://featherless.ai/pricing). Used when a key is set without an address. */
export const MEDGEMMA_BASE_URL = 'https://api.featherless.ai/v1';
