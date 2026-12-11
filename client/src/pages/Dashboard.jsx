import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import NewMeetingDialog from '../components/meeting/NewMeetingDialog';
import JoinWorkspaceModal from '../components/workspace/JoinWorkspaceModal';
import Wordmark from '../components/ui/Wordmark';
import Icon from '../components/ui/Icon';
import Avatar from '../components/ui/Avatar';
import api from '../services/api';

const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#65765A]';

export default function Dashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [inviteFromLink, setInviteFromLink] = useState('');
  const [workspaces, setWorkspaces] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isJoinOpen, setIsJoinOpen] = useState(false);
  const [sidebar, setSidebar] = useState(true);
  const [toast, setToast] = useState('');

  const fetchWorkspaces = async () => {
    try {
      setLoading(true);
      const res = await api.get('/workspaces');
      if (res.success) {
        setWorkspaces(res.workspaces || []);
      }
    } catch (err) {
      console.error('Failed to load workspaces:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWorkspaces();
  }, []);

  // Opened from an invite link (/dashboard?join=CODE): show the join dialog with the code filled in.
  useEffect(() => {
    const code = searchParams.get('join');
    if (code) {
      setInviteFromLink(code.slice(0, 20));
      setIsJoinOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const triggerToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };



  return (
    <div className="flex h-dvh min-h-[640px] overflow-hidden bg-[#202722] font-sans text-[#F5F4EF] selection:bg-[#714330]">
      {/* Sidebar */}
      {sidebar && (
        <aside className="hidden w-[218px] shrink-0 flex-col border-r border-[#454f46] bg-[#252e28] lg:flex select-none">
          <button
            onClick={() => navigate('/dashboard')}
            className="flex h-[56px] items-center gap-2.5 px-6 text-[25px] font-extrabold tracking-[-1.2px]"
          >
            <Wordmark />
          </button>

          <nav className="mt-6 space-y-1 px-3" aria-label="Main navigation">
            <button className={`${button} w-full justify-start bg-[#38463a] border-l-2 border-[#a5b696]`}>
              <Icon name="grid" />
              Overview
            </button>
            <button
              onClick={() => {
                if (workspaces.length > 0) navigate(`/workspace/${workspaces[0]._id}`);
              }}
              className={`${button} w-full justify-start text-[#c1c8bf]`}
            >
              <Icon name="note" />
              Active meeting
            </button>
          </nav>

          <div className="mt-8 flex items-center justify-between px-5 text-xs font-semibold tracking-[1.1px] text-[#c1c8bf]">
            <span>YOUR MEETINGS</span>
            <button
              className="p-1 rounded text-[#c1c8bf] hover:text-[#F5F4EF] hover:bg-white/5"
              aria-label="New meeting"
              onClick={() => setIsCreateOpen(true)}
            >
              <Icon name="plus" className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-1 px-3 mt-1 overflow-y-auto max-h-48">
            {workspaces.map((ws, i) => (
              <button
                key={ws._id}
                onClick={() => navigate(`/workspace/${ws._id}`)}
                className={`${button} w-full justify-start text-left text-[#c1c8bf] hover:text-[#F5F4EF] hover:bg-[#2d372f]`}
              >
                <span
                  style={{ background: ws.color || '#d85b40' }}
                  className="h-2 w-2 shrink-0 rounded-sm"
                />
                <span className="truncate text-sm">{ws.name}</span>
                {i === 0 && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[#6b8d5a]" />}
              </button>
            ))}
          </div>

          <div className="mx-5 mt-auto mb-4">
            <button
              onClick={() => setIsJoinOpen(true)}
              className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#F5F4EF] hover:text-[#d6ab98]"
            >
              Join with code <Icon name="arrow" className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center gap-2 border-t border-[#454f46] p-3">
            <button
              onClick={() => navigate('/profile')}
              className={`${button} min-w-0 flex-1 justify-start px-1`}
            >
              <Avatar user={user} small />
              <span className="text-left ml-2 truncate">
                <span className="block text-sm font-semibold truncate">{user?.name}</span>
                <span className="text-xs text-[#c1c8bf] block truncate">{user?.email}</span>
              </span>
            </button>
            <button
              className={button}
              aria-label="Settings"
              onClick={() => navigate('/profile')}
            >
              <Icon name="settings" className="h-4 w-4" />
            </button>
          </div>
        </aside>
      )}

      {/* Main Overview Area */}
      <main className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="flex min-h-[56px] items-center justify-between gap-3 border-b border-[#454f46] bg-[#29322b] px-4 md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              className={`${button} px-1`}
              aria-label="Toggle navigation"
              onClick={() => setSidebar(!sidebar)}
            >
              <Icon name="panel" />
            </button>
            <h1 className="truncate text-sm font-semibold text-[#F5F4EF]">Your meetings</h1>
          </div>

          <div className="flex shrink-0 items-center gap-2 md:gap-4">
            <button className={button} onClick={() => navigate('/chats')}>Chats</button>
            <button
              className={`${button} border border-[#76866d] bg-[#65765A] text-white hover:bg-[#52644a]`}
              onClick={() => setIsCreateOpen(true)}
            >
              <Icon name="plus" className="h-4 w-4" />
              New meeting
            </button>
          </div>
        </header>

        {/* Dashboard Content */}
        <div className="meeting-overview overflow-auto p-6 md:p-10 flex-1">
          <h2 className="mt-2 text-3xl sm:text-4xl font-semibold tracking-tight">
            Welcome back, {user?.name?.split(' ')[0] || 'Collaborator'}.
          </h2>
          {/* Boards List & Actions */}
          <div className="mt-10 mb-5 flex flex-wrap gap-2 items-center justify-between">
            <h3 className="text-xl font-semibold">Your meetings</h3>
            <div className="flex gap-2">
              <button className={button} onClick={() => setIsJoinOpen(true)}>
                Join with code
              </button>
              <button className={`${button} bg-[#363a31]`} onClick={() => setIsCreateOpen(true)}>
                <Icon name="plus" className="h-4 w-4" />
                New meeting
              </button>
            </div>
          </div>

          {loading ? (
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-40 rounded-md border border-[#454f46] bg-[#303a32] animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {workspaces.map((ws, i) => {

                return (
                  <button
                    key={ws._id}
                    onClick={() => navigate(`/workspace/${ws._id}`)}
                    className="rounded-md border border-[#454f46] bg-[#303a32] p-6 text-left transition-all hover:border-[#4f5549] hover:shadow-md group flex flex-col justify-between"
                  >
                    <div>
                      <Icon name="video" className="mb-6 h-6 w-6 text-studio-muted" />

                      <h4 className="font-semibold text-[#F5F4EF] group-hover:text-[#d6ab98] transition-colors truncate">
                        {ws.name}
                      </h4>
                      <p className="mt-2 text-sm text-[#c1c8bf] line-clamp-2 leading-relaxed">
                        {ws.description || 'A shared meeting room with a board, chat and video.'}
                      </p>
                    </div>

                    <div className="mt-6 flex justify-between items-center text-xs text-[#c1c8bf] pt-4 border-t border-[#454f46]">
                      <span>
                        {ws.userRole === 'owner' ? 'Owner' : 'Member'}{ws.memberCount != null && <> &middot; {ws.memberCount} members</>}
                      </span>
                      <span className="group-hover:translate-x-0.5 transition-transform text-[#F5F4EF] font-medium">
                        Open meeting &rarr;
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {/* Modals */}
      <NewMeetingDialog
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onCreated={(newWs) => setWorkspaces((prev) => [newWs, ...prev])}
        onOpen={(newWs) => navigate(`/workspace/${newWs._id}`)}
      />

      <JoinWorkspaceModal
        isOpen={isJoinOpen}
        initialCode={inviteFromLink}
        onClose={() => { setIsJoinOpen(false); setInviteFromLink(''); }}
        onJoined={(joinedWs) => {
          setWorkspaces((prev) => [joinedWs, ...prev]);
          navigate(`/workspace/${joinedWs._id}`);
        }}
      />
    </div>
  );
}

