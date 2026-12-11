import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Wordmark from '../components/ui/Wordmark';
import Icon from '../components/ui/Icon';

export default function Landing() {
  const { user } = useAuth();
  return (
    <div className="editorial">
      <header className="masthead"><Link to="/"><Wordmark withSymbol /></Link>
        <Link to={user ? '/dashboard' : '/login'}>{user ? 'Dashboard' : 'Sign in'} ↗</Link>
      </header>
      <main className="landing-main">
        <h1>A room for<br /><em>teamwork.</em></h1>
        <div className="landing-intro">
          <p>Meet on video, sketch on a shared board and keep the conversation going in chat.</p>
          <Link className="primary-link" to={user ? '/dashboard' : '/register'}>
            {user ? 'Open dashboard' : 'Create an account'} <Icon name="arrow" />
          </Link>
        </div>
      </main>
      <footer className="landing-index">
        {[['video', 'Meeting rooms', 'Start a call or schedule one for later.'], ['pen', 'Shared boards', 'Draw and annotate together during a meeting.'], ['chat', 'Conversations', 'Message a teammate or bring the group together.']].map(([icon, title, detail]) => (
          <section key={title}><Icon name={icon} /><h2>{title}</h2><p>{detail}</p></section>
        ))}
      </footer>
    </div>
  );
}
