// Post-deploy check:  npm run smoke -- https://your-app.onrender.com [--ai]
// Exercises the real thing end to end: pages, sign-up, a board, live sync, chat, huddle token.
// It creates a throw-away account and meeting and deletes the meeting at the end.
import { io } from 'socket.io-client';

const args = process.argv.slice(2);
const base = (args.find((a) => /^https?:\/\//.test(a)) || 'http://localhost:5000').replace(/\/$/, '');
const withAI = args.includes('--ai');

const results = [];
const check = async (name, fn, { warnOnly = false } = {}) => {
  try {
    const note = await fn();
    results.push({ name, ok: true, note: note || '' });
    console.log(`  ok    ${name}${note ? `  (${note})` : ''}`);
  } catch (err) {
    results.push({ name, ok: false, warn: warnOnly, note: err.message });
    console.log(`  ${warnOnly ? 'warn' : 'FAIL'}  ${name}  -> ${err.message}`);
  }
};
const must = (cond, msg) => { if (!cond) throw new Error(msg); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const call = async (method, path, { token, body } = {}) => {
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, body: await res.json().catch(() => ({})), headers: res.headers };
};
const ack = (s, ev, payload) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error(`no reply to ${ev}`)), 8000);
  s.emit(ev, payload, (r) => { clearTimeout(t); resolve(r); });
});
const connect = (token) => new Promise((resolve, reject) => {
  const s = io(base, { auth: token ? { token } : {}, transports: ['websocket'], reconnection: false, timeout: 15000 });
  s.on('connect', () => resolve(s));
  s.on('connect_error', (e) => reject(new Error(e.message)));
});

console.log(`\nSmoke test against ${base}\n`);
let token, workspace, socket;
const email = `smoke-${Date.now()}@example.com`;

// A sleeping free host needs up to a minute to wake: wait for it.
await check('server is up and the database is connected', async () => {
  const started = Date.now();
  for (;;) {
    try {
      const r = await call('GET', '/health');
      if (r.status === 200 && r.body.db === 'up') return `${Math.round((Date.now() - started) / 1000)}s`;
      if (r.status === 503) throw new Error('database is down');
    } catch (e) {
      if (Date.now() - started > 120000) throw new Error(`gave up after 2 minutes: ${e.message}`);
    }
    await sleep(4000);
  }
});

await check('app page loads with strict security headers', async () => {
  const res = await fetch(base + '/');
  const html = await res.text();
  const csp = res.headers.get('content-security-policy') || '';
  must(res.status === 200 && html.includes('id="root"'), 'index page missing (was the client built?)');
  must(/script-src 'self'/.test(csp), 'CSP missing');
  must(!/<script(?![^>]*\bsrc=)[^>]*>[^<]/i.test(html), 'inline script found (CSP would block it)');
  must(res.headers.get('x-content-type-options') === 'nosniff', 'nosniff missing');
  must(/frame-ancestors 'none'/.test(csp), 'framing not blocked');
});

await check('unauthenticated API and socket access is refused', async () => {
  must((await call('GET', '/workspaces')).status === 401, 'workspaces list is open');
  let refused = false;
  try { (await connect(null)).close(); } catch { refused = true; }
  must(refused, 'socket accepted without a token');
});

await check('sign up and sign in', async () => {
  const reg = await call('POST', '/auth/register', { body: { name: 'Smoke Test', email, password: 'smoke-test-pass-1' } });
  must(reg.status === 201 && reg.body.token, `register -> ${reg.status} ${reg.body.message || ''}`);
  const login = await call('POST', '/auth/login', { body: { email, password: 'smoke-test-pass-1' } });
  must(login.status === 200, `login -> ${login.status}`);
  token = login.body.token;
});

await check('create a meeting from a starter template', async () => {
  const r = await call('POST', '/workspaces', { token, body: { name: 'Smoke test meeting', template: 'brainstorm' } });
  must(r.status === 201, `create -> ${r.status} ${r.body.message || ''}`);
  workspace = r.body.workspace;
  must(/^[A-Z0-9]{6,}$/.test(workspace.inviteCode), 'no invite code');
  const board = await call('GET', `/workspaces/${workspace._id}/whiteboard`, { token });
  const texts = (board.body.whiteboard?.elements || []).map((e) => e.text);
  must(texts.includes('Ideas') && texts.includes('Next steps'), 'the template did not fill the board');
  return `code ${workspace.inviteCode}, ${texts.length} starter items`;
});

await check('live board sync over the socket, saved to the database', async () => {
  socket = await connect(token);
  must((await ack(socket, 'workspace:join', { workspaceId: workspace._id })).ok, 'workspace join refused');
  must((await ack(socket, 'board:join', { workspaceId: workspace._id })).ok, 'board join refused');
  const el = { id: 'smoke-1', type: 'sticky', x: 10, y: 10, width: 220, height: 180, text: 'smoke test' };
  const r = await ack(socket, 'board:ops', { workspaceId: workspace._id, ops: [{ t: 'add', el }] });
  must(r.ok, `ops refused: ${r.error}`);
  await sleep(1800); // saves are debounced
  const saved = await call('GET', `/workspaces/${workspace._id}/whiteboard`, { token });
  must(saved.body.whiteboard?.elements?.some((e) => e.id === 'smoke-1'), 'element not found after save');
});

await check('team chat: send and read back', async () => {
  const sent = await ack(socket, 'chat:send', { workspaceId: workspace._id, text: 'hello from the smoke test', clientId: 'smoke-chat-1' });
  must(sent.ok, `send refused: ${sent.error}`);
  const hist = await call('GET', `/workspaces/${workspace._id}/chat`, { token });
  must(hist.body.messages?.some((m) => m.text === 'hello from the smoke test'), 'message missing from history');
});

await check('video meeting token', async () => {
  const r = await call('POST', `/workspaces/${workspace._id}/huddle/token`, { token });
  must(r.status === 200 && r.body.token && /^wss?:\/\//.test(r.body.url), r.body.message || `status ${r.status}`);
  return new URL(r.body.url).host;
}, { warnOnly: true });

await check('AI co-pilot status', async () => {
  const r = await call('GET', `/workspaces/${workspace._id}/ai/status`, { token });
  must(r.status === 200, `status ${r.status}`);
  return `text: ${r.body.text.provider}${r.body.text.model ? ` ${r.body.text.model}` : ''}; images: ${r.body.image.enabled ? r.body.image.provider : 'off'}`;
});

if (withAI) {
  await check('AI co-pilot answers a question (uses 1 request of your quota)', async () => {
    const r = await call('POST', `/workspaces/${workspace._id}/ai/chat`, { token, body: { prompt: 'Summarize this board in one sentence.' } });
    must(r.status === 200, r.body.message || `status ${r.status}`);
    const m = r.body.assistantMessage;
    return `${m.metadata.provider}${m.metadata.degraded ? ' (fallback: ' + m.metadata.reason + ')' : ''}`;
  });
}

socket?.close();
await check('clean up: delete the test meeting', async () => {
  const r = await call('DELETE', `/workspaces/${workspace._id}`, { token });
  must(r.status === 200, `delete -> ${r.status}`);
  return `test account ${email} remains`;
});

const failed = results.filter((r) => !r.ok && !r.warn);
const warned = results.filter((r) => !r.ok && r.warn);
console.log(`\n${results.length - failed.length - warned.length}/${results.length} passed${warned.length ? `, ${warned.length} warning(s)` : ''}${failed.length ? `, ${failed.length} FAILED` : ''}\n`);
process.exit(failed.length ? 1 : 0);
