import { spawn } from 'child_process';
import path from 'path';

console.log('🚀 Starting Collabo Full-Stack Workspace (Backend + Vite Frontend)...');

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';
const nodeCmd = isWin ? 'node.exe' : 'node';

// Start Server on Port 5000
const serverProc = spawn(nodeCmd, ['--watch', 'server.js'], {
  cwd: path.resolve('server'),
  stdio: 'inherit',
  shell: true
});

// Wait 1s then Start Vite Client on Port 5173
let clientProc = null;
setTimeout(() => {
  clientProc = spawn(npmCmd, ['run', 'dev'], {
    cwd: path.resolve('client'),
    stdio: 'inherit',
    shell: true
  });

  clientProc.on('close', (code) => {
    console.log(`[Client] exited with code ${code}`);
    cleanup();
  });
}, 1000);

serverProc.on('close', (code) => {
  console.log(`[Server] exited with code ${code}`);
  cleanup();
});

const cleanup = () => {
  try {
    if (serverProc && !serverProc.killed) serverProc.kill();
    if (clientProc && !clientProc.killed) clientProc.kill();
  } catch (e) {
    // ignore
  }
  process.exit(0);
};

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);
process.on('exit', cleanup);
