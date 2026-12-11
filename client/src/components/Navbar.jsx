import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  Sparkles,
  Layers,
  LogOut,
  User as UserIcon,
  Plus,
  Users,
  ChevronDown
} from 'lucide-react';

export default function Navbar({ currentWorkspace }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  return (
    <header className="h-14 border-b border-white/10 bg-[#0d1117]/95 backdrop-blur-md px-4 flex items-center justify-between z-30 shrink-0">
      {/* Brand & Workspace Title */}
      <div className="flex items-center gap-3">
        <Link to="/dashboard" className="flex items-center gap-2 group">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-brand-600 to-accent-teal flex items-center justify-center shadow-glow-brand transition-transform group-hover:scale-105">
            <Sparkles className="w-4 h-4 text-white" />
          </div>
          <span className="font-extrabold text-lg tracking-tight bg-gradient-to-r from-white to-slate-300 bg-clip-text text-transparent hidden sm:inline">
            Collabo
          </span>
        </Link>

        {currentWorkspace && (
          <>
            <span className="text-slate-600 font-light">/</span>
            <div className="flex items-center gap-2 px-2.5 py-1 rounded-md bg-white/[0.04] border border-white/5">
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: currentWorkspace.color || '#6366f1' }}
              />
              <span className="text-xs font-semibold text-slate-200 truncate max-w-[180px] sm:max-w-[260px]">
                {currentWorkspace.name}
              </span>
            </div>
          </>
        )}
      </div>

      {/* Right Controls & User Profile Dropdown */}
      <div className="flex items-center gap-3">
        <Link
          to="/dashboard"
          className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-white/5 transition-colors hidden sm:flex items-center gap-1.5"
        >
          <Layers className="w-3.5 h-3.5 text-brand-400" />
          All Workspaces
        </Link>

        {/* User Menu */}
        <div className="relative">
          <button
            onClick={() => setDropdownOpen(!dropdownOpen)}
            className="flex items-center gap-2 p-1.5 rounded-md hover:bg-white/5 transition-colors border border-transparent hover:border-white/10"
          >
            <div
              className="w-7 h-7 rounded-lg overflow-hidden border flex items-center justify-center font-bold text-xs text-white"
              style={{
                backgroundColor: user?.color || '#6366f1',
                borderColor: user?.color || '#6366f1'
              }}
            >
              {user?.avatar ? (
                <img src={user.avatar} alt={user.name} className="w-full h-full object-cover" />
              ) : (
                user?.name?.charAt(0) || 'U'
              )}
            </div>
            <span className="text-xs font-medium text-slate-200 hidden md:inline">{user?.name}</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {dropdownOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setDropdownOpen(false)} />
              <div className="absolute right-0 mt-2 w-52 rounded-md bg-[#131822] border border-white/10 shadow-2xl py-2 z-50 text-xs">
                <div className="px-3 py-2 border-b border-white/5 mb-1">
                  <div className="font-bold text-white truncate">{user?.name}</div>
                  <div className="text-slate-400 truncate text-[11px]">{user?.email}</div>
                </div>

                <Link
                  to="/profile"
                  onClick={() => setDropdownOpen(false)}
                  className="flex items-center gap-2 px-3 py-2 text-slate-300 hover:text-white hover:bg-white/5 transition-colors"
                >
                  <UserIcon className="w-3.5 h-3.5 text-slate-400" />
                  Profile Settings
                </Link>

                <Link
                  to="/dashboard"
                  onClick={() => setDropdownOpen(false)}
                  className="flex items-center gap-2 px-3 py-2 text-slate-300 hover:text-white hover:bg-white/5 transition-colors"
                >
                  <Layers className="w-3.5 h-3.5 text-brand-400" />
                  Workspaces
                </Link>

                <div className="border-t border-white/5 my-1" />

                <button
                  onClick={handleLogout}
                  className="w-full flex items-center gap-2 px-3 py-2 text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors text-left"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
