import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, connected, emitAck, nextEvent, sleep } from './helpers.js';

let t;
let alice, bob, mallory; // { token, user }
let ws;

const rect = (id, x = 0) => ({ id, type: 'rectangle', x, y: 0, width: 40, height: 30, color: '#fff' });

before(async () => {
  t = await startTestServer();
  const reg = async (name) => (await t.api('POST', '/auth/register', { body: { name, email: `${name}@x.dev`, password: 'password123' } })).body;
  alice = await reg('alice');
  bob = await reg('bob');
  mallory = await reg('mallory');
  const created = await t.api('POST', '/workspaces', { token: alice.token, body: { name: 'Board test' } });
  ws = created.body.workspace;
  await t.api('POST', '/workspaces/join', { token: bob.token, body: { inviteCode: ws.inviteCode } });
});

after(async () => t.stop());

test('auth: register, login (case-insensitive email), /me and protected routes work', async () => {
  const login = await t.api('POST', '/auth/login', { body: { email: 'ALICE@x.dev', password: 'password123' } });
  assert.equal(login.status, 200);
  assert.ok(login.body.token);
  assert.equal((await t.api('POST', '/auth/login', { body: { email: 'alice@x.dev', password: 'nope' } })).status, 401);
  const me = await t.api('GET', '/auth/me', { token: login.body.token });
  assert.equal(me.status, 200);
  assert.equal(me.body.user.email, 'alice@x.dev');
  const list = await t.api('GET', '/workspaces', { token: alice.token });
  assert.equal(list.status, 200);
  assert.equal(list.body.workspaces.length, 1);
  assert.equal((await t.api('GET', '/workspaces')).status, 401);
});

test('REST: non-members cannot read a board; bad ids do not crash the server', async () => {
  assert.equal((await t.api('GET', `/workspaces/${ws._id}/whiteboard`, { token: mallory.token })).status, 403);
  assert.equal((await t.api('GET', '/workspaces/not-an-id/whiteboard', { token: alice.token })).status, 404);
  assert.equal((await t.api('GET', `/workspaces/${ws._id}/whiteboard`, { token: alice.token })).status, 200);
});

test('sockets: connection without a valid token is refused', async () => {
  await assert.rejects(connected(t.socket()), /Authentication required/);
  await assert.rejects(connected(t.socket('garbage')), /Authentication required/);
});

test('sockets: a non-member cannot join the board or send ops', async () => {
  const s = await connected(t.socket(mallory.token));
  const joined = await emitAck(s, 'board:join', { workspaceId: ws._id });
  assert.equal(joined.ok, false);
  const sent = await emitAck(s, 'board:ops', { workspaceId: ws._id, ops: [{ t: 'add', el: rect('evil') }] });
  assert.equal(sent.ok, false);
});

test('board: ops relay between members, concurrent edits converge, late joiner sees state', async () => {
  const a = await connected(t.socket(alice.token));
  const b = await connected(t.socket(bob.token));
  const ja = await emitAck(a, 'board:join', { workspaceId: ws._id });
  const jb = await emitAck(b, 'board:join', { workspaceId: ws._id });
  assert.ok(ja.ok && jb.ok);
  assert.deepEqual(ja.elements, []);

  // Both add different elements at the same moment
  const gotB = nextEvent(b, 'board:ops');
  const gotA = nextEvent(a, 'board:ops');
  const [ackA, ackB] = await Promise.all([
    emitAck(a, 'board:ops', { workspaceId: ws._id, ops: [{ t: 'add', el: rect('from-a') }] }),
    emitAck(b, 'board:ops', { workspaceId: ws._id, ops: [{ t: 'add', el: rect('from-b', 100) }] })
  ]);
  assert.ok(ackA.ok && ackB.ok);
  const [opsB, opsA] = await Promise.all([gotB, gotA]);
  assert.equal(opsB.ops[0].el.id, 'from-a');
  assert.equal(opsA.ops[0].el.id, 'from-b');
  assert.equal(opsB.by.name, 'alice'); // identity comes from the token, not the client

  // Edit each other's element, then delete one
  await emitAck(b, 'board:ops', { workspaceId: ws._id, ops: [{ t: 'upd', id: 'from-a', patch: { x: 7 } }] });
  await emitAck(a, 'board:ops', { workspaceId: ws._id, ops: [{ t: 'del', id: 'from-b' }] });

  // Late joiner gets the converged state
  const c = await connected(t.socket(alice.token));
  const jc = await emitAck(c, 'board:join', { workspaceId: ws._id });
  assert.deepEqual(jc.elements.map((e) => [e.id, e.x]), [['from-a', 7]]);
  [a, b, c].forEach((s) => s.close());
});

test('board: invalid operations are rejected and never reach other clients', async () => {
  const a = await connected(t.socket(alice.token));
  const b = await connected(t.socket(bob.token));
  await emitAck(a, 'board:join', { workspaceId: ws._id });
  await emitAck(b, 'board:join', { workspaceId: ws._id });
  let leaked = false;
  b.on('board:ops', (d) => {
    if (d.ops.some((o) => o.el?.id === 'bad' || o.id === 'ghost')) leaked = true;
  });
  const ack = await emitAck(a, 'board:ops', {
    workspaceId: ws._id,
    ops: [{ t: 'add', el: { id: 'bad', type: 'iframe' } }, { t: 'upd', id: 'ghost', patch: { x: 1 } }, { t: 'nope' }]
  });
  assert.ok(ack.ok);
  assert.equal(ack.rejected, 3);
  const tooMany = await emitAck(a, 'board:ops', { workspaceId: ws._id, ops: Array(500).fill({ t: 'clear' }) });
  assert.equal(tooMany.ok, false);
  await sleep(150);
  assert.equal(leaked, false);
  [a, b].forEach((s) => s.close());
});

test('board: changes persist to MongoDB and survive a server-side cache reset', async () => {
  const a = await connected(t.socket(alice.token));
  await emitAck(a, 'board:join', { workspaceId: ws._id });
  await emitAck(a, 'board:ops', {
    workspaceId: ws._id,
    ops: [{ t: 'add', el: { id: 'stroke-1', type: 'draw', color: '#f00', strokeWidth: 3, points: [{ x: 0, y: 0 }, { x: 5, y: 5 }] } }]
  });
  a.close(); // last subscriber leaving flushes the save
  await sleep(300);
  await t.boardService.disposeBoard(ws._id); // drop the in-memory copy
  const doc = await t.mongoose.model('Whiteboard').findOne({ workspace: ws._id }).lean();
  assert.ok(doc.elements.some((e) => e.id === 'stroke-1'));
  const rest = await t.api('GET', `/workspaces/${ws._id}/whiteboard`, { token: bob.token });
  assert.ok(rest.body.whiteboard.elements.some((e) => e.id === 'stroke-1'));
});

test('presence: online users are deduplicated per person and cursors use the server identity', async () => {
  const a1 = await connected(t.socket(alice.token));
  const a2 = await connected(t.socket(alice.token));
  const b = await connected(t.socket(bob.token));
  await emitAck(a1, 'board:join', { workspaceId: ws._id });
  await emitAck(b, 'board:join', { workspaceId: ws._id });
  await emitAck(a1, 'workspace:join', { workspaceId: ws._id });
  const online = nextEvent(b, 'workspace:online-users');
  await emitAck(a2, 'workspace:join', { workspaceId: ws._id });
  await emitAck(b, 'workspace:join', { workspaceId: ws._id });
  await online;
  const last = await new Promise((resolve) => {
    b.once('workspace:online-users', resolve);
    a2.close();
  });
  assert.equal(last.count, 2); // alice (one tab left) + bob

  const cur = nextEvent(b, 'cursor:moved');
  a1.emit('cursor:move', { workspaceId: ws._id, x: 10, y: 20, user: { name: 'imposter' } });
  const c = await cur;
  assert.equal(c.user.name, 'alice');
  [a1, b].forEach((s) => s.close());
});

test('leaving a workspace removes live access immediately', async () => {
  const b = await connected(t.socket(bob.token));
  assert.ok((await emitAck(b, 'board:join', { workspaceId: ws._id })).ok);
  const removed = nextEvent(b, 'workspace:removed');
  const res = await t.api('POST', `/workspaces/${ws._id}/leave`, { token: bob.token });
  assert.equal(res.status, 200);
  await removed;
  const ack = await emitAck(b, 'board:ops', { workspaceId: ws._id, ops: [{ t: 'add', el: rect('after-leave') }] });
  assert.equal(ack.ok, false);
  assert.equal((await emitAck(b, 'board:join', { workspaceId: ws._id })).ok, false);
  b.close();
});
