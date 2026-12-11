import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { Room, RoomEvent, AudioSource, LocalAudioTrack, TrackPublishOptions, TrackSource, dispose } from '@livekit/rtc-node';
import { startTestServer, sleep } from './helpers.js';

let t, alice, bob, mallory, ws, livekitUp;

const reg = async (name) =>
  (await t.api('POST', '/auth/register', { body: { name, email: `${name}@x.dev`, password: 'password123' } })).body;

before(async () => {
  t = await startTestServer();
  alice = await reg('alice');
  bob = await reg('bob');
  mallory = await reg('mallory');
  ws = (await t.api('POST', '/workspaces', { token: alice.token, body: { name: 'Huddle test' } })).body.workspace;
  await t.api('POST', '/workspaces/join', { token: bob.token, body: { inviteCode: ws.inviteCode } });
  livekitUp = await fetch(process.env.LIVEKIT_URL.replace(/^ws/, 'http')).then(() => true, () => false);
});

after(async () => {
  await t.stop();
  await dispose(); // release rtc-node's native runtime so the test process can exit
});

test('workspace details still return members (regression)', async () => {
  const res = await t.api('GET', `/workspaces/${ws._id}`, { token: alice.token });
  assert.equal(res.status, 200);
  assert.equal(res.body.members.length, 2);
});

test('token: members get a signed token scoped to this workspace’s room only', async () => {
  const res = await t.api('POST', `/workspaces/${ws._id}/huddle/token`, { token: bob.token });
  assert.equal(res.status, 200);
  assert.equal(res.body.url, process.env.LIVEKIT_URL);
  const claims = jwt.verify(res.body.token, process.env.LIVEKIT_API_SECRET);
  assert.equal(claims.sub, bob.user._id); // identity comes from the account, not the client
  assert.equal(claims.name, 'bob');
  assert.equal(claims.video.room, `ws-${ws._id}`);
  assert.equal(claims.video.roomJoin, true);
  assert.equal(claims.video.roomAdmin, undefined);
  assert.ok(claims.exp - claims.nbf <= 3600);
});

test('token: outsiders and anonymous callers are refused', async () => {
  assert.equal((await t.api('POST', `/workspaces/${ws._id}/huddle/token`, { token: mallory.token })).status, 403);
  assert.equal((await t.api('POST', `/workspaces/${ws._id}/huddle/token`)).status, 401);
  assert.equal((await t.api('GET', `/workspaces/${ws._id}/huddle`, { token: mallory.token })).status, 403);
});

test('token: a clear 503 when LiveKit is not configured', async () => {
  const { config } = await import('../config/env.js');
  const saved = config.livekit.apiKey;
  config.livekit.apiKey = '';
  try {
    const res = await t.api('POST', `/workspaces/${ws._id}/huddle/token`, { token: alice.token });
    assert.equal(res.status, 503);
    assert.match(res.body.message, /not set up/);
    assert.equal((await t.api('GET', `/workspaces/${ws._id}/huddle`, { token: alice.token })).body.enabled, false);
  } finally {
    config.livekit.apiKey = saved;
  }
});

test('live LiveKit: two members join, hear each other, and losing access ejects them', async (ctx) => {
  if (!livekitUp) return ctx.skip('no LiveKit server at ' + process.env.LIVEKIT_URL);

  const connect = async (who) => {
    const { body } = await t.api('POST', `/workspaces/${ws._id}/huddle/token`, { token: who.token });
    const room = new Room();
    await room.connect(body.url, body.token, { autoSubscribe: true, dynacast: false });
    return room;
  };

  const a = await connect(alice);
  const b = await connect(bob);
  try {
    const subscribed = new Promise((resolve) => b.on(RoomEvent.TrackSubscribed, (track, pub, participant) => resolve(participant.identity)));
    const source = new AudioSource(48000, 1);
    const track = LocalAudioTrack.createAudioTrack('mic', source);
    await a.localParticipant.publishTrack(track, new TrackPublishOptions({ source: TrackSource.SOURCE_MICROPHONE }));
    const heardFrom = await Promise.race([subscribed, sleep(8000).then(() => null)]);
    assert.equal(heardFrom, alice.user._id, 'bob should receive alice’s audio track');

    // The status endpoint reports who is in the huddle.
    const status = await t.api('GET', `/workspaces/${ws._id}/huddle`, { token: alice.token });
    assert.equal(status.body.enabled, true);
    assert.deepEqual(status.body.participants.map((p) => p.name).sort(), ['alice', 'bob']);

    // Bob leaves the workspace: the server must remove him from the call right away.
    const kicked = new Promise((resolve) => b.on(RoomEvent.Disconnected, resolve));
    const left = await t.api('POST', `/workspaces/${ws._id}/leave`, { token: bob.token });
    assert.equal(left.status, 200);
    const reason = await Promise.race([kicked, sleep(8000).then(() => 'timeout')]);
    assert.notEqual(reason, 'timeout', 'bob should be disconnected from the huddle');
    const after = await t.api('GET', `/workspaces/${ws._id}/huddle`, { token: alice.token });
    assert.deepEqual(after.body.participants.map((p) => p.name), ['alice']);
  } finally {
    await a.disconnect();
    await b.disconnect().catch(() => {});
  }
});
