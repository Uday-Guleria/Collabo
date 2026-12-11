import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Wordmark from '../components/ui/Wordmark';
import Icon from '../components/ui/Icon';

const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#65765A]';

import useAppConfig from '../hooks/useAppConfig';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const { demoEnabled } = useAppConfig();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      await login(email, password);
      navigate('/dashboard');
    } catch (err) {
      setError(err.message || 'Failed to sign in. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async (demoEmail) => {
    setEmail(demoEmail);
    setPassword('password123');
    setError('');
    setLoading(true);
    try {
      await login(demoEmail, 'password123');
      navigate('/dashboard');
    } catch (err) {
      setError(err.message || 'Demo login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="w-full max-w-md">
        {/* Brand Header */}
        <div className="mb-8">
          <Link to="/" className="inline-flex items-center gap-2.5 text-[26px] font-extrabold tracking-[-1.2px] mb-3">
            <Wordmark />
          </Link>
          <h2 className="text-2xl font-semibold tracking-tight text-[#F5F4EF]">Sign in</h2>
          
        </div>

        {/* Form Card */}
        <div className="auth-form">
          {error && (
            <div className="mb-4 p-3 rounded-lg bg-[#4b3028] border border-[#d85b40]/30 text-[#f1a18a] text-xs">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="email" className="block text-xs font-medium text-[#c1c8bf] mb-1.5">Email address</label>
              <input id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@collabo.dev"
                className="min-h-11 w-full rounded-lg border border-[#454f46] bg-[#303a32] px-3.5 text-sm text-[#F5F4EF] placeholder-[#7d8276] focus:border-[#65765A] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-xs font-medium text-[#c1c8bf] mb-1.5">Password</label>
              <input id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                
                className="min-h-11 w-full rounded-lg border border-[#454f46] bg-[#303a32] px-3.5 text-sm text-[#F5F4EF] placeholder-[#7d8276] focus:border-[#65765A] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className={`${button} w-full mt-2 border border-[#76866d] bg-[#65765A] text-white hover:bg-[#52644a] font-semibold`}
            >
              {loading ? 'Signing in...' : 'Sign in'}
              <Icon name="arrow" className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-5 text-center text-xs text-[#c1c8bf]">
            Don't have an account yet?{' '}
            <Link to="/register" className="text-[#d6ab98] hover:underline font-medium">
              Create an account
            </Link>
          </div>
        </div>
        {demoEnabled && (
        <details className="demo-accounts">
          <summary>Demo accounts</summary>
          <div className="grid grid-cols-3 gap-2">
            {[
              { name: 'Alex Morgan', role: 'Owner', email: 'alex@collabo.dev', bg: '#ede5d9' },
              { name: 'Sarah Chen', role: 'Admin', email: 'sarah@collabo.dev', bg: '#e5e9d5' },
              { name: 'David Park', role: 'Member', email: 'david@collabo.dev', bg: '#e8dfef' }
            ].map((p) => (
              <button
                key={p.name}
                type="button"
                onClick={() => handleDemo(p.email)}
                className="p-2 rounded-lg border border-[#454f46] bg-[#303a32] hover:bg-[#34372f] text-left transition-colors"
              >
                <div className="flex items-center gap-1.5 mb-0.5">
                  <span
                    style={{ background: p.bg }}
                    className="h-4 w-4 rounded-full inline-flex items-center justify-center text-[9px] font-bold text-[#514b44]"
                  >
                    {p.name.split(' ').map((n) => n[0]).join('')}
                  </span>
                  <span className="text-xs font-semibold truncate">{p.name.split(' ')[0]}</span>
                </div>
                <span className="text-[10px] text-[#c1c8bf] block truncate">{p.role}</span>
              </button>
            ))}
          </div>
        </details>
        )}
      </div>
    </div>
  );
}
