import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, connected, emitAck, nextEvent, sleep } from './helpers.js';

let t, alice, bob, carol, mallory, ws, otherWs;

const reg = async (name) =>
  (await t.api('POST', '/auth/register', { body: { name, email: `${name}@x.dev`, password: 'password123' } })).body;
const open = async (who, workspaceId = ws._id) => {
  const s = await connected(t.socket(who.token));
  assert.ok((await emitAck(s, 'workspace:join', { workspaceId })).ok);
  return s;
};
const send = (s, text, clientId, workspaceId = ws._id) => emitAck(s, 'chat:send', { workspaceId, text, clientId });
const quiet = async (s, event, ms = 250) => {
  let got = false;
  s.once(event, () => { got = true; });
  await sleep(ms);
  s.off(event);
  return !got;
};

before(async () => {
  t = await startTestServer();
  [alice, bob, carol, mallory] = await Promise.all(['alice', 'bob', 'carol', 'mallory'].map(reg));
  ws = (await t.api('POST', '/workspaces', { token: alice.token, body: { name: 'Chat test' } })).body.workspace;
  otherWs = (await t.api('POST', '/workspaces', { token: alice.token, body: { name: 'Elsewhere' } })).body.workspace;
  for (const who of [bob, carol]) await t.api('POST', '/workspaces/join', { token: who.token, body: { inviteCode: ws.inviteCode } });
});
after(async () => t.stop());

test('messages reach everyone in the workspace; the sender identity comes from the token', async () => {
  const a = await open(alice);
  const b = await open(bob);
  const incoming = nextEvent(b, 'chat:message');
  const ack = await send(a, '  Hello <b>team</b>  ', 'c-1');
  assert.ok(ack.ok);
  assert.equal(ack.message.text, 'Hello <b>team</b>'); // trimmed, stored as plain text
  assert.equal(ack.message.sender.name, 'alice');
  const { message } = await incoming;
  assert.equal(message._id, ack.message._id);
  assert.equal(message.sender._id, alice.user._id);
  [a, b].forEach((s) => s.close());
});

test('input is validated: empty, oversized and spoofed sender', async () => {
  const a = await open(alice);
  assert.equal((await send(a, '   ')).ok, false);
  assert.equal((await send(a, 'x'.repeat(2001))).ok, false);
  const spoof = await emitAck(a, 'chat:send', { workspaceId: ws._id, text: 'hi', sender: { name: 'bob' }, clientId: 'c-spoof' });
  assert.equal(spoof.message.sender.name, 'alice');
  a.close();
});

test('sending is rate limited per connection', async () => {
  const a = await open(alice);
  const results = [];
  for (let i = 0; i < 14; i++) results.push((await send(a, `burst ${i}`, `burst-${i}`)).ok);
  assert.ok(results.slice(0, 8).every(Boolean), 'a short burst is fine');
  assert.ok(results.includes(false), 'a flood is refused');
  a.close();
  await sleep(1500); // let the limiter refill for later tests (they use fresh connections anyway)
});

test('a retry with the same clientId is stored and delivered once', async () => {
  const a = await open(alice);
  const b = await open(bob);
  let delivered = 0;
  b.on('chat:message', ({ message }) => { if (message.clientId === 'dup-1') delivered++; });
  const first = await send(a, 'only once', 'dup-1');
  const second = await send(a, 'only once', 'dup-1');
  assert.equal(first.message._id, second.message._id);
  await sleep(200);
  assert.equal(delivered, 1);
  [a, b].forEach((s) => s.close());
});

test('history pages backwards in order, and after= catches up', async () => {
  const Message = t.mongoose.model('Message');
  for (let i = 1; i <= 35; i++) await Message.create({ workspace: ws._id, sender: alice.user._id, text: `msg ${i}` });
  const page1 = (await t.api('GET', `/workspaces/${ws._id}/chat?limit=30`, { token: bob.token })).body;
  assert.equal(page1.messages.length, 30);
  assert.equal(page1.hasMore, true);
  assert.equal(page1.messages.at(-1).text, 'msg 35'); // newest last
  assert.equal(page1.messages[0].sender.name, 'alice'); // sender is filled in
  const page2 = (await t.api('GET', `/workspaces/${ws._id}/chat?limit=30&before=${page1.messages[0]._id}`, { token: bob.token })).body;
  assert.ok(page2.messages.length >= 5);
  assert.ok(page2.messages.at(-1)._id < page1.messages[0]._id);
  const ids = [...page2.messages, ...page1.messages].map((m) => m._id);
  assert.deepEqual(ids, [...ids].sort()); // one continuous, ordered history
  const mid = page1.messages[20]._id;
  const catchUp = (await t.api('GET', `/workspaces/${ws._id}/chat?after=${mid}`, { token: bob.token })).body;
  assert.equal(catchUp.messages.length, 9);
  assert.equal(catchUp.messages[0].text, 'msg 27');
});

test('outsiders can neither read history nor send', async () => {
  assert.equal((await t.api('GET', `/workspaces/${ws._id}/chat`, { token: mallory.token })).status, 403);
  assert.equal((await t.api('POST', `/workspaces/${ws._id}/chat/read`, { token: mallory.token, body: { upTo: 'x' } })).status, 403);
  const s = await connected(t.socket(mallory.token));
  assert.equal((await emitAck(s, 'workspace:join', { workspaceId: ws._id })).ok, false);
  assert.equal((await send(s, 'let me in')).ok, false);
  s.close();
});

test('unread: counts only others’ messages, notifies members who are elsewhere, clears when read', async () => {
  // Carol has this workspace closed (she is looking at another one); Bob has it open.
  const carolElsewhere = await open(carol, ws._id);
  carolElsewhere.emit('workspace:leave', { workspaceId: ws._id });
  await sleep(100);
  const a = await open(alice);
  const b = await open(bob);
  await t.api('POST', `/workspaces/${ws._id}/chat/read`, { token: carol.token, body: { upTo: (await t.api('GET', `/workspaces/${ws._id}/chat?limit=1`, { token: carol.token })).body.messages[0]._id } });
  const before = (await t.api('GET', '/chat/unread', { token: carol.token })).body.counts[ws._id];
  assert.equal(before, 0);

  const notify = nextEvent(carolElsewhere, 'chat:notify');
  const bobGetsNotify = quiet(b, 'chat:notify'); // bob has it open: message, not notify
  await send(a, 'ping for carol', 'u-1');
  assert.equal((await notify).workspaceId, ws._id);
  assert.equal(await bobGetsNotify, true);

  assert.equal((await t.api('GET', '/chat/unread', { token: carol.token })).body.counts[ws._id], 1);
  assert.equal((await t.api('GET', `/workspaces/${ws._id}/chat?limit=1`, { token: alice.token })).body.unread, 0); // own messages never count

  // Reading on one device clears the badge on her other device too.
  const carolLaptop = await open(carol);
  const phone = await open(carol);
  const synced = nextEvent(phone, 'chat:read-sync');
  const latest = (await t.api('GET', `/workspaces/${ws._id}/chat?limit=1`, { token: carol.token })).body.messages[0]._id;
  assert.ok((await emitAck(carolLaptop, 'chat:read', { workspaceId: ws._id, upTo: latest })).ok);
  assert.equal((await synced).upTo, latest);
  assert.equal((await t.api('GET', '/chat/unread', { token: carol.token })).body.counts[ws._id], 0);
  // The marker never moves backwards
  const first = (await t.api('GET', `/workspaces/${ws._id}/chat?limit=50`, { token: carol.token })).body.messages[0]._id;
  await emitAck(carolLaptop, 'chat:read', { workspaceId: ws._id, upTo: first });
  assert.equal((await t.api('GET', '/chat/unread', { token: carol.token })).body.counts[ws._id], 0);
  [carolElsewhere, a, b, carolLaptop, phone].forEach((s) => s.close());
});

test('read markers only accept messages from that workspace', async () => {
  const other = await t.api('GET', `/workspaces/${otherWs._id}/chat`, { token: alice.token });
  assert.equal(other.body.messages.length, 0);
  const bad = await t.api('POST', `/workspaces/${ws._id}/chat/read`, { token: alice.token, body: { upTo: '6b06c18f920ddad05cf40836' } });
  assert.equal(bad.status, 400);
});

test('typing indicators go to others in the room only', async () => {
  const a = await open(alice);
  const b = await open(bob);
  const typing = nextEvent(b, 'chat:typing');
  const selfEcho = quiet(a, 'chat:typing');
  a.emit('chat:typing', { workspaceId: ws._id, typing: true, user: { name: 'imposter' } });
  const evt = await typing;
  assert.equal(evt.user.name, 'alice');
  assert.equal(evt.typing, true);
  assert.equal(await selfEcho, true);
  [a, b].forEach((s) => s.close());
});

test('leaving a workspace ends chat access at once', async () => {
  const c = await open(carol);
  assert.ok((await send(c, 'before leaving')).ok);
  assert.equal((await t.api('POST', `/workspaces/${ws._id}/leave`, { token: carol.token })).status, 200);
  await sleep(100);
  assert.equal((await send(c, 'after leaving')).ok, false);
  assert.equal((await t.api('GET', `/workspaces/${ws._id}/chat`, { token: carol.token })).status, 403);
  c.close();
});
