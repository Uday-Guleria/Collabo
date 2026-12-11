import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startTestServer, connected, emitAck } from './helpers.js';

let t, config, createServer, alice, bob, mallory, ws;
const here = path.dirname(fileURLToPath(import.meta.url));

// A second app instance with different config (limits, CORS, proxy trust), on its own port.
async function withApp(overrides = {}) {
  const saved = { corsOrigins: config.corsOrigins, trustProxy: config.trustProxy, rateLimit: config.rateLimit };
  Object.assign(config, overrides, overrides.rateLimit ? { rateLimit: { ...config.rateLimit, ...overrides.rateLimit } } : {});
  const { server, io } = createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  Object.assign(config, saved);
  const get = (p, headers = {}) => fetch(`${base}${p}`, { headers });
  const post = (p, body, headers = {}) => fetch(`${base}${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return { base, get, post, close: () => { io.close(); server.close(); } };
}

const reg = async (name) => (await t.api('POST', '/auth/register', { body: { name, email: `${name}@x.dev`, password: 'password123' } })).body;

before(async () => {
  t = await startTestServer();
  ({ config } = await import('../config/env.js'));
  ({ createServer } = await import('../bootstrap.js'));
  [alice, bob, mallory] = await Promise.all(['alice', 'bob', 'mallory'].map(reg));
  ws = (await t.api('POST', '/workspaces', { token: alice.token, body: { name: 'Secure' } })).body.workspace;
  await t.api('POST', '/workspaces/join', { token: bob.token, body: { inviteCode: ws.inviteCode } });
});
after(async () => t.stop());

test('security headers: strict CSP, no framing, no sniffing, mic/camera only for this site', async () => {
  const res = await fetch(`${t.base}/api/health`);
  const csp = res.headers.get('content-security-policy');
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /script-src 'self'(;|$)/); // no inline or third-party scripts
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /connect-src[^;]*'self'[^;]*wss:\/\/\*\.livekit\.cloud/);
  assert.match(csp, new RegExp(`connect-src[^;]*${new URL(process.env.LIVEKIT_URL).host.replace('.', '\\.')}`));
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-powered-by'), null);
  assert.match(res.headers.get('permissions-policy'), /microphone=\(self\)/);
  assert.equal(res.headers.get('strict-transport-security'), null); // only sent in production
});

test('health reports the database, config is public, unknown API paths are JSON 404s', async () => {
  const h = await (await fetch(`${t.base}/api/health`)).json();
  assert.equal(h.status, 'healthy');
  assert.equal(h.db, 'up');
  assert.deepEqual(await (await fetch(`${t.base}/api/config`)).json(), { demoEnabled: false });
  const nope = await fetch(`${t.base}/api/does-not-exist`);
  assert.equal(nope.status, 404);
  assert.equal((await nope.json()).success, false);
});

test('CORS: same-origin only by default; an allow-list opens exactly those origins', async () => {
  const locked = await withApp({ corsOrigins: false });
  const evil = { Origin: 'https://evil.example' };
  assert.equal((await locked.get('/api/health', evil)).headers.get('access-control-allow-origin'), null);
  locked.close();

  const listed = await withApp({ corsOrigins: ['https://app.example'] });
  assert.equal((await listed.get('/api/health', { Origin: 'https://app.example' })).headers.get('access-control-allow-origin'), 'https://app.example');
  assert.equal((await listed.get('/api/health', evil)).headers.get('access-control-allow-origin'), null);
  listed.close();
});

test('rate limits: the API is throttled per visitor, health checks are exempt', async () => {
  const app = await withApp({ rateLimit: { apiPerMin: 5 } });
  const codes = [];
  for (let i = 0; i < 7; i++) codes.push((await app.get('/api/auth/me')).status);
  assert.deepEqual(codes, [401, 401, 401, 401, 401, 429, 429]);
  const limited = await app.get('/api/auth/me');
  assert.ok(Number(limited.headers.get('retry-after')) >= 1);
  assert.equal((await limited.json()).code, 'rate_limited');
  assert.equal((await app.get('/api/health')).status, 200); // the platform's health probe keeps working
  app.close();
});

test('login lockout: repeated failures are refused for that email+address, other emails and success are unaffected', async () => {
  const app = await withApp({ rateLimit: { loginFailsPer15Min: 3 } });
  const login = (email, password) => app.post('/api/auth/login', { email, password });
  assert.equal((await login('alice@x.dev', 'wrong1')).status, 401);
  assert.equal((await login('alice@x.dev', 'wrong2')).status, 401);
  assert.equal((await login('alice@x.dev', 'password123')).status, 200); // success clears the count
  assert.equal((await login('alice@x.dev', 'wrong3')).status, 401);
  assert.equal((await login('alice@x.dev', 'wrong4')).status, 401);
  assert.equal((await login('alice@x.dev', 'wrong5')).status, 401);
  const locked = await login('alice@x.dev', 'password123'); // even the right password
  assert.equal(locked.status, 429);
  assert.match((await locked.json()).message, /failed sign-in/);
  assert.equal((await login('bob@x.dev', 'password123')).status, 200);
  app.close();
});

test('unknown email and wrong password are indistinguishable', async () => {
  const a = await t.api('POST', '/auth/login', { body: { email: 'nobody@x.dev', password: 'password123' } });
  const b = await t.api('POST', '/auth/login', { body: { email: 'alice@x.dev', password: 'not-her-password' } });
  assert.equal(a.status, 401);
  assert.deepEqual(a.body, b.body);
});

test('proxy trust: forwarded addresses count only when a proxy is configured', async () => {
  const behind = await withApp({ trustProxy: 1, rateLimit: { apiPerMin: 2 } });
  const as = (ip) => behind.get('/api/auth/me', { 'X-Forwarded-For': ip });
  assert.deepEqual([(await as('1.1.1.1')).status, (await as('1.1.1.1')).status, (await as('1.1.1.1')).status], [401, 401, 429]);
  assert.equal((await as('2.2.2.2')).status, 401); // a different visitor has their own allowance
  behind.close();

  const exposed = await withApp({ trustProxy: false, rateLimit: { apiPerMin: 2 } });
  const spoof = (ip) => exposed.get('/api/auth/me', { 'X-Forwarded-For': ip });
  const codes = [(await spoof('3.3.3.3')).status, (await spoof('4.4.4.4')).status, (await spoof('5.5.5.5')).status];
  assert.deepEqual(codes, [401, 401, 429]); // a spoofed header must not dodge the limit
  exposed.close();
});

test('request bodies are capped', async () => {
  const res = await fetch(`${t.base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'a@b.co', password: 'x'.repeat(300 * 1024) }) });
  assert.equal(res.status, 413);
});

test('sign-up and profile input is validated', async () => {
  const bad = (body) => t.api('POST', '/auth/register', { body: { name: 'Zed', email: 'zed@x.dev', password: 'password123', ...body } });
  assert.equal((await bad({ password: 'short' })).status, 400);
  assert.equal((await bad({ password: 'x'.repeat(73) })).status, 400);
  assert.equal((await bad({ email: 'not-an-email' })).status, 400);
  assert.equal((await bad({ name: 'Z' })).status, 400);
  assert.equal((await bad({ avatar: 'javascript:alert(1)' })).status, 400);
  assert.equal((await bad({ avatar: 'http://insecure.example/a.png' })).status, 400);
  assert.equal((await bad({ bio: 'x'.repeat(201) })).status, 400);

  const put = (body) => t.api('PUT', '/auth/profile', { token: alice.token, body });
  assert.equal((await put({ color: 'red' })).status, 400);
  assert.equal((await put({ avatar: 'data:text/html,<script>' })).status, 400);
  const ok = await put({ name: '  Alice   Liddell ', color: '#aabbcc', avatar: 'https://example.com/a.png' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.user.name, 'Alice Liddell');
});

test('workspace settings: only owners/admins edit, with validated fields and known switches only', async () => {
  const edit = (who, body) => t.api('PUT', `/workspaces/${ws._id}`, { token: who.token, body });
  assert.equal((await edit(bob, { name: 'Hijacked' })).status, 403);
  assert.equal((await edit(alice, { color: 'blue' })).status, 400);
  assert.equal((await edit(alice, { name: 'x'.repeat(81) })).status, 400);
  const ok = await edit(alice, { name: ' Renamed ', settings: { isPublic: true, evil: true, allowGuestEdit: 'yes' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.workspace.name, 'Renamed');
  assert.equal(ok.body.workspace.settings.isPublic, true);
  assert.equal(ok.body.workspace.settings.evil, undefined);
  assert.notEqual(ok.body.workspace.settings.allowGuestEdit, 'yes');
});

test('user search only finds people you share a workspace with', async () => {
  const search = (who, q) => t.api('GET', `/users/search?q=${encodeURIComponent(q)}`, { token: who.token });
  assert.deepEqual((await search(bob, 'alice')).body.users.map((u) => u.name.split(' ')[0]), ['Alice']);
  assert.deepEqual((await search(mallory, 'alice')).body.users, []); // shares nothing with alice
  assert.deepEqual((await search(mallory, 'x.dev')).body.users.filter((u) => u.email !== 'mallory@x.dev'), []);
  assert.equal((await search(bob, '.*(')).status, 200); // regex characters are harmless
});

test('only owners and admins can clear the shared board', async () => {
  const a = await connected(t.socket(alice.token));
  const b = await connected(t.socket(bob.token));
  await emitAck(a, 'board:join', { workspaceId: ws._id });
  await emitAck(b, 'board:join', { workspaceId: ws._id });
  const el = { id: 'keep-me', type: 'rectangle', x: 0, y: 0, width: 10, height: 10 };
  await emitAck(a, 'board:ops', { workspaceId: ws._id, ops: [{ t: 'add', el }] });

  const denied = await emitAck(b, 'board:ops', { workspaceId: ws._id, ops: [{ t: 'clear' }] });
  assert.equal(denied.ok, false);
  assert.match(denied.error, /owners and admins/);
  assert.equal((await t.boardService.getElements(ws._id)).elements.length, 1);

  assert.ok((await emitAck(b, 'board:ops', { workspaceId: ws._id, ops: [{ t: 'del', id: 'keep-me' }, { t: 'add', el }] })).ok); // members still edit
  assert.ok((await emitAck(a, 'board:ops', { workspaceId: ws._id, ops: [{ t: 'clear' }] })).ok);
  assert.equal((await t.boardService.getElements(ws._id)).elements.length, 0);
  [a, b].forEach((s) => s.close());
});

test('the built client is served with the right caching, and unknown pages fall back to the app', async () => {
  // Works with or without a real build present: only creates (and later removes) what is missing.
  const dist = path.resolve(here, '../../client/dist');
  const assets = path.join(dist, 'assets');
  const made = [];
  const ensureDir = (d) => { if (!fs.existsSync(d)) { fs.mkdirSync(d, { recursive: true }); made.push({ dir: d }); } };
  const ensureFile = (f, text) => { if (!fs.existsSync(f)) { fs.writeFileSync(f, text); made.push({ file: f }); } };
  ensureDir(dist);
  ensureDir(assets);
  ensureFile(path.join(dist, 'index.html'), '<!doctype html><div id="root"></div>');
  ensureFile(path.join(assets, 'app-test-abc123.js'), 'console.log(1)');
  let app;
  try {
    app = await withApp();
    const index = await app.get('/workspace/anything');
    assert.equal(index.status, 200);
    assert.match(await index.text(), /id="root"/);
    assert.equal(index.headers.get('cache-control'), 'no-cache');
    assert.match(index.headers.get('content-security-policy'), /script-src 'self'/);
    const asset = await app.get('/assets/app-test-abc123.js');
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get('cache-control'), /immutable/);
    assert.equal((await app.get('/assets/missing-file.js')).status, 404);
    assert.equal((await app.get('/api/nope')).headers.get('content-type').includes('json'), true);
  } finally {
    app?.close();
    for (const m of made.reverse()) {
      if (m.file) fs.rmSync(m.file, { force: true });
      else fs.rmSync(m.dir, { recursive: true, force: true });
    }
  }
});
