import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { Room, RoomEvent, AudioSource, LocalAudioTrack, TrackPublishOptions, TrackSource, dispose } from '@livekit/rtc-node';
import { startTestServer, connected, emitAck, nextEvent, sleep } from './helpers.js';

let t, alice, bob, carol, mallory, ws, livekitUp;

const reg = async (name) => (await t.api('POST', '/auth/register', { body: { name, email: `${name}@x.dev`, password: 'password123' } })).body;
const setSettings = (who, settings) => t.api('PUT', `/workspaces/${ws._id}`, { token: who.token, body: { settings } });
const el = (id) => ({ id, type: 'rectangle', x: 0, y: 0, width: 10, height: 10 });
const sourcesIn = async (who) => {
  const { body } = await t.api('POST', `/workspaces/${ws._id}/huddle/token`, { token: who.token });
  const claims = jwt.decode(body.token);
  return { canPublish: claims.video.canPublish, sources: claims.video.canPublishSources };
};
const events = (r, name) => new Promise((resolve) => r.once(name, (...a) => resolve(a)));
const withTimeout = (p, ms = 8000) => Promise.race([p, sleep(ms).then(() => 'timeout')]);

before(async () => {
  t = await startTestServer();
  [alice, bob, carol, mallory] = await Promise.all(['alice', 'bob', 'carol', 'mallory'].map(reg));
  ws = (await t.api('POST', '/workspaces', { token: alice.token, body: { name: 'Controls' } })).body.workspace;
  await t.api('POST', '/workspaces/join', { token: bob.token, body: { inviteCode: ws.inviteCode } });
  livekitUp = await fetch(process.env.LIVEKIT_URL.replace(/^ws/, 'http')).then(() => true, () => false);
});
after(async () => {
  await t.stop();
  await dispose();
});

test('new members appear live for everyone who has the board open (and rejoining is silent)', async () => {
  const a = await connected(t.socket(alice.token));
  await emitAck(a, 'workspace:join', { workspaceId: ws._id });
  const joined = nextEvent(a, 'workspace:members-changed');
  await t.api('POST', '/workspaces/join', { token: carol.token, body: { inviteCode: ws.inviteCode } });
  assert.deepEqual(await joined, { workspaceId: ws._id, reason: 'joined' });

  let again = false;
  a.once('workspace:members-changed', () => { again = true; });
  await t.api('POST', '/workspaces/join', { token: carol.token, body: { inviteCode: ws.inviteCode } }); // already a member
  await sleep(250);
  assert.equal(again, false);

  const left = nextEvent(a, 'workspace:members-changed');
  await t.api('POST', `/workspaces/${ws._id}/leave`, { token: carol.token });
  assert.equal((await left).reason, 'left');
  a.close();
});

test('owner switches: only owners/admins change them, and everyone is told at once', async () => {
  assert.equal((await setSettings(bob, { membersCanEditBoard: false })).status, 403);
  const b = await connected(t.socket(bob.token));
  await emitAck(b, 'workspace:join', { workspaceId: ws._id });
  const told = nextEvent(b, 'workspace:updated');
  const res = await setSettings(alice, { membersCanEditBoard: false, membersCanSpeak: 'nope', bogus: true });
  assert.equal(res.status, 200);
  const evt = await told;
  assert.deepEqual(evt.settings, { membersCanEditBoard: false, membersCanSpeak: true, membersCanUseCamera: true });
  assert.equal(res.body.workspace.settings.bogus, undefined);
  await setSettings(alice, { membersCanEditBoard: true });
  b.close();
});

test('view-only board: members can look but not change, owners still can, and unlocking takes effect immediately', async () => {
  const a = await connected(t.socket(alice.token));
  const b = await connected(t.socket(bob.token));
  await emitAck(a, 'board:join', { workspaceId: ws._id });
  await emitAck(b, 'board:join', { workspaceId: ws._id });
  const ops = (id) => ({ workspaceId: ws._id, ops: [{ t: 'add', el: el(id) }] });

  assert.ok((await emitAck(b, 'board:ops', ops('member-before'))).ok);
  await setSettings(alice, { membersCanEditBoard: false });

  const denied = await emitAck(b, 'board:ops', ops('member-while-locked'));
  assert.equal(denied.ok, false);
  assert.equal(denied.code, 'board_locked');
  assert.equal((await emitAck(b, 'board:ops', { workspaceId: ws._id, ops: [{ t: 'del', id: 'member-before' }] })).ok, false);
  assert.ok((await emitAck(a, 'board:ops', ops('owner-while-locked'))).ok);

  let sawPreview = false;
  a.on('board:preview', () => { sawPreview = true; });
  b.emit('board:preview', { workspaceId: ws._id, el: { id: 'ghost', type: 'draw', points: [{ x: 1, y: 1 }] } });
  await sleep(200);
  assert.equal(sawPreview, false);

  const view = await connected(t.socket(bob.token));
  const joined = await emitAck(view, 'board:join', { workspaceId: ws._id }); // looking is always allowed
  assert.ok(joined.ok);
  assert.deepEqual(joined.elements.map((e) => e.id).sort(), ['member-before', 'owner-while-locked']);

  await setSettings(alice, { membersCanEditBoard: true });
  assert.ok((await emitAck(b, 'board:ops', ops('member-after'))).ok);
  [a, b, view].forEach((s) => s.close());
});

test('huddle tokens carry exactly what the owner switches allow', async () => {
  const all = ['camera', 'microphone', 'screen_share', 'screen_share_audio'];
  assert.deepEqual((await sourcesIn(bob)).sources.sort(), [...all].sort());

  await setSettings(alice, { membersCanSpeak: false });
  assert.ok(!(await sourcesIn(bob)).sources.includes('microphone'));
  assert.ok((await sourcesIn(bob)).sources.includes('camera'));
  assert.deepEqual((await sourcesIn(alice)).sources.sort(), [...all].sort()); // owners are never restricted

  await setSettings(alice, { membersCanSpeak: true, membersCanUseCamera: false });
  const noCam = await sourcesIn(bob);
  assert.deepEqual(noCam.sources, ['microphone']);

  await setSettings(alice, { membersCanSpeak: false, membersCanUseCamera: false });
  assert.equal((await sourcesIn(bob)).canPublish, false);
  await setSettings(alice, { membersCanSpeak: true, membersCanUseCamera: true });
});

test('host controls refuse non-hosts, outsiders, strangers, self-targeting and admins acting on the owner', async () => {
  const base = `/workspaces/${ws._id}/huddle`;
  const post = (who, path, body) => t.api('POST', `${base}${path}`, { token: who.token, body });
  assert.equal((await post(bob, '/mute-all')).status, 403);
  assert.equal((await post(bob, `/participants/${alice.user._id}/mute`, { source: 'microphone' })).status, 403);
  assert.equal((await post(bob, `/participants/${alice.user._id}/remove`)).status, 403);
  assert.equal((await post(mallory, '/mute-all')).status, 403); // not even a member
  assert.equal((await post(alice, `/participants/${mallory.user._id}/mute`, { source: 'microphone' })).status, 404); // not on this board
  assert.equal((await post(alice, `/participants/${alice.user._id}/remove`)).status, 400); // use Leave instead

  await t.mongoose.model('WorkspaceMember').updateOne({ workspace: ws._id, user: bob.user._id }, { role: 'admin' });
  assert.equal((await post(bob, `/participants/${alice.user._id}/remove`)).status, 403); // an admin can't remove the owner
  assert.equal((await post(bob, `/participants/${alice.user._id}/mute`, { source: 'microphone' })).status, 403);
  await t.mongoose.model('WorkspaceMember').updateOne({ workspace: ws._id, user: bob.user._id }, { role: 'member' });
});

test('live LiveKit: owner mutes, restricts and removes people, and the server enforces it', async (ctx) => {
  if (!livekitUp) return ctx.skip('no LiveKit server at ' + process.env.LIVEKIT_URL);
  await t.api('POST', '/workspaces/join', { token: carol.token, body: { inviteCode: ws.inviteCode } });

  const join = async (who) => {
    const { body } = await t.api('POST', `/workspaces/${ws._id}/huddle/token`, { token: who.token });
    const room = new Room();
    await room.connect(body.url, body.token, { autoSubscribe: true, dynacast: false });
    return room;
  };
  const speak = async (room) => {
    const track = LocalAudioTrack.createAudioTrack('mic', new AudioSource(48000, 1));
    return room.localParticipant.publishTrack(track, new TrackPublishOptions({ source: TrackSource.SOURCE_MICROPHONE }));
  };
  const host = (path, body, who = alice) => t.api('POST', `/workspaces/${ws._id}/huddle${path}`, { token: who.token, body });

  const a = await join(alice);
  const b = await join(bob);
  const c = await join(carol);
  try {
    await speak(b);
    await speak(c);
    await sleep(800);

    // 1. Owner mutes one person's microphone
    const muted = events(a, RoomEvent.TrackMuted);
    const res = await host(`/participants/${bob.user._id}/mute`, { source: 'microphone' });
    assert.equal(res.body.muted, 1);
    const [, who] = await withTimeout(muted);
    assert.equal(who?.identity, bob.user._id);

    // 2. Mute everyone: carol is muted, the owner is not touched
    const mutedAll = await host('/mute-all');
    assert.ok(mutedAll.body.muted >= 1);

    // 3. Owner turns microphones off for members: bob's published mic is stopped by the server...
    const unpublished = events(a, RoomEvent.TrackUnpublished);
    await t.api('PUT', `/workspaces/${ws._id}`, { token: alice.token, body: { settings: { membersCanSpeak: false } } });
    const [, gone] = await withTimeout(unpublished);
    assert.ok(gone?.identity === bob.user._id || gone?.identity === carol.user._id, 'a member mic should be unpublished');
    await sleep(500);
    // ...and trying again is refused
    await assert.rejects(speak(b));
    // the owner can still speak
    await speak(a);

    // 4. Owner removes a person from the call
    const kicked = events(c, RoomEvent.Disconnected);
    assert.equal((await host(`/participants/${carol.user._id}/remove`)).status, 200);
    assert.notEqual(await withTimeout(kicked), 'timeout');
  } finally {
    await t.api('PUT', `/workspaces/${ws._id}`, { token: alice.token, body: { settings: { membersCanSpeak: true } } });
    await a.disconnect();
    await b.disconnect().catch(() => {});
    await c.disconnect().catch(() => {});
  }
});

test('owner or admin can end the huddle for everyone; members cannot', async (ctx) => {
  const end = (who) => t.api('POST', `/workspaces/${ws._id}/huddle/end`, { token: who.token });
  assert.equal((await end(bob)).status, 403); // a plain member
  assert.equal((await end(mallory)).status, 403); // not on the board
  assert.equal((await t.api('POST', `/workspaces/${ws._id}/huddle/end`)).status, 401);
  if (!livekitUp) {
    assert.equal((await end(alice)).status, 200);
    const list = await t.api('GET', '/workspaces', { token: bob.token });
    assert.ok(!list.body.workspaces.some(room => room._id === ws._id));
    return;
  }
  const join = async (who) => {
    const { body } = await t.api('POST', `/workspaces/${ws._id}/huddle/token`, { token: who.token });
    const room = new Room();
    await room.connect(body.url, body.token, { autoSubscribe: true, dynacast: false });
    return room;
  };
  const a = await join(alice);
  const b = await join(bob);
  try {
    const bobOut = events(b, RoomEvent.Disconnected);
    const aliceOut = events(a, RoomEvent.Disconnected);
    const res = await end(alice);
    assert.equal(res.status, 200);

    assert.notEqual(await withTimeout(bobOut), 'timeout', 'bob should be disconnected');
    assert.notEqual(await withTimeout(aliceOut), 'timeout', 'the host is disconnected too');
    const status = await t.api('GET', `/workspaces/${ws._id}/huddle`, { token: alice.token });
    assert.equal(status.status, 403);
    const list = await t.api('GET', '/workspaces', { token: bob.token });
    assert.ok(!list.body.workspaces.some(room => room._id === ws._id));
  } finally {
    await a.disconnect().catch(() => {});
    await b.disconnect().catch(() => {});
  }
});


