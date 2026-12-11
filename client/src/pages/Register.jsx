import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Wordmark from '../components/ui/Wordmark';
import Icon from '../components/ui/Icon';

const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#65765A]';

export default function Register() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { register } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }

    setLoading(true);

    try {
      await register(name, email, password);
      navigate('/dashboard');
    } catch (err) {
      setError(err.message || 'Failed to create account');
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
          <h2 className="text-2xl font-semibold tracking-tight text-[#F5F4EF]">Create an account</h2>
          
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
              <label htmlFor="full" className="block text-xs font-medium text-[#c1c8bf] mb-1.5">Full name</label>
              <input id="full"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Morgan"
                className="min-h-11 w-full rounded-lg border border-[#454f46] bg-[#303a32] px-3.5 text-sm text-[#F5F4EF] placeholder-[#7d8276] focus:border-[#65765A] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="email" className="block text-xs font-medium text-[#c1c8bf] mb-1.5">Email address</label>
              <input id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="min-h-11 w-full rounded-lg border border-[#454f46] bg-[#303a32] px-3.5 text-sm text-[#F5F4EF] placeholder-[#7d8276] focus:border-[#65765A] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-xs font-medium text-[#c1c8bf] mb-1.5">Password (min. 6 characters)</label>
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
              {loading ? 'Creating...' : 'Create account'}
              <Icon name="arrow" className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-5 text-center text-xs text-[#c1c8bf]">
            Already have an account?{' '}
            <Link to="/login" className="text-[#d6ab98] hover:underline font-medium">
              Sign in
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
