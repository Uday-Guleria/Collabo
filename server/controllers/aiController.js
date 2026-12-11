import AIConversation from '../models/AIConversation.js';
import AIMessage from '../models/AIMessage.js';
import Asset from '../models/Asset.js';
import ai from '../services/ai/index.js';
import { buildContext } from '../services/ai/context.js';
import { AIError, HTTP_STATUS } from '../services/ai/errors.js';
import { inspectImage } from '../utils/imageSize.js';
import { createLimiter } from '../utils/quota.js';
import { config } from '../config/env.js';

const MAX_PROMPT = 2000;
const MAX_IMAGE_PROMPT = 500;
const MAX_DIMENSION = 8192;
const HISTORY_TURNS = 6;
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

// Per-person limits so one user (or a demo crowd) can't burn the AI quota.
const { limits } = config.ai;
const limiters = {
  textMin: createLimiter({ windowMs: MINUTE, max: limits.textPerMin }),
  textDay: createLimiter({ windowMs: DAY, max: limits.textPerDay }),
  imageMin: createLimiter({ windowMs: MINUTE, max: limits.imagePerMin }),
  imageDay: createLimiter({ windowMs: DAY, max: limits.imagePerDay })
};
export const resetAiLimits = () => Object.values(limiters).forEach((l) => l.reset());

const tooMany = (res, hit, what) => {
  res.set('Retry-After', String(hit.retryAfterSec));
  res.status(429).json({
    success: false,
    code: 'rate_limited',
    retryAfter: hit.retryAfterSec,
    message: `You’re asking for ${what} quickly. Try again in ${hit.retryAfterSec}s.`
  });
};

const checkLimits = (res, userId, kind) => {
  const [minute, day, what] = kind === 'image' ? [limiters.imageMin, limiters.imageDay, 'images too'] : [limiters.textMin, limiters.textDay, 'answers too'];
  const m = minute.hit(String(userId));
  if (!m.ok) return tooMany(res, m, what), false;
  const d = day.hit(String(userId));
  if (!d.ok) return tooMany(res, d, 'a lot of AI help today, so'), false;
  return true;
};

const sendAIError = (res, err) => {
  res.status(HTTP_STATUS[err.code] || 502).json({ success: false, code: err.code, message: err.message });
};

// Everyone on the board shares the co-pilot conversation, so new messages are pushed live.
const plain = (doc) => JSON.parse(JSON.stringify(doc));
const broadcast = (req, event, payload) =>
  req.app.get('io')?.to(`workspace:${req.params.workspaceId}`).emit(event, { workspaceId: String(req.params.workspaceId), ...payload });

const getConversation = async (workspaceId, userId) =>
  (await AIConversation.findOne({ workspace: workspaceId })) ||
  AIConversation.create({ workspace: workspaceId, user: userId, title: 'Workspace AI Assistant' });

// @route GET /api/workspaces/:workspaceId/ai/status
export const getStatus = (req, res) => {
  res.status(200).json({ success: true, ...ai.status() });
};

// @route GET /api/workspaces/:workspaceId/ai/messages  (the 50 newest, oldest first)
export const getMessages = async (req, res, next) => {
  try {
    const conversation = await getConversation(req.params.workspaceId, req.user._id);
    const newest = await AIMessage.find({ conversation: conversation._id }).sort({ createdAt: -1, _id: -1 }).limit(50);
    res.status(200).json({ success: true, conversationId: conversation._id, messages: newest.reverse() });
  } catch (err) {
    next(err);
  }
};

// @route POST /api/workspaces/:workspaceId/ai/chat   { prompt, mode: 'ask' | 'notes' }
export const sendMessage = async (req, res, next) => {
  try {
    const { workspaceId } = req.params;
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const mode = req.body?.mode === 'notes' ? 'notes' : 'ask';
    if (!prompt) return res.status(400).json({ success: false, message: 'Prompt is required' });
    if (prompt.length > MAX_PROMPT) return res.status(400).json({ success: false, message: `Keep it under ${MAX_PROMPT} characters` });
    if (!checkLimits(res, req.user._id, 'text')) return;

    const conversation = await getConversation(workspaceId, req.user._id);
    const recent = await AIMessage.find({ conversation: conversation._id, 'metadata.kind': { $ne: 'image' } })
      .sort({ createdAt: -1, _id: -1 })
      .limit(HISTORY_TURNS)
      .lean();
    const ctx = await buildContext(workspaceId);

    let result;
    try {
      result = await ai.chat({ prompt, mode, ctx, history: recent.reverse() });
    } catch (err) {
      if (err instanceof AIError) return sendAIError(res, err);
      throw err;
    }

    const userMessage = await AIMessage.create({ conversation: conversation._id, workspace: workspaceId, role: 'user', content: prompt, metadata: { mode, askedBy: String(req.user._id) } });
    const assistantMessage = await AIMessage.create({
      conversation: conversation._id,
      workspace: workspaceId,
      role: 'assistant',
      content: result.content,
      actionableTasks: result.actionableTasks || [],
      metadata: {
        kind: mode === 'notes' ? 'notes' : 'text',
        provider: result.provider,
        model: result.model,
        notes: result.notes || undefined,
        degraded: result.degraded || undefined,
        reason: result.reason || undefined
      }
    });
    broadcast(req, 'ai:messages', { messages: [plain(userMessage), plain(assistantMessage)] });
    res.status(200).json({ success: true, userMessage, assistantMessage });
  } catch (err) {
    next(err);
  }
};

// @route POST /api/workspaces/:workspaceId/ai/image   { prompt, aspect }
export const generateImage = async (req, res, next) => {
  try {
    const { workspaceId } = req.params;
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const aspect = ['square', 'landscape', 'portrait'].includes(req.body?.aspect) ? req.body.aspect : 'square';
    if (!prompt) return res.status(400).json({ success: false, message: 'Describe the image you want' });
    if (prompt.length > MAX_IMAGE_PROMPT) return res.status(400).json({ success: false, message: `Keep the description under ${MAX_IMAGE_PROMPT} characters` });
    if (!ai.status().image.enabled) return res.status(503).json({ success: false, code: 'misconfigured', message: 'Image generation is turned off on this server' });
    if (await Asset.countDocuments({ workspace: workspaceId }) >= limits.maxImagesPerWorkspace) {
      return res.status(409).json({ success: false, code: 'image_limit', message: `This board has reached its limit of ${limits.maxImagesPerWorkspace} images.` });
    }
    const [{ total = 0 } = {}] = await Asset.aggregate([{ $group: { _id: null, total: { $sum: '$size' } } }]);
    if (total >= config.ai.maxTotalAssetBytes) {
      return res.status(507).json({ success: false, code: 'storage_full', message: 'Image storage on this server is full, so new images can’t be created right now.' });
    }
    if (!checkLimits(res, req.user._id, 'image')) return;

    let generated;
    try {
      generated = await ai.image({ prompt, aspect });
    } catch (err) {
      if (err instanceof AIError) return sendAIError(res, err);
      throw err;
    }

    // Trust the bytes, not the provider's label: only real PNG/JPEG/WebP files of sane size are stored.
    const info = inspectImage(generated.buffer);
    if (!info || generated.buffer.length > config.ai.maxImageBytes || !info.width || !info.height || info.width > MAX_DIMENSION || info.height > MAX_DIMENSION) {
      return sendAIError(res, new AIError('bad_response', 'The image service returned something that isn’t a usable image'));
    }

    const asset = await Asset.create({
      workspace: workspaceId,
      createdBy: req.user._id,
      mime: info.mime,
      data: generated.buffer,
      size: generated.buffer.length,
      width: info.width,
      height: info.height,
      alt: prompt.slice(0, 200)
    });

    const conversation = await getConversation(workspaceId, req.user._id);
    const userMessage = await AIMessage.create({ conversation: conversation._id, workspace: workspaceId, role: 'user', content: prompt, metadata: { kind: 'image-request', askedBy: String(req.user._id) } });
    const assistantMessage = await AIMessage.create({
      conversation: conversation._id,
      workspace: workspaceId,
      role: 'assistant',
      content: prompt,
      metadata: { kind: 'image', assetId: String(asset._id), width: info.width, height: info.height, provider: ai.status().image.provider, model: generated.model }
    });
    broadcast(req, 'ai:messages', { messages: [plain(userMessage), plain(assistantMessage)] });
    res.status(200).json({ success: true, userMessage, assistantMessage, asset: { _id: String(asset._id), width: info.width, height: info.height, alt: asset.alt } });
  } catch (err) {
    next(err);
  }
};

// @route POST /api/workspaces/:workspaceId/ai/clear   (owners and admins)
export const clearChat = async (req, res, next) => {
  try {
    if (!['owner', 'admin'].includes(req.membership?.role)) {
      return res.status(403).json({ success: false, message: 'Only an owner or admin can clear the co-pilot history' });
    }
    const conversation = await AIConversation.findOne({ workspace: req.params.workspaceId });
    if (conversation) await AIMessage.deleteMany({ conversation: conversation._id });
    broadcast(req, 'ai:cleared', {});
    res.status(200).json({ success: true, message: 'Chat history cleared' });
  } catch (err) {
    next(err);
  }
};
