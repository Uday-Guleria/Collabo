// Board operation model shared by the server (authoritative) and the client (optimistic).
// An operation is one of:
//   { t: 'add', el }            add (or replace, if the id already exists) an element
//   { t: 'upd', id, patch }     change some fields of an element
//   { t: 'del', id }            remove an element
//   { t: 'clear' }              remove everything
// Operations touching different elements never conflict; for the same element the last
// operation the server receives wins, field by field.

export const ELEMENT_TYPES = ['draw', 'rectangle', 'circle', 'line', 'arrow', 'text', 'sticky', 'image'];

export const LIMITS = {
  maxElements: 5000,
  maxPoints: 5000,
  maxText: 5000,
  maxOpsPerBatch: 200
};

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const CLAMP = 1e6;

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-CLAMP, Math.min(CLAMP, v)) : undefined);
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : undefined);

const sanitizePoints = (pts) => {
  if (!Array.isArray(pts)) return undefined;
  const out = [];
  for (const p of pts.slice(0, LIMITS.maxPoints)) {
    const x = num(p?.x);
    const y = num(p?.y);
    if (x !== undefined && y !== undefined) out.push({ x, y });
  }
  return out;
};

const idLike = (v) => (typeof v === 'string' && ID_RE.test(v) ? v : undefined);

const FIELD_RULES = {
  assetId: idLike, // image elements point at an uploaded/generated asset of the same workspace
  alt: (v) => str(v, 200),
  x: num,
  y: num,
  width: num,
  height: num,
  endX: num,
  endY: num,
  strokeWidth: num,
  fontSize: num,
  color: (v) => str(v, 32),
  strokeColor: (v) => str(v, 32),
  fillColor: (v) => str(v, 32),
  textColor: (v) => str(v, 32),
  label: (v) => str(v, 64),
  text: (v) => str(v, LIMITS.maxText),
  points: sanitizePoints
};

export function sanitizeFields(src) {
  const out = {};
  if (!src || typeof src !== 'object') return out;
  for (const [key, rule] of Object.entries(FIELD_RULES)) {
    if (key in src) {
      const v = rule(src[key]);
      if (v !== undefined) out[key] = v;
    }
  }
  return out;
}

export function sanitizeElement(el) {
  if (!el || typeof el !== 'object') return null;
  if (typeof el.id !== 'string' || !ID_RE.test(el.id)) return null;
  if (!ELEMENT_TYPES.includes(el.type)) return null;
  const clean = { id: el.id, type: el.type, ...sanitizeFields(el) };
  if (el.type === 'image' && !clean.assetId) return null;
  return clean;
}

export function validateOp(op) {
  if (!op || typeof op !== 'object') return null;
  switch (op.t) {
    case 'add': {
      const el = sanitizeElement(op.el);
      return el ? { t: 'add', el } : null;
    }
    case 'upd': {
      if (typeof op.id !== 'string' || !ID_RE.test(op.id)) return null;
      const patch = sanitizeFields(op.patch);
      delete patch.assetId; // an image can't be re-pointed at another asset after it was validated
      return Object.keys(patch).length ? { t: 'upd', id: op.id, patch } : null;
    }
    case 'del':
      return typeof op.id === 'string' && ID_RE.test(op.id) ? { t: 'del', id: op.id } : null;
    case 'clear':
      return { t: 'clear' };
    default:
      return null;
  }
}

// Apply already-validated operations to an elements array.
// Returns the new array and the subset of ops that actually changed something
// (an update to an element somebody else just deleted is dropped, for example).
export function applyOps(elements, ops) {
  let list = elements;
  let index = null;
  const applied = [];
  const buildIndex = () => {
    index = new Map();
    list.forEach((e, i) => index.set(e.id, i));
  };

  for (const op of ops) {
    if (op.t === 'clear') {
      if (list.length) {
        list = [];
        index = new Map();
        applied.push(op);
      }
      continue;
    }
    if (!index) buildIndex();
    const at = index.get(op.t === 'add' ? op.el.id : op.id);

    if (op.t === 'add') {
      if (at !== undefined) {
        list = list.slice();
        list[at] = op.el;
        applied.push(op);
      } else if (list.length < LIMITS.maxElements) {
        list = [...list, op.el];
        index.set(op.el.id, list.length - 1);
        applied.push(op);
      }
    } else if (op.t === 'upd') {
      if (at !== undefined) {
        list = list.slice();
        list[at] = { ...list[at], ...op.patch };
        applied.push(op);
      }
    } else if (op.t === 'del') {
      if (at !== undefined) {
        list = list.filter((e) => e.id !== op.id);
        buildIndex();
        applied.push(op);
      }
    }
  }
  return { elements: list, applied };
}

// Operations that undo `ops`, given the elements as they were BEFORE the ops ran.
// Returned in the order they should be applied.
export function invertOps(before, ops) {
  const byId = new Map(before.map((e) => [e.id, e]));
  const inverse = [];
  for (const op of ops) {
    if (op.t === 'add') {
      const prev = byId.get(op.el.id);
      inverse.unshift(prev ? { t: 'add', el: prev } : { t: 'del', id: op.el.id });
    } else if (op.t === 'del') {
      const prev = byId.get(op.id);
      if (prev) inverse.unshift({ t: 'add', el: prev });
    } else if (op.t === 'upd') {
      const prev = byId.get(op.id);
      if (prev) {
        const restore = {};
        for (const k of Object.keys(op.patch)) restore[k] = prev[k];
        inverse.unshift({ t: 'upd', id: op.id, patch: restore });
      }
    } else if (op.t === 'clear') {
      inverse.unshift(...before.map((el) => ({ t: 'add', el })));
    }
  }
  return inverse;
}
