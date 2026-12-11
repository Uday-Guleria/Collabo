import React, { createContext, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';

const SocketContext = createContext(null);

// One authenticated socket per logged-in session. It reconnects with the current token
// (so switching accounts or logging out opens/closes the right connection).
export const SocketProvider = ({ children }) => {
  const { token } = useAuth();
  const [socket, setSocket] = useState(null);
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    if (!token) {
      setSocket(null);
      setIsConnected(false);
      return undefined;
    }

    let s = null;

    // Connect on the next tick. In development React StrictMode mounts, unmounts and re-mounts
    // every component; deferring means the throwaway first mount never opens a connection that
    // would be cut off mid-handshake (which showed up as "ws proxy socket error" in the Vite log).
    const timer = setTimeout(() => {
      s = io(window.location.origin, {
        transports: ['websocket', 'polling'],
        auth: (cb) => cb({ token: localStorage.getItem('collabo_token') }),
        reconnectionDelay: 800,
        reconnectionDelayMax: 5000
      });

      s.on('connect', () => setIsConnected(true));
      s.on('disconnect', () => setIsConnected(false));
      s.on('connect_error', (err) => {
        // Bad/expired token: the server refused the handshake. Don't hammer it.
        if (err.message === 'Authentication required') s.disconnect();
      });

      setSocket(s);
    }, 0);

    return () => {
      clearTimeout(timer);
      if (s) {
        s.removeAllListeners();
        s.disconnect();
      }
      setSocket(null);
      setIsConnected(false);
    };
  }, [token]);

  return <SocketContext.Provider value={{ socket, isConnected }}>{children}</SocketContext.Provider>;
};

export const useSocket = () => {
  const context = useContext(SocketContext);
  if (!context) {
    throw new Error('useSocket must be used within a SocketProvider');
  }
  return context;
};
