import Workspace from '../../models/Workspace.js';
import WorkspaceMember from '../../models/WorkspaceMember.js';
import Message from '../../models/Message.js';
import { getElements } from '../boardService.js';

const MAX_NOTES = 60;
const MAX_NOTE_CHARS = 200;
const MAX_CHAT = 20;
const MAX_CHAT_CHARS = 300;

const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

// What the assistant knows about the workspace: the actual text on the board and the
// recent team chat, not just a count.
export async function buildContext(workspaceId) {
  const [workspace, members, { elements }, chat] = await Promise.all([
    Workspace.findById(workspaceId).lean(),
    WorkspaceMember.find({ workspace: workspaceId }).populate('user', 'name').lean(),
    getElements(workspaceId),
    Message.find({ workspace: workspaceId }).sort({ _id: -1 }).limit(MAX_CHAT).populate('sender', 'name').lean()
  ]);

  const counts = {};
  const notes = [];
  const images = [];
  for (const el of elements) {
    counts[el.type] = (counts[el.type] || 0) + 1;
    if ((el.type === 'sticky' || el.type === 'text') && el.text && notes.length < MAX_NOTES) {
      notes.push({ kind: el.type === 'sticky' ? 'note' : 'text', text: clip(el.text, MAX_NOTE_CHARS) });
    }
    if (el.type === 'image' && el.alt && images.length < 10) images.push(clip(el.alt, 120));
  }

  return {
    workspaceName: workspace?.name || 'Workspace',
    description: clip(workspace?.description, 300),
    members: members.map((m) => m.user?.name).filter(Boolean),
    elementCount: elements.length,
    counts,
    notes,
    images,
    chat: chat.reverse().map((m) => ({ who: m.sender?.name || 'Someone', text: clip(m.text, MAX_CHAT_CHARS) }))
  };
}

// Board and chat text is written by teammates, so it is handed over as quoted data.
export function formatContext(ctx) {
  const lines = [
    `Workspace: ${ctx.workspaceName}`,
    ctx.description && `Description: ${ctx.description}`,
    `People: ${ctx.members.join(', ') || 'unknown'}`,
    `Board: ${ctx.elementCount} elements (${Object.entries(ctx.counts).map(([k, v]) => `${v} ${k}`).join(', ') || 'empty'})`
  ].filter(Boolean);
  if (ctx.notes.length) lines.push('Text on the board:', ...ctx.notes.map((n, i) => `${i + 1}. [${n.kind}] ${n.text}`));
  if (ctx.images.length) lines.push('Images on the board: ' + ctx.images.join('; '));
  if (ctx.chat.length) lines.push('Recent team chat:', ...ctx.chat.map((m) => `${m.who}: ${m.text}`));
  return lines.join('\n');
}
