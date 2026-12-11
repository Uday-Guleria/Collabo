import { config } from '../../config/env.js';
import { AIError } from './errors.js';

// Free, key-less image generation (third-party; anonymous use is rate limited and may change).
const SIZES = { square: [1024, 1024], landscape: [1280, 720], portrait: [720, 1280] };
const MAX_BYTES = 6 * 1024 * 1024;

export async function generateImage({ prompt, aspect = 'square' }) {
  const [width, height] = SIZES[aspect] || SIZES.square;
  const url = `${config.ai.pollinationsBaseUrl}/${encodeURIComponent(prompt)}?width=${width}&height=${height}&model=flux&nologo=true&private=true&seed=${Math.floor(Math.random() * 1e9)}`;
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(90000) });
  } catch (err) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') throw new AIError('timeout', 'Image generation took too long');
    throw new AIError('unavailable', 'Could not reach the image service', { cause: err });
  }
  if (res.status === 429) throw new AIError('quota', 'The free image service is busy. Try again in a few seconds.');
  if (!res.ok) throw new AIError('unavailable', `The image service returned ${res.status}`);
  const mime = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!mime.startsWith('image/')) throw new AIError('bad_response', 'The image service did not return an image');
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length > MAX_BYTES) throw new AIError('bad_response', 'The generated image was too large');
  return { buffer, mime, model: 'flux' };
}
