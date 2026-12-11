import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Icon from '../ui/Icon';
import Avatar from '../ui/Avatar';

const GROUP_GAP_MS = 5 * 60 * 1000;
const URL_RE = /(https?:\/\/[^\s<>"']+)/g;

const dayKey = (d) => new Date(d).toDateString();
const dayLabel = (d) => {
  const date = new Date(d);
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86400000);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
};
const clock = (d) => new Date(d).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

// Plain text with clickable http(s) links. Everything is rendered as text (React escapes it).
function Linkified({ text }) {
  return text.split(URL_RE).map((part, i) =>
    i % 2 === 1 ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="underline decoration-[#94a789] underline-offset-2 hover:text-[#d6ab98]">
        {part}
      </a>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  );
}

const typingText = (names) =>
  names.length === 1
    ? `${names[0].split(' ')[0]} is typing…`
    : names.length === 2
      ? `${names[0].split(' ')[0]} and ${names[1].split(' ')[0]} are typing…`
      : 'Several people are typing…';

export default function ChatPanel({ chat, me, connected }) {
  const { messages, hasMore, loading, loadingOlder, typingNames } = chat;
  const [draft, setDraft] = useState('');
  const [newBelow, setNewBelow] = useState(0);

  const listRef = useRef(null);
  const inputRef = useRef(null);
  const stick = useRef(true); // is the reader at the bottom?
  const prevCount = useRef(0);
  const prevHeight = useRef(null);
  const firstId = useRef(null);

  // Keep the view where the reader expects it: bottom for new messages, in place when older ones load.
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const first = messages[0]?._id;
    if (prevHeight.current !== null && first !== firstId.current && prevCount.current && messages.length > prevCount.current) {
      el.scrollTop += el.scrollHeight - prevHeight.current; // older page was prepended
    } else if (messages.length > prevCount.current) {
      const added = messages.slice(prevCount.current);
      const mine = added.some((m) => String(m.sender?._id) === String(me?._id));
      if (stick.current || mine || prevCount.current === 0) {
        el.scrollTop = el.scrollHeight;
        setNewBelow(0);
      } else {
        setNewBelow((n) => n + added.filter((m) => String(m.sender?._id) !== String(me?._id)).length);
      }
    }
    prevCount.current = messages.length;
    prevHeight.current = el.scrollHeight;
    firstId.current = first;
  }, [messages, me?._id]);

  useEffect(() => {
    if (!loading && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [loading]);

  const onScroll = () => {
    const el = listRef.current;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (stick.current) setNewBelow(0);
  };

  const jumpToBottom = () => {
    const el = listRef.current;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    setNewBelow(0);
  };

  const submit = () => {
    if (chat.send(draft)) {
      setDraft('');
      chat.stopTyping();
      stick.current = true;
      requestAnimationFrame(() => {
        if (inputRef.current) inputRef.current.style.height = 'auto';
      });
    }
  };

  const onChange = (e) => {
    setDraft(e.target.value);
    e.target.style.height = 'auto';
    e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
    if (e.target.value.trim()) chat.notifyTyping();
    else chat.stopTyping();
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  // Group rows: day separators, and consecutive messages from one person within a few minutes.
  const rows = [];
  messages.forEach((m, i) => {
    const prev = messages[i - 1];
    if (!prev || dayKey(prev.createdAt) !== dayKey(m.createdAt)) rows.push({ kind: 'day', key: `d-${m._id}`, label: dayLabel(m.createdAt) });
    const grouped =
      prev &&
      dayKey(prev.createdAt) === dayKey(m.createdAt) &&
      String(prev.sender?._id) === String(m.sender?._id) &&
      new Date(m.createdAt) - new Date(prev.createdAt) < GROUP_GAP_MS;
    rows.push({ kind: 'msg', key: m._id, m, grouped });
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative min-h-0 flex-1">
        <div
          ref={listRef}
          onScroll={onScroll}
          role="log"
          aria-live="polite"
          aria-label="Team chat"
          className="h-full overflow-y-auto overscroll-contain px-4 py-3"
        >
          {hasMore && (
            <div className="mb-3 text-center">
              <button
                onClick={chat.loadOlder}
                disabled={loadingOlder}
                className="min-h-11 rounded-lg px-3 text-xs font-medium text-[#c1c8bf] hover:bg-white/5 hover:text-[#F5F4EF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#65765A] disabled:opacity-50"
              >
                {loadingOlder ? 'Loading…' : 'Load earlier messages'}
              </button>
            </div>
          )}

          {loading && <p className="py-10 text-center text-sm text-[#c1c8bf]">Loading messages…</p>}
          {!loading && messages.length === 0 && (
            <div className="px-4 py-12 text-center">
              <p className="text-sm font-medium text-[#F5F4EF]">No messages yet</p>
              <p className="mt-1 text-sm text-[#c1c8bf]">Say hello, or share a link with the team.</p>
            </div>
          )}

          {rows.map((row) =>
            row.kind === 'day' ? (
              <div key={row.key} className="my-3 flex items-center gap-3 text-[11px] font-medium text-[#8f9285]">
                <span className="h-px flex-1 bg-[#454f46]" />
                {row.label}
                <span className="h-px flex-1 bg-[#454f46]" />
              </div>
            ) : (
              <Message key={row.key} m={row.m} grouped={row.grouped} isMe={String(row.m.sender?._id) === String(me?._id)} onRetry={chat.retry} />
            )
          )}
        </div>

        {newBelow > 0 && (
          <button
            onClick={jumpToBottom}
            className="absolute bottom-3 left-1/2 min-h-11 -translate-x-1/2 rounded-full border border-[#4b5940] bg-[#34402e] px-4 text-xs font-semibold text-[#bccda9] shadow-lg hover:bg-[#43523b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#65765A]"
          >
            {newBelow} new {newBelow === 1 ? 'message' : 'messages'} ↓
          </button>
        )}
      </div>

      <div className="shrink-0 border-t border-[#454f46] p-3">
        <div className="h-5 px-1 text-xs text-[#c1c8bf]" aria-live="polite">
          {typingNames.length > 0 ? typingText(typingNames) : !connected ? 'Offline. Messages will send when you’re back.' : ''}
        </div>
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            rows={1}
            value={draft}
            maxLength={2000}
            onChange={onChange}
            onKeyDown={onKeyDown}
            onBlur={chat.stopTyping}
            placeholder="Message the team"
            aria-label="Message the team"
            className="max-h-[120px] min-h-11 flex-1 resize-none rounded-lg border border-[#454f46] bg-[#303a32] px-3 py-2.5 text-sm text-[#F5F4EF] outline-none placeholder:text-[#8f9285] focus:border-[#737e65]"
          />
          <button
            onClick={submit}
            disabled={!draft.trim()}
            aria-label="Send message"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-[#4c5b3f] text-white transition-colors hover:bg-[#5b6d4c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#65765A] disabled:opacity-40 disabled:hover:bg-[#4c5b3f]"
          >
            <Icon name="send" className="h-4 w-4" />
          </button>
        </div>
        {draft.length > 1800 && <p className="mt-1 text-right text-xs text-[#c1c8bf]">{draft.length}/2000</p>}
      </div>
    </div>
  );
}

function Message({ m, grouped, isMe, onRetry }) {
  return (
    <div className={`flex gap-2.5 ${grouped ? 'mt-0.5' : 'mt-3'}`}>
      <div className="w-7 shrink-0">{!grouped && <Avatar user={m.sender} small />}</div>
      <div className="min-w-0 flex-1">
        {!grouped && (
          <p className="flex items-baseline gap-2 text-xs">
            <span className="font-semibold text-[#F5F4EF]">{isMe ? 'You' : m.sender?.name}</span>
            <time dateTime={m.createdAt} className="text-[#8f9285]">{clock(m.createdAt)}</time>
          </p>
        )}
        <p className={`whitespace-pre-wrap break-words text-sm leading-6 ${m.pending ? 'text-[#c1c8bf]' : 'text-[#dedbd3]'} ${m.failed ? 'text-[#f1a18a]' : ''}`}>
          <Linkified text={m.text} />
        </p>
        {m.failed && (
          <p className="text-xs text-[#f1a18a]">
            {m.error || 'Couldn’t send'} ·{' '}
            <button className="min-h-6 underline hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#65765A]" onClick={() => onRetry(m.clientId)}>
              Retry
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
