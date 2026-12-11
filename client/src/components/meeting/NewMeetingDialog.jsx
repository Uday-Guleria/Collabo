import React, { useEffect, useState } from 'react';
import api from '../../services/api';
import Icon from '../ui/Icon';
import { copyText } from '../../lib/copyText';

const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#65765A]';

// Starting points for the board (the server fills the board in; "Blank" leaves it empty).
export const TEMPLATE_OPTIONS = [
  { id: 'blank', label: 'Blank', description: 'An empty board' },
  { id: 'brainstorm', label: 'Brainstorm', description: 'Problem, ideas, next steps' },
  { id: 'retro', label: 'Retrospective', description: 'Went well, could be better, actions' },
  { id: 'agenda', label: 'Meeting agenda', description: 'Agenda, notes, action items' }
];
const COLORS = ['#ad432d', '#7c906b', '#c6a15b', '#3b82f6', '#8b5cf6'];

// Step 1: name it and pick a starting point. Step 2: share the invite code, then open it.
export default function NewMeetingDialog({ isOpen, onClose, onCreated, onOpen }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [template, setTemplate] = useState('blank');
  const [color, setColor] = useState(COLORS[0]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState(null);
  const [copied, setCopied] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setName('');
    setDescription('');
    setTemplate('blank');
    setColor(COLORS[0]);
    setError('');
    setCreated(null);
    setCopied('');
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const submit = async (e) => {
    e.preventDefault();
    if (name.trim().length < 2 || loading) return;
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/workspaces', { name: name.trim(), description: description.trim(), color, template });
      setCreated(res.workspace);
      onCreated?.(res.workspace);
    } catch (err) {
      setError(err.message || 'Could not create the meeting');
    } finally {
      setLoading(false);
    }
  };

  const copy = async (text, what) => {
    setCopied((await copyText(text)) ? what : 'failed');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-5 select-none"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div role="dialog" aria-modal="true" aria-labelledby="new-meeting-title" className="max-h-[90dvh] w-full max-w-lg overflow-auto rounded-lg border border-[#454f46] bg-[#29322b] p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between">
          <h2 id="new-meeting-title" className="text-xl font-semibold tracking-tight text-[#F5F4EF]">
            {created ? 'Your meeting is ready' : 'New meeting'}
          </h2>
          <button className={`${button} p-1 text-[#c1c8bf]`} aria-label="Close dialog" onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>

        {!created ? (
          <form onSubmit={submit}>
            {error && (
              <div role="alert" className="mb-4 rounded-lg border border-[#d85b40]/30 bg-[#4b3028] p-3 text-xs text-[#f1a18a]">{error}</div>
            )}
            <label className="block text-sm font-medium text-[#F5F4EF]">
              Meeting name
              <input
                autoFocus
                required
                minLength={2}
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Weekly sync, Sprint retro, Launch ideas…"
                className="mt-2 min-h-11 w-full rounded-lg border border-[#454f46] bg-[#303a32] px-3.5 text-sm text-[#F5F4EF] placeholder-[#7d8276] focus:border-[#65765A] focus:outline-none"
              />
            </label>

            <label className="mt-4 block text-sm font-medium text-[#F5F4EF]">
              What is it for? <span className="font-normal text-[#8f9285]">(optional)</span>
              <textarea
                rows={2}
                maxLength={500}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="A line of context for the people you invite"
                className="mt-2 w-full rounded-lg border border-[#454f46] bg-[#303a32] p-3 text-sm text-[#F5F4EF] placeholder-[#7d8276] focus:border-[#65765A] focus:outline-none"
              />
            </label>

            <fieldset className="mt-4">
              <legend className="mb-2 text-sm font-medium text-[#F5F4EF]">Start the board from</legend>
              <div role="radiogroup" aria-label="Board template" className="grid grid-cols-2 gap-2">
                {TEMPLATE_OPTIONS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={template === t.id}
                    onClick={() => setTemplate(t.id)}
                    className={`rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#65765A] ${
                      template === t.id ? 'border-[#65765A] bg-[#3a2b26]' : 'border-[#454f46] bg-[#303a32] hover:border-[#737e65]'
                    }`}
                  >
                    <span className="block text-sm font-medium text-[#F5F4EF]">{t.label}</span>
                    <span className="mt-0.5 block text-xs text-[#c1c8bf]">{t.description}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="mt-4 flex items-center justify-between text-sm">
              <span className="text-[#F5F4EF]">Color</span>
              <div className="flex items-center gap-1" role="radiogroup" aria-label="Color">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={color === c}
                    aria-label={`Color ${c}`}
                    onClick={() => setColor(c)}
                    className="grid h-9 w-9 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#65765A]"
                  >
                    <span className={`block h-6 w-6 rounded-full ${color === c ? 'ring-2 ring-white ring-offset-2 ring-offset-[#29322b]' : ''}`} style={{ backgroundColor: c }} />
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || name.trim().length < 2}
              className={`${button} mt-6 w-full border border-[#76866d] bg-[#65765A] font-semibold text-white hover:bg-[#52644a] disabled:opacity-50`}
            >
              {loading ? 'Creating…' : 'Create meeting'}
            </button>
          </form>
        ) : (
          <div>
            <p className="text-sm leading-6 text-[#c1c8bf]">
              <strong className="text-[#F5F4EF]">{created.name}</strong> is set up with your board, chat, video call and AI co-pilot. Invite people with this code:
            </p>
            <p className="my-4 select-all rounded-md border border-[#454f46] bg-[#303a32] py-4 text-center font-mono text-3xl tracking-[0.35em] text-[#F5F4EF]" aria-label="Invite code">
              {created.inviteCode}
            </p>
            <button className={`${button} w-full bg-[#65765A] text-white hover:bg-[#52644a]`} onClick={() => copy(created.inviteCode, 'code')}>
              <Icon name="link" />
              Copy code
            </button>
            <button className={`${button} mt-2 w-full border border-[#454f46] text-[#F5F4EF]`} onClick={() => copy(`${window.location.origin}/dashboard?join=${created.inviteCode}`, 'link')}>
              Copy link instead
            </button>
            <p role="status" className="mt-2 min-h-5 text-center text-xs text-[#bccda9]">
              {copied === 'code' && 'Invite code copied'}
              {copied === 'link' && 'Invite link copied'}
              {copied === 'failed' && 'Couldn’t copy. Select the code and copy it by hand.'}
            </p>
            <button className={`${button} mt-2 w-full border border-[#4b5940] bg-[#34402e] text-[#bccda9] hover:bg-[#43523b]`} onClick={() => { onOpen?.(created); onClose(); }}>
              Open meeting
              <Icon name="arrow" className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
