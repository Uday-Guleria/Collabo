import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';
import { TEMPLATES, buildTemplate } from '../services/boardTemplates.js';
import { validateOp } from '../../shared/boardOps.js';

let t, alice;
before(async () => {
  t = await startTestServer();
  alice = (await t.api('POST', '/auth/register', { body: { name: 'alice', email: 'alice@x.dev', password: 'password123' } })).body;
});
after(async () => t.stop());

const create = (body) => t.api('POST', '/workspaces', { token: alice.token, body });

test('every template builds valid elements with unique ids, laid out in columns', () => {
  for (const key of Object.keys(TEMPLATES)) {
    const els = buildTemplate(key, 'Q1 planning');
    const ids = els.map((e) => e.id);
    assert.equal(new Set(ids).size, ids.length, `${key}: ids are unique`);
    for (const el of els) assert.ok(validateOp({ t: 'add', el }), `${key}: ${el.id} is valid`);
    if (key === 'blank') assert.deepEqual(els, []);
    else {
      assert.ok(els.length >= 5, `${key} has real content`);
      assert.ok(els.some((e) => e.type === 'text') && els.some((e) => e.type === 'sticky'));
    }
  }
  assert.ok(buildTemplate('brainstorm', 'Launch').some((e) => e.text === 'Launch'), 'the meeting name is the title');
  assert.deepEqual(buildTemplate('nonsense', 'x'), []); // unknown template = blank
});

test('a new meeting starts from the chosen template', async () => {
  const res = await create({ name: 'Sprint retro', template: 'retro' });
  assert.equal(res.status, 201);
  const board = await t.boardService.getElements(res.body.workspace._id);
  const texts = board.elements.map((e) => e.text);
  assert.ok(texts.includes('Went well') && texts.includes('Could be better') && texts.includes('Actions'));
  assert.ok(board.elements.some((e) => e.text === 'Sprint retro: retrospective'));
});

test('without a template, or with an unknown one, the board is empty', async () => {
  for (const body of [{ name: 'Plain meeting' }, { name: 'Odd one', template: '../../etc/passwd' }, { name: 'Blank one', template: 'blank' }]) {
    const res = await create(body);
    assert.equal(res.status, 201);
    assert.equal((await t.boardService.getElements(res.body.workspace._id)).elements.length, 0, JSON.stringify(body));
  }
});

test('creating a meeting validates its details', async () => {
  assert.equal((await create({})).status, 400);
  assert.equal((await create({ name: 'x' })).status, 400);
  assert.equal((await create({ name: 'y'.repeat(61) })).status, 400);
  assert.equal((await create({ name: 'Fine name', description: 'z'.repeat(501) })).status, 400);
  assert.equal((await create({ name: 'Fine name', color: 'red' })).status, 400);
  const ok = await create({ name: '  Spaced   out  ', description: ' Weekly sync ', color: '#aabbcc' });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.workspace.name, 'Spaced out');
  assert.equal(ok.body.workspace.description, 'Weekly sync');
});

test('the creator is the owner and the invite code is ready to share', async () => {
  const res = await create({ name: 'Kickoff', template: 'agenda' });
  assert.match(res.body.workspace.inviteCode, /^[A-Z0-9]{6,}$/);
  const mine = await t.api('GET', `/workspaces/${res.body.workspace._id}`, { token: alice.token });
  assert.equal(mine.body.members[0].role, 'owner');
});
