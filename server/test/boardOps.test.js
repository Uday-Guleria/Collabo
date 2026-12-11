import test from 'node:test';
import assert from 'node:assert/strict';
import { applyOps, invertOps, validateOp } from '../../shared/boardOps.js';

const rect = (id, x = 0) => ({ id, type: 'rectangle', x, y: 0, width: 10, height: 10 });

test('add / update / delete / clear', () => {
  let { elements } = applyOps([], [{ t: 'add', el: rect('a') }, { t: 'add', el: rect('b') }]);
  assert.equal(elements.length, 2);
  ({ elements } = applyOps(elements, [{ t: 'upd', id: 'a', patch: { x: 50 } }]));
  assert.equal(elements[0].x, 50);
  ({ elements } = applyOps(elements, [{ t: 'del', id: 'a' }]));
  assert.deepEqual(elements.map((e) => e.id), ['b']);
  ({ elements } = applyOps(elements, [{ t: 'clear' }]));
  assert.equal(elements.length, 0);
});

test('operations on different elements commute (no lost updates)', () => {
  const base = applyOps([], [{ t: 'add', el: rect('a') }, { t: 'add', el: rect('b') }]).elements;
  const opA = { t: 'upd', id: 'a', patch: { x: 1 } };
  const opB = { t: 'upd', id: 'b', patch: { x: 2 } };
  const one = applyOps(applyOps(base, [opA]).elements, [opB]).elements;
  const two = applyOps(applyOps(base, [opB]).elements, [opA]).elements;
  assert.deepEqual(one, two);
});

test('update of an element deleted concurrently is dropped, not resurrected', () => {
  const { elements, applied } = applyOps([], [{ t: 'upd', id: 'ghost', patch: { x: 1 } }]);
  assert.equal(elements.length, 0);
  assert.equal(applied.length, 0);
});

test('adding the same id twice is idempotent (safe to resend after reconnect)', () => {
  const op = { t: 'add', el: rect('a') };
  const { elements } = applyOps(applyOps([], [op]).elements, [op]);
  assert.equal(elements.length, 1);
});

test('validation rejects bad types, ids and non-finite numbers; strips unknown fields', () => {
  assert.equal(validateOp({ t: 'add', el: { id: 'x', type: 'script' } }), null);
  assert.equal(validateOp({ t: 'add', el: { id: '../x', type: 'text' } }), null);
  assert.equal(validateOp({ t: 'upd', id: 'a', patch: { x: Infinity, evil: 1 } }), null);
  const ok = validateOp({ t: 'add', el: { id: 'a', type: 'text', text: 'hi', $where: 'x', x: NaN, y: 3 } });
  assert.deepEqual(ok.el, { id: 'a', type: 'text', y: 3, text: 'hi' });
});

test('invertOps undoes add, update, delete and clear', () => {
  const start = applyOps([], [{ t: 'add', el: rect('a') }, { t: 'add', el: rect('b') }]).elements;
  const cases = [
    [{ t: 'add', el: rect('c') }],
    [{ t: 'upd', id: 'a', patch: { x: 99, width: 5 } }],
    [{ t: 'del', id: 'a' }],
    [{ t: 'clear' }]
  ];
  for (const ops of cases) {
    const after = applyOps(start, ops).elements;
    const restored = applyOps(after, invertOps(start, ops)).elements;
    assert.deepEqual(
      [...restored].sort((p, q) => p.id.localeCompare(q.id)),
      [...start].sort((p, q) => p.id.localeCompare(q.id)),
      JSON.stringify(ops)
    );
  }
});

test('image elements need an asset id; patches cannot re-point an image at another asset', () => {
  assert.equal(validateOp({ t: 'add', el: { id: 'i1', type: 'image', width: 10, height: 10 } }), null);
  const ok = validateOp({ t: 'add', el: { id: 'i1', type: 'image', assetId: 'abc123', width: 300, height: 200, alt: 'a cat' } });
  assert.equal(ok.el.assetId, 'abc123');
  assert.equal(validateOp({ t: 'upd', id: 'i1', patch: { assetId: 'other' } }), null);
  const resized = validateOp({ t: 'upd', id: 'i1', patch: { width: 100, assetId: 'other' } });
  assert.deepEqual(resized.patch, { width: 100 });
});
