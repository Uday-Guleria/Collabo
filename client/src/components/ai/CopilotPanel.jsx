import React, { useEffect, useRef, useState } from 'react';
import Icon from '../ui/Icon';
import Markdown, { stripMarkdown } from './Markdown';
import useAssetUrl from './useAssetUrl';

const MODES = [
  ['ask', 'Ask'],
  ['notes', 'Sticky notes'],
  ['image', 'Image']
];
const PLACEHOLDER = {
  ask: 'Think out loud. Ask anything…',
  notes: 'What should we brainstorm? e.g. launch ideas',
  image: 'Describe the image, e.g. a sketch of a mobile app home screen'
};
const BUSY_TEXT = { ask: 'Thinking…', notes: 'Drafting notes…', image: 'Generating the image. This can take up to a minute…' };
const ASPECTS = [
  ['square', 'Square'],
  ['landscape', 'Wide'],
  ['portrait', 'Tall']
];

const pill = 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#65765A]';

function ImageCard({ workspaceId, meta, alt, placed, onPlace }) {
  const { url, failed } = useAssetUrl(workspaceId, meta.assetId);
  return (
    <div className="space-y-2">
      <div className="overflow-hidden rounded-md border border-[#454f46] bg-[#29322b]" style={{ aspectRatio: `${meta.width} / ${meta.height}` }}>
        {url ? (
          <img src={url} alt={alt || 'Generated image'} className="h-full w-full object-contain" />
        ) : (
          <div className="grid h-full w-full place-items-center text-xs text-[#c1c8bf]">{failed ? 'Image unavailable' : 'Loading image…'}</div>
        )}
      </div>
      <button className={`${pill} border border-[#454f46] text-[#F5F4EF] hover:border-[#737e65]`} onClick={onPlace} disabled={failed}>
        <Icon name="plus" className="h-3 w-3" />
        {placed ? 'Place another copy' : 'Place on board'}
      </button>
    </div>
  );
}

function AssistantMessage({ m, workspaceId, onAddNotes, onPlaceImage }) {
  const [placed, setPlaced] = useState(false);
  const meta = m.metadata || {};
  const tasks = m.actionableTasks || [];

  if (meta.kind === 'image') {
    return <ImageCard workspaceId={workspaceId} meta={meta} alt={m.content} placed={placed} onPlace={() => { onPlaceImage({ assetId: meta.assetId, width: meta.width, height: meta.height, alt: m.content }); setPlaced(true); }} />;
  }

  const notes = meta.kind === 'notes' ? meta.notes || [] : null;
  return (
    <div className="space-y-2">
      <div className="rounded-md border border-[#454f46] bg-[#303a32] p-3">
        <Markdown text={m.content} />
        {notes && (
          <ul className="mt-3 space-y-1.5">
            {notes.map((n, i) => (
              <li key={i} className="rounded bg-[#D9DCD5] px-2.5 py-1.5 text-xs font-medium text-[#302e2b]">{n}</li>
            ))}
          </ul>
        )}
        {meta.degraded && meta.reason && <p className="mt-2 text-xs text-[#e0b04a]">{meta.reason}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {notes && notes.length > 0 && (
          <button className={`${pill} border border-[#4b5940] bg-[#34402e] text-[#bccda9] hover:bg-[#43523b]`} onClick={() => onAddNotes(notes, 'CO-PILOT')}>
            <Icon name="plus" className="h-3 w-3" />
            Add {notes.length} notes to board
          </button>
        )}
        {!notes && tasks.length > 0 && (
          <button className={`${pill} border border-[#4b5940] bg-[#34402e] text-[#bccda9] hover:bg-[#43523b]`} onClick={() => onAddNotes(tasks.map((t) => t.text), 'NEXT STEP')}>
            <Icon name="plus" className="h-3 w-3" />
            Add {tasks.length} next {tasks.length === 1 ? 'step' : 'steps'} to board
          </button>
        )}
        {!notes && (
          <button className={`${pill} border border-[#454f46] text-[#c1c8bf] hover:border-[#737e65]`} onClick={() => onAddNotes([stripMarkdown(m.content).slice(0, 400)], 'CO-PILOT')}>
            <Icon name="plus" className="h-3 w-3" />
            Add as one note
          </button>
        )}
      </div>
    </div>
  );
}

export default function CopilotPanel({ copilot, workspaceId, boardCount, memberCount, canClear, onAddNotes, onPlaceImage }) {
  const { messages, status, busy, error } = copilot;
  const [mode, setMode] = useState('ask');
  const [prompt, setPrompt] = useState('');
  const [aspect, setAspect] = useState('square');
  const [confirmClear, setConfirmClear] = useState(false);
  const history = useRef(null);

  const imageOn = status?.image?.enabled;
  const active = mode === 'image' && !imageOn ? 'ask' : mode;
  const limit = active === 'image' ? 500 : 2000;

  useEffect(() => {
    const panel = history.current;
    if (panel) panel.scrollTop = panel.scrollHeight;
  }, [messages.length, busy]);

  const submit = async (text = prompt) => {
    const value = text.trim();
    if (!value || busy) return;
    setPrompt('');
    if (active === 'image') await copilot.makeImage(value, aspect);
    else await copilot.ask(value, active);
  };

  const provider = !status?.text
    ? ''
    : status.text.provider === 'gemini'
      ? `Gemini · ${status.text.model}`
      : 'Built-in assistant (no AI key on this server)';

  return (
    <>
      <div ref={history} className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 pb-4 pt-6">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-md border border-[#4b5940] bg-[#34402e]">
            <Icon name="bolt" className="h-4 w-4 text-[#bccda9]" />
          </span>
          <span className="font-semibold text-[#F5F4EF]">A second set of eyes.</span>
        </div>
        <p className="text-sm leading-6 text-[#c1c8bf]">
          It reads the text on your board and your recent team chat, then helps turn them into a next step.
        </p>

        <div className="space-y-1 rounded-md bg-[#2d3229] px-2.5 py-2 text-xs text-[#c1c8bf]">
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-[#7a8b65]" />
            <span>Board context on</span>
            <span className="ml-auto font-medium">{boardCount} elements · {memberCount} people</span>
          </div>
          {provider && <p className="pl-3.5 text-[#8f9285]">{provider}</p>}
        </div>

        {messages.length === 0 && !busy && active === 'ask' && (
          <div className="space-y-2">
            <p className="mb-3 text-xs font-medium tracking-[1px] text-[#c1c8bf]">A PLACE TO START</p>
            {[['Summarize this board', 'note'], ['Find our next steps', 'check']].map(([text, ic]) => (
              <button
                key={text}
                onClick={() => submit(text)}
                className="flex min-h-11 w-full items-center justify-between rounded-md border border-[#454f46] px-3 py-2 text-left text-sm transition-colors hover:border-[#737e65] hover:bg-[#2d3029] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#65765A]"
              >
                <span className="flex items-center gap-2"><Icon name={ic} className="h-4 w-4 text-[#c1c8bf]" />{text}</span>
                <Icon name="arrow" className="h-3 w-3 text-[#c1c8bf]" />
              </button>
            ))}
          </div>
        )}

        <div role="log" aria-live="polite" aria-label="Co-pilot conversation" className="space-y-4">
          {messages.map((m, i) =>
            m.role === 'user' ? (
              <div key={m._id || i} className="border-t border-[#454f46] pt-4">
                <div className="rounded-md bg-[#34372f] p-3 text-sm leading-relaxed text-[#F5F4EF]">
                  <p className="whitespace-pre-wrap break-words">{m.metadata?.kind === 'image-request' ? `Image: ${m.content}` : m.content}</p>
                </div>
              </div>
            ) : (
              <AssistantMessage key={m._id || i} m={m} workspaceId={workspaceId} onAddNotes={onAddNotes} onPlaceImage={onPlaceImage} />
            )
          )}
        </div>

        {busy && (
          <div role="status" className="flex items-center gap-2 rounded-md bg-[#34402e] p-3 text-xs text-[#bccda9]">
            <span className="h-2 w-2 rounded-full bg-[#94a789]" />
            {BUSY_TEXT[busy]}
          </div>
        )}
        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-md border border-[#795044] bg-[#4b3028] p-3 text-xs text-[#f1a18a]">
            <span className="flex-1">{error}</span>
            <button className="min-h-6 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#65765A]" onClick={copilot.clearError}>Dismiss</button>
          </div>
        )}

      </div>

      <div className="m-4 mt-1 space-y-2">
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="What to ask for">
          {MODES.filter(([id]) => id !== 'image' || imageOn).map(([id, label]) => (
            <button
              key={id}
              aria-pressed={active === id}
              onClick={() => setMode(id)}
              className={`${pill} ${active === id ? 'bg-[#4b3028] text-[#f1a18a]' : 'text-[#c1c8bf] hover:bg-white/5'}`}
            >
              {label}
            </button>
          ))}
          {active === 'image' && (
            <span className="ml-auto flex items-center gap-1" role="group" aria-label="Image shape">
              {ASPECTS.map(([id, label]) => (
                <button key={id} aria-pressed={aspect === id} onClick={() => setAspect(id)} className={`${pill} px-2 ${aspect === id ? 'bg-[#34402e] text-[#bccda9]' : 'text-[#c1c8bf] hover:bg-white/5'}`}>
                  {label}
                </button>
              ))}
            </span>
          )}
        </div>

        <form
          className="rounded-md border border-[#454f46] bg-[#303a32] p-3 shadow-sm"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <textarea
            aria-label="Ask co-pilot"
            placeholder={PLACEHOLDER[active]}
            value={prompt}
            maxLength={limit}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
            className="h-14 w-full resize-none bg-transparent text-sm text-[#F5F4EF] outline-none placeholder:text-[#c1c8bf]"
          />
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#c1c8bf]">{prompt.length > limit - 100 ? `${prompt.length}/${limit}` : 'Shared with everyone on this board'}</span>
            <button
              type="submit"
              disabled={!prompt.trim() || !!busy}
              aria-label="Send to co-pilot"
              className="grid h-11 w-11 place-items-center rounded-md bg-[#4c5b3f] text-white hover:bg-[#5b6d4c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#65765A] disabled:opacity-40"
            >
              <Icon name="arrow" className="h-4 w-4" />
            </button>
          </div>
        </form>

        <div className="flex items-center justify-between text-xs text-[#c1c8bf]">
          <span>A thinking partner. You’re still the author.</span>
          {canClear && messages.length > 0 && (
            <button
              className="min-h-8 underline hover:text-[#F5F4EF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#65765A]"
              onClick={async () => {
                if (!confirmClear) return setConfirmClear(true);
                setConfirmClear(false);
                await copilot.clear();
              }}
              onBlur={() => setConfirmClear(false)}
            >
              {confirmClear ? 'Click again to clear for everyone' : 'Clear history'}
            </button>
          )}
        </div>
      </div>
    </>
  );
}
