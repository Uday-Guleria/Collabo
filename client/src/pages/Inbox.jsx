import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Calendar, Search, Send, Users, Video, MessageCircle } from 'lucide-react';
import './Inbox.css';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';

const button = 'rounded-lg border border-[#53584b] bg-[#30342c] px-3 py-2 text-sm hover:bg-[#414739] disabled:opacity-50';
const input = 'min-w-0 rounded-lg border border-[#53584b] bg-[#20221d] px-3 py-2 text-sm';
const primary = button + ' bg-[#8e3726] hover:bg-[#aa452f]';

// Cancel stale reads when switching chats or refreshing after a write.
function useFeed(path, refresh, interval) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    let active = true;
    let timer;
    async function read() {
      try {
        const data = await api.get(path);
        if (active) setResult({ path, data });
      } catch (error) {
        if (active) setResult(previous => ({ path, data: previous?.path === path && previous.data, error: error.message }));
      } finally {
        if (active) timer = setTimeout(read, interval);
      }
    }
    read();
    return () => { active = false; clearTimeout(timer); };
  }, [path, refresh, interval]);
  return result?.path === path ? result : {};
}

function Face({ title, group }) {
  const initials = (title || '?').split(/\s+/).slice(0, 2).map(w => w[0]).join('');
  return <span className={'face' + (group ? ' group-face' : '')} aria-hidden="true">{group ? <Users size={20} /> : initials}</span>;
}

const clock = value => new Date(value).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const day = value => new Date(value).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });

function Thread({ chat, title, me, back, drafts }) {
  const [draft, setDraft] = useState(drafts.current[chat._id] || '');
  const follow = useRef(true);
  const [schedule, setSchedule] = useState(false);
  const [before, setBefore] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const path = '/inbox/chats/' + chat._id;
  const feed = useFeed(path + (before ? '?before=' + before : ''), refresh, 3500);
  async function post(endpoint, body) {
    setBusy(true);
    setError('');
    try {
      await api.post(path + endpoint, body);
      if (endpoint === '/messages') { setDraft(''); delete drafts.current[chat._id]; }
      else setSchedule(false);
      follow.current = true;
      setBefore('');
      setRefresh(n => n + 1);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  function scheduleMeeting(e) {
    e.preventDefault();
    const values = new FormData(e.currentTarget);
    post('/meetings', { title: values.get('title'), startsAt: new Date(values.get('time')).toISOString(), duration: Number(values.get('duration')) });
  }
  return <section className="msg-thread">
    <header className="msg-header">
      <button className="msg-back" aria-label="Back to chats" onClick={back}><ArrowLeft size={20}/></button>
      <Face title={title} group={chat.name}/><div className="msg-title"><h2>{title}</h2><small>{chat.name ? chat.members.length + ' members' : 'Direct message'}</small></div>
      <button className="video-action" title="Start meeting" aria-label="Start meeting" disabled={busy} onClick={() => post('/meetings', {})}><Video size={18}/><span>Start meeting</span></button>
      <button title="Schedule meeting" aria-label="Schedule meeting" aria-expanded={schedule} onClick={() => setSchedule(!schedule)}><Calendar size={18}/></button>
    </header>    {schedule && <form className="flex flex-wrap items-end gap-2" onSubmit={scheduleMeeting}>
      <label>Title<input className={input + ' block'} name="title" required maxLength={60} /></label>
      <label>Local start time<input className={input + ' block'} name="time" type="datetime-local" required /></label>
      <label>Minutes<input className={input + ' block w-24'} name="duration" type="number" min="1" required defaultValue="30" /></label>
      <button className={primary} disabled={busy}>Post invite</button>
    </form>}
    {(error || feed.error) && <p role="alert">{error || feed.error}</p>}
    <div className="flex items-center gap-2">
      {feed.data?.more && <button className={button} onClick={() => setBefore(feed.data.entries[0]._id)}>Older messages</button>}
      {before && <button className={button} onClick={() => setBefore('')}>Latest messages</button>}
    </div>
    <div className="msg-history" onScroll={e => { const n = e.currentTarget; follow.current = n.scrollHeight - n.clientHeight - n.scrollTop < 80; }} ref={node => {
      const last = feed.data?.entries.at(-1)?._id;
      if (node && last && node.dataset.last !== last) {
        if (!before && follow.current) node.scrollTop = node.scrollHeight;
        node.dataset.last = last;
      }
    }}>
      {!feed.data && !feed.error && <p className="msg-note">Loading messages…</p>}
      {feed.data?.entries.length === 0 && <p className="msg-note">Start the conversation with {title}.</p>}
      {feed.data?.entries.map((m, i, entries) => {
        const own = m.sender?._id === me;
        const first = !i || day(entries[i-1].createdAt) !== day(m.createdAt);
        return <React.Fragment key={m._id}>
          {first && <div className="msg-date">{day(m.createdAt) === day(Date.now()) ? 'Today' : day(m.createdAt)}</div>}
          <article className={'msg-row' + (own ? ' mine' : '')}>
            {chat.name && !own && (first || entries[i-1]?.sender?._id !== m.sender?._id) && <small>{m.sender?.name}</small>}
            <div className="msg-bubble">{m.meeting ? <div className="msg-invite"><small><Video size={16}/>{m.meeting.duration ? 'Scheduled meeting' : 'Meeting invite'}</small>
              <strong>{m.meeting.title}</strong><p>{new Date(m.meeting.startsAt).toLocaleString()}{m.meeting.duration && ' · ' + m.meeting.duration + ' min'}</p>
              <Link to={'/workspace/' + m.meeting.workspace}>Join meeting</Link></div> : <p>{m.text}</p>}
              <time dateTime={m.createdAt}>{clock(m.createdAt)}</time>
            </div>
          </article>
        </React.Fragment>;
      })}
    </div>
    <form className="msg-composer" onSubmit={e => { e.preventDefault(); if (!busy && draft.trim()) post('/messages', { text: draft }); }}>
      <textarea rows={1} aria-label="Message" placeholder="Write a message…" value={draft} readOnly={busy} maxLength={4000}
        onChange={e => { drafts.current[chat._id] = e.target.value; setDraft(e.target.value); }}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form.requestSubmit(); } }}/>
      <button aria-label="Send message" title="Send message" disabled={busy || !draft.trim()}><Send size={18}/></button>
    </form>  </section>;
}

export default function Inbox() {
  const { user } = useAuth();
  const drafts = useRef({});
  const [tab, setTab] = useState('Chats');
  const [search, setSearch] = useState('');
  const me = user._id || user.id;
  const [refresh, setRefresh] = useState(0);
  const feed = useFeed('/inbox', refresh, 7000);
  const [id, select] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [group, setGroup] = useState(false);
  const connections = feed.data?.connections || [];
  const chats = feed.data?.chats || [];
  const [initialChat, setInitialChat] = useState('');
  useEffect(() => { if (!initialChat && chats.length) setInitialChat(chats[0]._id); }, [chats, initialChat]);
  const chat = chats.find(c => c._id === (id || initialChat));
  function openChat(id) { select(id); setTab('Chats'); setSearch(''); }
  const other = c => c.sender._id === me ? c.recipient : c.sender;
  const title = c => c.name || c.members.find(p => p._id !== me)?.name;
  async function act(path, body, done) {
    setBusy(true);
    setError('');
    try {
      const result = await api.post('/inbox/' + path, body);
      done?.(result);
      setRefresh(n => n + 1);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  function request(e) {
    e.preventDefault();
    const form = e.currentTarget;
    act('connections', { email: new FormData(form).get('email') }, () => form.reset());
  }
  function createGroup(e) {
    e.preventDefault();
    const values = new FormData(e.currentTarget);
    const members = values.getAll('members');
    if (members.length === 0) return setError('Choose at least one connection for a group.');
    act('chats', { members, kind: 'group', name: values.get('name') }, res => { openChat(res.id); setGroup(false); });
  }
  const visible = chats.filter(c => title(c)?.toLowerCase().includes(search.trim().toLowerCase()));
  const pending = connections.filter(c => !c.accepted && c.recipient._id === me).length;
  return <main className={'messenger' + (id ? ' is-open' : '')}>
    <aside className="msg-sidebar">
      <Link className="msg-home" to="/dashboard"><ArrowLeft size={15}/> Dashboard</Link>
      <h1>Messages</h1>
      <nav aria-label="Inbox views">{['Chats', 'Connections'].map(label => <button key={label} aria-pressed={tab === label} onClick={() => setTab(label)}>{label}{label === 'Connections' && pending > 0 && ' (' + pending + ')'}</button>)}</nav>
      {(error || feed.error) && <p role="alert">{error || feed.error}</p>}
      <div className="msg-list">
      {tab === 'Connections' ? <>          <form onSubmit={request} className="flex gap-2">
            <input className={input + ' flex-1'} aria-label="Exact email address" name="email" type="email" placeholder="Exact email address" required />
            <button disabled={busy} className={button}>Request</button>
          </form>
          {connections.map(c => <div key={c._id} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="mr-auto break-all">{other(c).name}<small className="block text-[#c1c8bf]">{other(c).email}</small></span>
            {c.accepted ? <button className={button} disabled={busy} onClick={() => act('chats', { members: [other(c)._id] }, res => openChat(res.id))}>Chat</button>
              : c.recipient._id === me ? ['accept', 'decline'].map(action => <button key={action} className={button + ' capitalize'} disabled={busy} onClick={() => act('connections/' + c._id, { action })}>{action}</button>) : <small>Pending</small>}
          </div>)}
          {!connections.length && feed.data && <p className="msg-note">Send a request to start chatting.</p>}
      </> : <>
          <label className="msg-search"><Search size={16}/><input aria-label="Search chats" placeholder="Search chats" value={search} onChange={e => setSearch(e.target.value)}/></label>
          <div className="msg-list-title"><h2>Conversations</h2><button onClick={() => setGroup(!group)}>{group ? 'Cancel' : '+ New group'}</button></div>          {group && <form className="space-y-2" onSubmit={createGroup}>
            <input className={input + ' w-full'} name="name" aria-label="Group name" placeholder="Group name" maxLength={60} required />
            <p className="text-sm">Choose at least one connection.</p>
            {connections.filter(c => c.accepted).map(c => <label key={c._id} className="block"><input type="checkbox" name="members" value={other(c)._id} /> {other(c).name}</label>)}
            <button className={primary} disabled={busy}>Create group</button>
          </form>}
          {visible.map(c => <button className="msg-contact" key={c._id} aria-pressed={chat?._id === c._id} onClick={() => openChat(c._id)}>
            <Face title={title(c)} group={c.name}/><span><strong>{title(c)}</strong><small>{c.latest?.meeting?.title || c.latest?.text || (c.name ? c.members.length + ' members' : 'Direct message')}</small></span>
            {c.latest && <time>{day(c.latest.createdAt) === day(Date.now()) ? clock(c.latest.createdAt) : day(c.latest.createdAt)}</time>}
          </button>)}
          {!visible.length && <p className="msg-note">{!feed.data ? 'Loading chats…' : search ? 'No matching chats.' : 'Open Connections to start a chat.'}</p>}
      </>}
      </div>
    </aside>
    {chat ? <Thread key={chat._id} chat={chat} me={me} title={title(chat)} drafts={drafts} back={() => select('')}/> :
      <section className="msg-empty"><MessageCircle size={36}/><h2>Your conversations</h2><p>Select a chat or start one with a connection.</p></section>}
  </main>;
}

