import { defineConfig, createLogger } from 'vite';
import react from '@vitejs/plugin-react';

// A browser tab that reloads, closes or reconnects cuts its WebSocket mid-write, and Vite then logs
// "ws proxy socket error" (ECONNABORTED on Windows, ECONNRESET/EPIPE elsewhere). That is normal in
// development, so those are dropped. Anything else (for example ECONNREFUSED when the API isn't
// running) is still shown.
const logger = createLogger();
const logError = logger.error;
logger.error = (msg, options) => {
  if (/ws proxy socket error/.test(msg) && /ECONNABORTED|ECONNRESET|EPIPE/.test(msg)) return;
  logError(msg, options);
};

// https://vitejs.dev/config/
export default defineConfig({
  customLogger: logger,
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        secure: false,
        configure: (proxy) => {
          proxy.on('error', (err, _req, res) => {
            if (res && !res.headersSent && typeof res.writeHead === 'function') {
              res.writeHead(503, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({
                success: false,
                message: 'Backend server is connecting or offline on port 5000. Please ensure "node server.js" is running.'
              }));
            }
          });
        }
      },
      '/socket.io': {
        target: 'http://localhost:5000',
        ws: true,
        changeOrigin: true,
        secure: false,
        configure: (proxy) => {
          proxy.on('error', (_err) => {
            // Silently suppress aborted WebSocket proxy reconnect logs
          });
        }
      }
    }
  }
});
