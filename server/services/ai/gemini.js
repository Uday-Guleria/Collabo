import { config } from '../../config/env.js';
import { AIError } from './errors.js';

// Thin client for the Gemini API's generateContent endpoint (text and image output).
// The key travels in a header, never in the URL, so it can't leak into logs or error messages.

const BLOCK_REASONS = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'IMAGE_SAFETY', 'BLOCKLIST', 'SPII', 'RECITATION', 'IMAGE_PROHIBITED_CONTENT', 'IMAGE_OTHER']);

async function call(model, body, timeoutMs) {
  const { geminiKey, geminiBaseUrl } = config.ai;
  if (!geminiKey) throw new AIError('misconfigured', 'GEMINI_API_KEY is not set');
  let res;
  let data;
  try {
    res = await fetch(`${geminiBaseUrl}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs)
    });
    try {
      data = await res.json();
    } catch (err) {
      if (res.ok || !(err instanceof SyntaxError)) throw err;
    }
  } catch (err) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') throw new AIError('timeout', 'Gemini did not finish within ' + timeoutMs / 1000 + 's (' + model + ')');
    const dnsFailure = ['ENOTFOUND', 'EAI_AGAIN'].includes(err.cause?.code);
    throw new AIError('unavailable', dnsFailure ? 'DNS lookup failed for the Gemini endpoint' : 'Could not reach the AI service', { cause: err });
  }

  if (!res.ok) {
    const detail = String(data?.error?.message || '').slice(0, 200);
    if (res.status === 429) throw new AIError('quota', 'The AI quota has been reached for now');
    if (res.status === 404) throw new AIError('misconfigured', `Model "${model}" was not found. Check GEMINI_TEXT_MODEL / GEMINI_IMAGE_MODEL. ${detail}`);
    if (res.status === 401 || res.status === 403) throw new AIError('misconfigured', `The AI key was rejected or lacks access to "${model}". ${detail}`);
    if (res.status === 400) throw new AIError(/api key/i.test(detail) ? 'misconfigured' : 'bad_request', detail || 'The AI rejected the request');
    throw new AIError('unavailable', `The AI service returned ${res.status}`);
  }


  const blockReason = data.promptFeedback?.blockReason;
  if (blockReason) throw new AIError('blocked', 'That request was blocked by the AI’s safety filters. Try rephrasing it.');
  const candidate = data.candidates?.[0];
  if (candidate?.finishReason && BLOCK_REASONS.has(candidate.finishReason) && !candidate.content?.parts?.length) {
    throw new AIError('blocked', 'The AI declined to answer that. Try rephrasing it.');
  }
  return candidate?.content?.parts || [];
}

export async function generateText({ system, contents, json = false }) {
  const parts = await call(
    config.ai.textModel,
    {
      systemInstruction: { parts: [{ text: system }] },
      contents,
      generationConfig: { temperature: 0.7, maxOutputTokens: 4096, ...(json ? { responseMimeType: 'application/json' } : {}) }
    },
    config.ai.textTimeoutMs
  );
  const text = parts.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('').trim();
  if (!text) throw new AIError('bad_response', 'The AI returned an empty answer');
  return { text, model: config.ai.textModel };
}

const ASPECT = { square: '1:1', landscape: '16:9', portrait: '9:16' };

export async function generateImage({ prompt, aspect = 'square' }) {
  const parts = await call(
    config.ai.imageModel,
    {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: ASPECT[aspect] || '1:1' } }
    },
    90000
  );
  const img = parts.map((p) => p.inlineData || p.inline_data).find((d) => d?.data);
  if (!img) throw new AIError('bad_response', 'The AI did not return an image. Try describing it differently.');
  return { buffer: Buffer.from(img.data, 'base64'), mime: img.mimeType || img.mime_type || 'image/png', model: config.ai.imageModel };
}
