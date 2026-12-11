import test from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';

test('accepted connections can chat and each invited member can open the meeting', async () => {
  const server = await startTestServer();
  try {
    const accounts = [];
    for (const name of ['Alice', 'Bob', 'Carol']) {
      const result = await server.api('POST', '/auth/register', { body: { name, email: name.toLowerCase() + '@x.dev', password: 'password123' } });
      accounts.push(result.body);
    }
    const [alice, bob, carol] = accounts;
    const call = (actor, method, path, body) => server.api(method, path, { token: actor.token, body });
    const create = members => call(alice, 'POST', '/inbox/chats', { members, name: 'Team' });
    assert.equal((await create([bob.user._id])).status, 403);
    for (const person of [bob, carol]) {
      assert.equal((await call(alice, 'POST', '/inbox/connections', { email: person.user.email.toUpperCase() })).status, 201);
      const request = (await call(person, 'GET', '/inbox')).body.connections[0];
      const respond = (actor, action) => call(actor, 'POST', '/inbox/connections/' + request._id, { action });
      assert.equal((await respond(alice, 'accept')).status, 404);
      assert.equal((await respond(person, 'accept')).status, 200);
    }
    const direct = (await create([bob.user._id])).body.id;
    assert.equal((await create([bob.user._id])).body.id, direct);
    const smallGroup = await call(alice, 'POST', '/inbox/chats', { kind: 'group', name: 'Pair project', members: [bob.user._id] });
    assert.equal(smallGroup.status, 200);
    assert.notEqual(smallGroup.body.id, direct);
    const inbox = await call(bob, 'GET', '/inbox');
    const pairProject = inbox.body.chats.find(chat => chat._id === smallGroup.body.id);
    assert.equal(pairProject.name, 'Pair project');
    assert.equal(pairProject.members.length, 2);
    const directPath = '/inbox/chats/' + direct;
    assert.equal((await call(carol, 'GET', directPath)).status, 404);
    assert.equal((await call(bob, 'POST', directPath + '/messages', { text: 'Hello' })).status, 201);
    assert.equal((await call(alice, 'GET', directPath)).body.entries[0].text, 'Hello');
    const group = (await create([bob.user._id, carol.user._id])).body.id;
    const groupPath = '/inbox/chats/' + group;
    for (const [path, details, participants] of [
      [directPath, {}, [alice, bob]],
      [groupPath, { title: 'Planning', startsAt: new Date(Date.now() + 3600000).toISOString(), duration: 30 }, accounts]
    ]) {
      const invite = await call(bob, 'POST', path + '/meetings', details);
      assert.equal(invite.status, 201);
      const card = (await call(alice, 'GET', path)).body.entries.at(-1).meeting;
      assert.equal(card.workspace, invite.body.workspace);
      assert.equal(card.duration, details.duration);
      for (const member of participants) assert.equal((await call(member, 'GET', '/workspaces/' + card.workspace)).status, 200);
    }
  } finally { await server.stop(); }
});
