import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import Wordmark from '../components/ui/Wordmark';
import Icon from '../components/ui/Icon';
import Avatar from '../components/ui/Avatar';
import api from '../services/api';
import WhiteboardCanvas from '../components/whiteboard/WhiteboardCanvas';
import useBoard from '../components/whiteboard/useBoard';
import usePresence from '../hooks/usePresence';
import useAppConfig from '../hooks/useAppConfig';
import NewMeetingDialog from '../components/meeting/NewMeetingDialog';
import { copyText as copyToClipboard } from '../lib/copyText';
import PeoplePanel from '../components/people/PeoplePanel';
import useCopilot from '../components/ai/useCopilot';
import CopilotPanel from '../components/ai/CopilotPanel';
import useChat from '../components/chat/useChat';
import ChatPanel from '../components/chat/ChatPanel';
import useHuddle from '../components/huddle/useHuddle';
import { HuddleBar, HuddleStrip, HuddleGrid } from '../components/huddle/HuddleUI';

const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#65765A]';


export default function Workspace() {
  const { id: workspaceId } = useParams();
  const navigate = useNavigate();
  const { user, login, updateProfile } = useAuth();
  const { demoEnabled } = useAppConfig();
  const { socket, isConnected } = useSocket();

  // Workspace & Teammates Data
  const [workspace, setWorkspace] = useState(null);
  const [allWorkspaces, setAllWorkspaces] = useState([]);
  const [members, setMembers] = useState([]);

  // Whiteboard (live sync) + presence
  const myRole = members.find((m) => String(m.user?._id) === String(user?._id))?.role;
  const isHost = myRole === 'owner' || myRole === 'admin';
  const settings = workspace?.settings || {};
  // What an owner has allowed for members (owners and admins are never restricted).
  const boardLocked = !isHost && settings.membersCanEditBoard === false;
  const policy = {
    canMic: isHost || settings.membersCanSpeak !== false,
    canCam: isHost || settings.membersCanUseCamera !== false,
    canScreen: isHost || settings.membersCanUseCamera !== false
  };
  const board = useBoard(socket, workspaceId, { readOnly: boardLocked });
  const onlineUserIds = usePresence(socket, workspaceId);
  const canvasRef = useRef(null);

  // UI Panels & Modals State
  const [ending, setEnding] = useState(false);
  const [sidebar, setSidebar] = useState(true);
  const [rail, setRail] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(min-width: 768px)').matches ? 'chat' : ''
  ); // 'chat' | 'copilot' | 'people' | ''
  const [pageVisible, setPageVisible] = useState(() => typeof document === 'undefined' || document.visibilityState === 'visible');
  const [unreadByWs, setUnreadByWs] = useState({});
  const [modal, setModal] = useState('');
  const [toast, setToast] = useState('');
  const [expandedHuddle, setExpandedHuddle] = useState(false);

  // Video/audio huddle (LiveKit)
  const huddle = useHuddle(workspaceId);

  // AI co-pilot (shared by everyone on the board)
  const copilot = useCopilot(socket, workspaceId);

  // Team chat: messages only count as read while the chat tab is actually on screen
  const chat = useChat(socket, workspaceId, { me: user, reading: rail === 'chat' && pageVisible });

  // AI Co-pilot State

  const modalRef = useRef(null);

  // Auto-dismiss toast
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(''), 3000);
      return () => clearTimeout(t);
    }
  }, [toast]);

  // Modal accessibility ESC / Focus
  useEffect(() => {
    if (!modal) return;
    const previous = document.activeElement;
    const root = modalRef.current;
    root?.querySelector('input, button')?.focus();

    const handler = (e) => {
      if (e.key === 'Escape') setModal('');
    };
    document.addEventListener('keydown', handler);
    return () => {
      document.removeEventListener('keydown', handler);
      previous?.focus();
    };
  }, [modal]);

  // Load Workspace Data & Whiteboard State
  useEffect(() => {
    let isMounted = true;
    const loadData = async () => {
      try {
        const [wsRes, allWsRes] = await Promise.all([
          api.get(`/workspaces/${workspaceId}`),
          api.get('/workspaces')
        ]);

        if (isMounted) {
          if (wsRes.success) {
            setWorkspace(wsRes.workspace);
            setMembers(wsRes.members || []);
          }
          if (allWsRes.success) {
            setAllWorkspaces(allWsRes.workspaces || []);
          }
        }
      } catch (err) {
        console.error('Failed to load workspace data:', err);
      }
    };

    loadData();
    return () => {
      isMounted = false;
    };
  }, [workspaceId]);

  // Someone joined or left, or an owner changed the room controls: update at once, no refresh needed.
  useEffect(() => {
    if (!socket || !workspaceId) return undefined;
    const reloadMembers = async () => {
      try {
        const res = await api.get(`/workspaces/${workspaceId}`);
        if (res.success) {
          setWorkspace(res.workspace);
          setMembers(res.members || []);
        }
      } catch {
        /* the next change will refresh it */
      }
    };
    const onMembers = ({ workspaceId: id }) => String(id) === String(workspaceId) && reloadMembers();
    const onUpdated = ({ workspaceId: id, name, settings: next }) => {
      if (String(id) !== String(workspaceId)) return;
      setWorkspace((w) => (w ? { ...w, name: name || w.name, settings: { ...w.settings, ...next } } : w));
    };
    socket.on('workspace:members-changed', onMembers);
    socket.on('workspace:updated', onUpdated);
    return () => {
      socket.off('workspace:members-changed', onMembers);
      socket.off('workspace:updated', onUpdated);
    };
  }, [socket, workspaceId]);

  // Removed from the workspace (left, or the owner deleted it)
  useEffect(() => {
    if (!socket) return undefined;
    const onRemoved = ({ workspaceId: id }) => {
      if (id === String(workspaceId)) navigate('/dashboard', { replace: true });
    };
    socket.on('workspace:removed', onRemoved);
    return () => socket.off('workspace:removed', onRemoved);
  }, [socket, workspaceId, navigate]);

  useEffect(() => {
    const onVis = () => setPageVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // Unread badges for the other boards in the sidebar
  useEffect(() => {
    let cancelled = false;
    api.get('/chat/unread').then((res) => !cancelled && setUnreadByWs(res.counts || {})).catch(() => {});
    if (!socket) return () => { cancelled = true; };
    const onNotify = ({ workspaceId: id }) => setUnreadByWs((u) => ({ ...u, [id]: (u[id] || 0) + 1 }));
    socket.on('chat:notify', onNotify);
    return () => {
      cancelled = true;
      socket.off('chat:notify', onNotify);
    };
  }, [socket, workspaceId]);

  // Show unread messages in the browser tab title too
  useEffect(() => {
    const base = 'Collabo';
    document.title = chat.unread > 0 ? `(${chat.unread}) ${base}` : base;
    return () => { document.title = base; };
  }, [chat.unread]);

  // Surface huddle problems (blocked mic, server down, removed...) as a toast
  useEffect(() => {
    if (huddle.error) setToast(huddle.error);
  }, [huddle.error]);

  const inHuddleMap = new Map();
  huddle.status.waiting.forEach((p) => inHuddleMap.set(String(p.identity), { micOn: undefined }));
  huddle.participants.forEach((p) => inHuddleMap.set(String(p.identity), { micOn: p.micOn }));

  // Co-pilot results go onto the board as ordinary, undoable, synced elements.
  function addNotesToBoard(texts, label) {
    const ids = canvasRef.current?.addStickies(texts, label) || [];
    if (ids.length) setToast(ids.length === 1 ? 'Added to the board' : `Added ${ids.length} notes to the board`);
  }

  function placeImageOnBoard(img) {
    canvasRef.current?.addImage(img);
    setToast('Image placed on the board');
  }

  async function copyText(text, doneMessage) {
    setToast((await copyToClipboard(text)) ? doneMessage : 'Couldn’t copy. Select the code and copy it by hand.');
  }

  async function exportBoard() {
    const done = await canvasRef.current?.exportPDF(workspace?.name || 'Whiteboard');
    setToast(done ? 'Board exported as PDF' : 'Nothing on the board to export yet');
  }

  async function changeSetting(key, value) {
    const before = workspace?.settings;
    setWorkspace((w) => (w ? { ...w, settings: { ...w.settings, [key]: value } } : w)); // instant; the server confirms to everyone
    try {
      await api.put(`/workspaces/${workspaceId}`, { settings: { [key]: value } });
    } catch (err) {
      setWorkspace((w) => (w ? { ...w, settings: before } : w));
      setToast(err.message || 'Could not change that setting');
    }
  }

  async function hostAction(identity, action, name) {
    const first = (name || 'them').split(' ')[0];
    try {
      if (action === 'remove') await api.post(`/workspaces/${workspaceId}/huddle/participants/${identity}/remove`);
      else await api.post(`/workspaces/${workspaceId}/huddle/participants/${identity}/mute`, { source: action === 'camera' ? 'camera' : 'microphone' });
      setToast(action === 'remove' ? `Removed ${first} from the meeting` : action === 'camera' ? `Stopped ${first}’s camera` : `Muted ${first}`);
      huddle.refreshStatus();
    } catch (err) {
      setToast(err.message || 'That didn’t work');
    }
  }

  async function endHuddleForEveryone() {
    if (ending) return;
    setEnding(true);
    try {
      await api.delete(`/workspaces/${workspaceId}`);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setEnding(false);
      setToast(err.message || 'Could not end the meeting');
    }
  }
  async function muteEveryone() {
    try {
      const res = await api.post(`/workspaces/${workspaceId}/huddle/mute-all`);
      setToast(res.muted ? 'Muted everyone' : 'Everyone was already muted');
    } catch (err) {
      setToast(err.message || 'That didn’t work');
    }
  }

  async function joinWorkspace(e) {
    e.preventDefault();
    const inviteCode = String(new FormData(e.currentTarget).get('code') || '').trim();
    if (!inviteCode) return;
    try {
      const res = await api.post('/workspaces/join', { inviteCode });
      setModal('');
      navigate(`/workspace/${res.workspace._id}`);
    } catch (err) {
      setToast(err.message || 'That invite code didn’t work');
    }
  }

  // Fast demo profile switcher
  const handleFastProfile = async (idx) => {
    const profiles = [
      { name: 'Alex Morgan', email: 'alex@collabo.dev' },
      { name: 'Sarah Chen', email: 'sarah@collabo.dev' },
      { name: 'David Park', email: 'david@collabo.dev' }
    ];
    try {
      await login(profiles[idx].email, 'password123');
      setToast(`Switched profile to ${profiles[idx].name}`);
      setModal('');
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="fixed inset-0 flex h-dvh overflow-hidden bg-[#202722] font-sans text-[#F5F4EF] selection:bg-[#714330]">
      {/* 1. Left Sidebar */}
      {sidebar && (
        <aside className="hidden w-[218px] shrink-0 flex-col overflow-y-auto overscroll-contain border-r border-[#454f46] bg-[#252e28] lg:flex select-none">
          {/* Logo */}
          <button
            onClick={() => navigate('/dashboard')}
            className="flex h-[56px] items-center gap-2.5 px-6 text-[25px] font-extrabold tracking-[-1.2px]"
          >
            <Wordmark />
          </button>

          {/* Workspace Switcher */}
          <div className="px-3">
            <button
              onClick={() => setModal('Switch meeting')}
              className={`${button} w-full justify-between border border-[#454f46] bg-[#303a32] text-left`}
            >
              <span className="flex items-center gap-2 truncate">
                <span className="grid h-6 w-6 place-items-center rounded bg-[#3d4936] text-xs font-bold text-[#bccda9] shrink-0">
                  {workspace?.name?.charAt(0) || 'S'}
                </span>
                <span className="truncate">{workspace?.name || 'Studio workspace'}</span>
              </span>
              <Icon name="chevron" className="h-3 w-3 rotate-90 text-[#c1c8bf]" />
            </button>
          </div>

          {/* Navigation Links */}
          <nav className="mt-6 space-y-1 px-3" aria-label="Main navigation">
            <button
              onClick={() => navigate('/dashboard')}
              className={`${button} w-full !justify-start text-[#c1c8bf] hover:text-[#F5F4EF]`}
            >
              <Icon name="grid" />
              Overview
            </button>
            <button
              onClick={() => setRail('people')}
              className={`${button} w-full !justify-start text-[#c1c8bf] hover:text-[#F5F4EF]`}
            >
              <Icon name="people" />
              Members
              <span className="ml-auto text-xs">{members.length || 3}</span>
            </button>
            <button
              onClick={() => navigate('/dashboard')}
              className={`${button} w-full !justify-start text-[#c1c8bf] hover:text-[#F5F4EF]`}
            >
              <Icon name="note" />
              All boards
            </button>
          </nav>

          {/* Your Boards Header */}
          <div className="mt-8 flex items-center justify-between px-5 text-xs font-semibold tracking-[1.1px] text-[#c1c8bf]">
            <span>YOUR MEETINGS</span>
            <button
              className="p-1 rounded text-[#c1c8bf] hover:text-[#F5F4EF] hover:bg-white/5"
              aria-label="New meeting"
              onClick={() => setModal('New meeting')}
            >
              <Icon name="plus" className="h-4 w-4" />
            </button>
          </div>

          {/* Your Boards List */}
          <div className="space-y-1 px-3 mt-1 overflow-y-auto max-h-44">
            {allWorkspaces.map((ws, i) => (
              <button
                key={ws._id}
                onClick={() => navigate(`/workspace/${ws._id}`)}
                className={`${button} w-full !justify-start text-left truncate ${
                  ws._id === workspaceId ? 'bg-[#35382f] text-[#F5F4EF]' : 'text-[#c1c8bf]'
                }`}
              >
                <span
                  style={{ background: ws.color || '#d85b40' }}
                  className="h-2 w-2 shrink-0 rounded-sm"
                />
                <span className="truncate text-sm">{ws.name}</span>
                {(() => {
                  const n = ws._id === workspaceId ? chat.unread : unreadByWs[ws._id] || 0;
                  return n > 0 ? (
                    <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-[#65765A] px-1.5 text-[11px] font-semibold text-white" aria-label={`${n} unread messages`}>
                      {n > 99 ? '99+' : n}
                    </span>
                  ) : ws._id === workspaceId ? (
                    <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[#6b8d5a]" />
                  ) : null;
                })()}
              </button>
            ))}
          </div>

          {/* Invite Callout Card */}
          <div className="mx-4 mt-auto mb-5 rounded-md border border-[#454f46] bg-[#2d372f] p-4">
            <button
              onClick={() => setModal('Invite your team')}
              className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#F5F4EF] hover:text-[#d6ab98]"
            >
              Invite your team <Icon name="arrow" className="h-4 w-4" />
            </button>
          </div>

          {/* Profile Quick Row */}
          <div className="flex items-center gap-2 border-t border-[#454f46] p-3">
            <button
              onClick={() => setModal('Your profile')}
              className={`${button} min-w-0 flex-1 !justify-start px-1`}
            >
              <Avatar user={user} small />
              <span className="text-left ml-2 truncate">
                <span className="block text-sm font-semibold truncate">{user?.name}</span>
                <span className="text-xs text-[#c1c8bf] block truncate">Personal account</span>
              </span>
            </button>
            <button
              className={button}
              aria-label="Settings"
              onClick={() => setModal('Your profile')}
            >
              <Icon name="settings" className="h-4 w-4" />
            </button>
          </div>
        </aside>
      )}

      {/* 2. Main Stage */}
      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="flex min-h-[56px] items-center justify-between gap-3 border-b border-[#454f46] bg-[#29322b] px-4 md:px-6 select-none">
          <div className="flex min-w-0 items-center gap-3">
            <button
              className={`${button} px-1`}
              aria-label="Toggle navigation"
              onClick={() => setSidebar(!sidebar)}
            >
              <Icon name="panel" />
            </button>
            <span className="hidden text-sm text-[#c1c8bf] md:block">Your meetings</span>
            <Icon name="chevron" className="hidden h-3 w-3 text-[#c1c8bf] md:block" />
            <h1 className="truncate text-sm font-semibold text-[#F5F4EF]">{workspace?.name || 'Workspace'}</h1>
            <span className="hidden rounded border border-[#454f46] px-1.5 py-0.5 text-xs text-[#c1c8bf] xl:inline">
              Team board
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2 md:gap-4">
            <span className="hidden items-center gap-1.5 text-xs text-[#b1c49d] xl:flex" role="status">
              <span className={`h-1.5 w-1.5 rounded-full ${board.status === 'live' ? 'bg-[#718465]' : 'bg-[#c9833d]'}`} />
              {board.status === 'live' ? 'Saved & synchronized' : board.status === 'offline' ? 'Reconnecting…' : board.status === 'denied' ? 'No access' : 'Connecting…'}
            </span>

            {/* Overlapping Teammates Avatars */}
            <div className="hidden -space-x-1.5 md:flex">
              {members.slice(0, 4).map((m, i) => (
                <span key={m.user?._id || i} className="rounded-full border-2 border-[#29322b]">
                  <Avatar user={m.user} small index={i} />
                </span>
              ))}
            </div>

            <button
              className={`${button} border border-[#76866d] bg-[#65765A] text-white hover:bg-[#52644a]`}
              onClick={() => setModal('Invite your team')}
            >
              <Icon name="plus" className="h-4 w-4" />
              Invite
            </button>
          </div>
        </header>

        {/* Sub-Header Bar */}
        <div className="flex min-h-[58px] items-center justify-between gap-2 border-b border-[#454f46] px-4 md:px-6 select-none">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[#94a789]" />
            <span className="text-sm font-medium text-[#F5F4EF]">Whiteboard</span>
          </div>
          <div className="flex gap-1">
            <button className={button} onClick={exportBoard} aria-label="Export board">
              <Icon name="download" className="h-4 w-4" />
              <span className="hidden md:inline">Export</span>
            </button>
            <button
              className={`${button} relative ${rail === 'chat' ? 'bg-[#34372f] text-[#F5F4EF]' : 'text-[#c1c8bf]'}`}
              onClick={() => setRail(rail === 'chat' ? '' : 'chat')}
              aria-label={chat.unread > 0 && rail !== 'chat' ? `Chat, ${chat.unread} unread` : 'Chat'}
            >
              <Icon name="chat" className="h-4 w-4" />
              <span className="hidden md:inline">Chat</span>
              {chat.unread > 0 && rail !== 'chat' && (
                <span className="absolute right-0.5 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-[#65765A] px-1 text-[10px] font-semibold text-white">
                  {chat.unread > 99 ? '99+' : chat.unread}
                </span>
              )}
            </button>
            <button
              className={`${button} ${rail === 'copilot' ? 'bg-[#34372f] text-[#F5F4EF]' : 'text-[#c1c8bf]'}`}
              onClick={() => setRail(rail === 'copilot' ? '' : 'copilot')}
            >
              <Icon name="panel" className="h-4 w-4" />
              <span className="hidden md:inline">Co-pilot</span>
            </button>
          </div>
        </div>

        {/* Canvas & Right Rail Container */}
        <div className="flex min-h-0 flex-1">
          {/* Whiteboard Canvas */}
          <section className="relative min-w-0 flex-1 overflow-hidden bg-[#202722] select-none" aria-label="Collaborative whiteboard">
            <WhiteboardCanvas
              ref={canvasRef}
              board={board}
              workspaceId={workspaceId}
              readOnly={boardLocked}
              onHelp={() => setModal('A little help')}
            />

            <HuddleStrip participants={huddle.participants} />

            {/* Who is here */}
            <div className="pointer-events-none absolute left-5 top-5 z-10 flex items-center gap-2 rounded-lg border border-[#454f46] bg-[#303a32] px-3 py-1 text-xs shadow-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-[#778d69]" />
              <span>
                {onlineUserIds.size || 1} in this board
              </span>
            </div>
          </section>

          {/* 3. Right Rail Panel (Chat / Co-pilot / People) */}
          {rail && (
            <aside className="fixed inset-0 z-40 flex flex-col bg-[#29322b] select-none md:static md:z-auto md:w-[300px] md:shrink-0 md:border-l md:border-[#454f46] xl:w-[316px]">
              {/* Tab Header */}
              <div className="flex h-[58px] shrink-0 items-center gap-4 overflow-x-auto border-b border-[#454f46] px-5" role="tablist">
                {[
                  ['chat', 'Chat'],
                  ['copilot', 'Co-pilot'],
                  ['people', 'People']
                ].map(([id, label]) => (
                  <button
                    key={id}
                    role="tab"
                    aria-selected={rail === id}
                    onClick={() => setRail(id)}
                    className={`relative h-full text-sm ${
                      rail === id
                        ? 'font-semibold text-[#F5F4EF] after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-[#65765A]'
                        : 'text-[#c1c8bf] hover:text-[#F5F4EF]'
                    }`}
                  >
                    {label}
                    {id === 'people' && <span className="ml-1 text-xs">{members.length || 3}</span>}
                    {id === 'chat' && chat.unread > 0 && rail !== 'chat' && (
                      <span className="ml-1.5 rounded-full bg-[#65765A] px-1.5 text-[10px] font-semibold text-white">{chat.unread}</span>
                    )}
                  </button>
                ))}
                <button
                  className="ml-auto min-h-11 text-[#c1c8bf] hover:text-[#F5F4EF]"
                  aria-label="Close panel"
                  onClick={() => setRail('')}
                >
                  <Icon name="close" className="h-4 w-4" />
                </button>
              </div>

              {/* Tab 1: Co-pilot */}
              {rail === 'chat' ? (
                <ChatPanel chat={chat} me={user} connected={isConnected} />
              ) : rail === 'copilot' ? (
                <CopilotPanel
                  copilot={copilot}
                  workspaceId={workspaceId}
                  boardCount={board.elements.length}
                  memberCount={members.length || 1}
                  canClear={myRole === 'owner' || myRole === 'admin'}
                  onAddNotes={addNotesToBoard}
                  onPlaceImage={placeImageOnBoard}
                />
              ) : rail === 'people' ? (
                /* Tab 2: People (scrolls, so the room controls are never cut off) */
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                <PeoplePanel
                  members={members}
                  me={user}
                  myRole={myRole}
                  onlineIds={onlineUserIds}
                  inHuddle={inHuddleMap}
                  settings={settings}
                  onInvite={() => setModal('Invite your team')}
                  onSetting={changeSetting}
                  onHostAction={hostAction}
                  onMuteAll={muteEveryone}
                />
                </div>
              ) : null}
            </aside>
          )}
        </div>

        {/* 4. Huddle bar (LiveKit) */}
        <HuddleBar
          huddle={huddle}
          policy={policy}
          canEnd={isHost}
          ending={ending}
          onLeave={() => navigate('/dashboard', { replace: true })}
          onEnd={endHuddleForEveryone}
          onExpand={() => {
            setExpandedHuddle(true);
            setModal('Your meeting');
          }}
        />
      </main>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-28 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-md bg-[#4c5b3f] px-5 py-3 text-sm text-white shadow-lg animate-in fade-in"
        >
          <Icon name="check" className="h-4 w-4" />
          {toast}
        </div>
      )}

      {/* Modals Container */}
      <NewMeetingDialog
        isOpen={modal === 'New meeting'}
        onClose={() => setModal('')}
        onOpen={(w) => navigate(`/workspace/${w._id}`)}
      />

      {modal && modal !== 'New meeting' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-5 select-none"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModal('');
          }}
        >
          <div
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="dialog-title"
            className={`max-h-[90dvh] w-full overflow-auto rounded-lg border border-[#454f46] bg-[#29322b] p-6 shadow-2xl ${
              expandedHuddle && modal === 'Your meeting' ? 'max-w-3xl' : 'max-w-md'
            }`}
          >
            <div className="mb-5 flex items-center justify-between">
              <h2 id="dialog-title" className="text-xl font-semibold tracking-tight text-[#F5F4EF]">
                {modal}
              </h2>
              <button className={`${button} p-1 text-[#c1c8bf]`} aria-label="Close dialog" onClick={() => setModal('')}>
                <Icon name="close" />
              </button>
            </div>

            {/* Modal: Invite your team */}
            {modal === 'Invite your team' && (
              <>
                <p className="mb-5 text-sm leading-6 text-[#c1c8bf]">
                  Share this code to invite people to {workspace?.name || 'this meeting'}.
                </p>
                <label className="text-sm font-medium text-[#F5F4EF]">Meeting invite code</label>
                <div className="mt-2 flex items-center justify-between rounded-lg border border-[#454f46] bg-[#2d3029] p-3 font-mono">
                  <span className="tracking-[3px] font-bold text-lg">{workspace?.inviteCode || 'COLLABO1'}</span>
                  <Icon name="link" className="text-[#c1c8bf]" />
                </div>
                <button
                  className={`${button} mt-5 w-full bg-[#65765A] text-white hover:bg-[#52644a]`}
                  onClick={() => copyText(workspace?.inviteCode || '', 'Invite code copied')}
                >
                  <Icon name="link" />
                  Copy code
                </button>
                <button
                  className={`${button} mt-2 w-full border border-[#454f46] text-[#F5F4EF]`}
                  onClick={() => copyText(`${window.location.origin}/dashboard?join=${workspace?.inviteCode || ''}`, 'Invite link copied')}
                >
                  Copy link instead
                </button>
                <p className="mt-3 text-xs leading-5 text-[#8f9285]">
                  Share the code, or the link (they need an account and to be signed in).
                </p>
              </>
            )}

            {/* Modal: Your profile */}
            {modal === 'Your profile' && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = new FormData(e.currentTarget);
                  try {
                    await updateProfile({ name: String(form.get('name') || '').trim(), bio: String(form.get('bio') || ''), color: String(form.get('color') || '') });
                    setToast('Profile saved');
                    setModal('');
                  } catch (err) {
                    setToast(err.message || 'Could not save your profile');
                  }
                }}
              >
                {demoEnabled && (
                  <>
                    <label className="text-sm text-[#c1c8bf] block mb-1">Fast demo profile switch</label>
                    <select
                      aria-label="Demo profile"
                      onChange={(e) => handleFastProfile(Number(e.target.value))}
                      className="mb-4 mt-1 min-h-11 w-full rounded-lg border border-[#454f46] bg-[#303a32] p-3 text-sm text-[#F5F4EF]"
                    >
                      <option value="0">Alex Morgan — Owner</option>
                      <option value="1">Sarah Chen — Admin</option>
                      <option value="2">David Park — Member</option>
                    </select>
                  </>
                )}

                <label className="block text-sm text-[#F5F4EF]">
                  Full name
                  <input
                    name="name"
                    required
                    minLength={2}
                    maxLength={50}
                    defaultValue={user?.name || ''}
                    className="mt-2 min-h-11 w-full rounded-lg border border-[#454f46] bg-[#303a32] p-3 text-sm text-[#F5F4EF]"
                  />
                </label>

                <label className="mt-4 block text-sm text-[#F5F4EF]">
                  Bio
                  <textarea
                    name="bio"
                    maxLength={200}
                    defaultValue={user?.bio || ''}
                    placeholder="A little about you"
                    className="mt-2 w-full rounded-lg border border-[#454f46] bg-[#303a32] p-3 text-sm text-[#F5F4EF]"
                  />
                </label>

                <div className="mt-4 flex items-center justify-between text-sm">
                  <span className="text-[#F5F4EF]">Signature cursor color</span>
                  <input
                    name="color"
                    aria-label="Cursor color"
                    type="color"
                    defaultValue={/^#[0-9a-fA-F]{6}$/.test(user?.color || '') ? user.color : '#d85b40'}
                    className="h-10 w-14 bg-transparent border-none rounded cursor-pointer"
                  />
                </div>

                <button className={`${button} mt-5 w-full bg-[#4c5b3f] text-white`}>
                  Save profile
                </button>
              </form>
            )}

            {/* Modal: Switch workspace */}
            {modal === 'Switch meeting' && (
              <div className="space-y-2">
                {allWorkspaces.map((w) => (
                  <button
                    key={w._id}
                    className={`${button} w-full !justify-start border border-[#454f46] bg-[#303a32] text-left`}
                    onClick={() => {
                      navigate(`/workspace/${w._id}`);
                      setModal('');
                    }}
                  >
                    <span style={{ background: w.color || '#65765A' }} className="h-2 w-2 rounded-sm shrink-0" />
                    <span className="truncate">{w.name}</span>
                  </button>
                ))}
                <button className={`${button} w-full mt-2`} onClick={() => setModal('New meeting')}>
                  <Icon name="plus" />
                  New meeting
                </button>
                <button className={`${button} w-full`} onClick={() => setModal('Join meeting')}>
                  <Icon name="link" />
                  Join with a code
                </button>
              </div>
            )}

            {/* Modal: Join workspace */}
            {modal === 'Join meeting' && (
              <form onSubmit={joinWorkspace}>
                <label className="block text-sm text-[#F5F4EF]">
                  Invite code
                  <input
                    name="code"
                    required
                    maxLength={20}
                    placeholder="COLLABO1"
                    className="mt-2 min-h-11 w-full rounded-lg border border-[#454f46] bg-[#303a32] p-3 font-mono text-sm uppercase tracking-widest text-[#F5F4EF]"
                  />
                </label>
                <button className={`${button} mt-5 w-full bg-[#65765A] text-white hover:bg-[#52644a]`}>Join meeting</button>
              </form>
            )}

            {/* Modal: Your meeting */}
            {modal === 'Your meeting' && (
              <>
                {huddle.participants.length ? (
                  <HuddleGrid participants={huddle.participants} />
                ) : (
                  <p className="text-sm text-[#c1c8bf]">Turn on your mic or camera to join the meeting and see everyone here.</p>
                )}
                <p className="mt-4 text-sm text-[#c1c8bf]">
                  Audio and video go through a LiveKit server, so larger rooms stay smooth. Only people in this meeting can join.
                </p>
              </>
            )}

            {/* Modal: A little help */}
            {modal === 'A little help' && (
              <div className="space-y-4 text-sm leading-6 text-[#c1c8bf]">
                <p>Pick a tool on the left, then click or drag on the board. Click anything to select it and change its colour or delete it. Drag an empty spot to move around the board; drag the corner handle to resize. Double-click text or a sticky note to edit it.</p>
                <p className="font-mono text-xs text-[#F5F4EF] bg-[#303a32] p-3 rounded-lg border border-[#454f46]">
                  V Select · P Draw · E Eraser · R Rectangle · O Ellipse · A Arrow · N Sticky · T Text. Delete removes the selected item. Ctrl+Z undoes your changes, Ctrl+Shift+Z redoes. Scroll to zoom; hold Space and drag to move around.
                </p>
                <p>Everyone on the board sees changes as they happen, and the board saves automatically.</p>
                {(myRole === 'owner' || myRole === 'admin') && (
                  <button
                    className={`${button} border border-[#795044] text-[#f1a18a] hover:bg-[#4b3028]`}
                    onClick={() => setModal('Clear canvas?')}
                  >
                    Clear canvas
                  </button>
                )}
              </div>
            )}

            {/* Modal: Clear canvas? */}
            {modal === 'Clear canvas?' && (
              <div>
                <p className="text-sm text-[#c1c8bf] mb-4">
                  Clear everything from this board for everyone? You can undo this with Ctrl+Z.
                </p>
                <button
                  className={`${button} bg-[#52644a] text-white`}
                  onClick={() => {
                    board.commit([{ t: 'clear' }]);
                    setModal('');
                  }}
                >
                  Confirm clear canvas
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

