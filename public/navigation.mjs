/* ------------------------------------------------------------------ */
/*  Shared collision geometry for the cat and the click-to-walk grid.   */
/*  Obstacles are oriented boxes / circles in world space, so rotated   */
/*  furniture collides exactly as it looks from every camera angle.     */
/* ------------------------------------------------------------------ */

// Keep the collision disc close to the visible paper-cat silhouette.
// The sprite is 46px * 0.028 = 1.288 wide including the tail; the body is
// ~1.05 wide, so a 0.56 radius stops the body from sliding into furniture.
export const CAT_RADIUS = 0.56;
export const ROOM_BOUNDS = { left: -5.15, right: 5.25, back: -4.3, front: 4.3 };

const step = 0.15;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** World -> obstacle-local coordinates (inverse of three.js rotation.y). */
export function toLocal(ob, x, z) {
  const c = Math.cos(ob.ry || 0), s = Math.sin(ob.ry || 0);
  const dx = x - ob.x, dz = z - ob.z;
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

/** Obstacle-local -> world coordinates. */
export function fromLocal(ob, lx, lz) {
  const c = Math.cos(ob.ry || 0), s = Math.sin(ob.ry || 0);
  return { x: ob.x + lx * c + lz * s, z: ob.z - lx * s + lz * c };
}

/* Small desk/table props use a tighter pad: the paper cat is a cutout, not a
   cylinder, so it can stand close to a mug or lamp without being pushed off
   the tabletop, while still never walking through the prop itself. */
const clearance = (ob, pad) => ob.pad ?? pad;

/** Is a point inside an obstacle expanded by the cat's radius? */
export function obstacleHitPoint(x, z, ob, pad = CAT_RADIUS) {
  const p = clearance(ob, pad);
  if (ob.type === 'circle') return Math.hypot(x - ob.x, z - ob.z) <= ob.r + p;
  const q = toLocal(ob, x, z);
  return Math.abs(q.x) <= ob.hx + p && Math.abs(q.z) <= ob.hz + p;
}

/** Does segment a->b touch an obstacle expanded by pad? */
export function obstacleHitSegment(a, b, ob, pad = CAT_RADIUS) {
  const r = clearance(ob, pad);
  if (ob.type === 'circle') {
    const dx = b.x - a.x, dz = b.z - a.z;
    const dot = (ob.x - a.x) * dx + (ob.z - a.z) * dz;
    const t = clamp(dot / (dx * dx + dz * dz || 1), 0, 1);
    return Math.hypot(a.x + dx * t - ob.x, a.z + dz * t - ob.z) <= ob.r + r;
  }
  const p = toLocal(ob, a.x, a.z), q = toLocal(ob, b.x, b.z);
  let enter = 0, leave = 1;
  for (const axis of ['x', 'z']) {
    const extent = ob['h' + axis] + r;
    const d = q[axis] - p[axis];
    if (!d) {
      if (Math.abs(p[axis]) > extent) return false;
    } else {
      // Standard segment/AABB slab test in obstacle-local coordinates.
      const t1 = (-extent - p[axis]) / d, t2 = (extent - p[axis]) / d;
      enter = Math.max(enter, Math.min(t1, t2));
      leave = Math.min(leave, Math.max(t1, t2));
      if (leave < enter) return false;
    }
  }
  return true;
}

/** Shortest push of an embedded point out of one obstacle. */
export function pushOutOfObstacle(x, z, ob, pad = CAT_RADIUS) {
  const r = clearance(ob, pad);
  if (ob.type === 'circle') {
    const dx = x - ob.x, dz = z - ob.z;
    const d = Math.hypot(dx, dz);
    const want = ob.r + r + 0.004;
    if (d < 1e-5) return { x: ob.x + want, z: ob.z };
    return { x: ob.x + dx / d * want, z: ob.z + dz / d * want };
  }
  const p = toLocal(ob, x, z);
  const ex = ob.hx + r + 0.004, ez = ob.hz + r + 0.004;
  const dx = ex - Math.abs(p.x), dz = ez - Math.abs(p.z);
  let lx = p.x, lz = p.z;
  if (dx <= dz) lx = (p.x >= 0 ? 1 : -1) * ex;
  else lz = (p.z >= 0 ? 1 : -1) * ez;
  return fromLocal(ob, lx, lz);
}

// A small step-up tolerance lets a jumping cat clear a tabletop edge without
// clipping through it; grounded cats (footY ~0.03) are still fully blocked,
// and very low pieces (lamp bases) never get a step-up allowance.
const STEP_TOLERANCE = 0.12;
const stepUp = ob => (ob.topY ?? 2.5) > 0.3 ? STEP_TOLERANCE : 0.04;

export function blockedBy(x, z, obstacles, pad = CAT_RADIUS, footY = 0) {
  for (const ob of obstacles) {
    if (footY >= (ob.topY ?? 2.5) - stepUp(ob)) continue;
    if (obstacleHitPoint(x, z, ob, pad)) return true;
  }
  return false;
}

/** Find a nearby legal floor point when a spot is trapped between furniture. */
export function findClearNear(x, z, obstacles, pad = CAT_RADIUS, bounds = ROOM_BOUNDS, footY = 0) {
  for (let r = 0.1; r <= 2.6; r += 0.1) {
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8;
      const px = clamp(x + Math.cos(a) * r, bounds.left, bounds.right);
      const pz = clamp(z + Math.sin(a) * r, bounds.back, bounds.front);
      if (!blockedBy(px, pz, obstacles, pad, footY)) return { x: px, z: pz, moved: true };
    }
  }
  return { x: clamp(x, bounds.left, bounds.right), z: clamp(z, bounds.back, bounds.front), moved: false };
}

/** Iteratively push a cat out of every solid it is embedded in. */
export function resolvePosition(x, z, obstacles, pad = CAT_RADIUS, bounds = ROOM_BOUNDS, footY = 0) {
  let px = clamp(x, bounds.left, bounds.right);
  let pz = clamp(z, bounds.back, bounds.front);
  let moved = px !== x || pz !== z;
  for (let pass = 0; pass < 8; pass++) {
    let any = false;
    for (const ob of obstacles) {
      if (footY >= (ob.topY ?? 2.5) - stepUp(ob)) continue;
      if (!obstacleHitPoint(px, pz, ob, pad)) continue;
      const out = pushOutOfObstacle(px, pz, ob, pad);
      px = clamp(out.x, bounds.left, bounds.right);
      pz = clamp(out.z, bounds.back, bounds.front);
      moved = true;
      any = true;
    }
    if (!any) break;
  }
  if (blockedBy(px, pz, obstacles, pad, footY)) return findClearNear(px, pz, obstacles, pad, bounds, footY);
  return { x: px, z: pz, moved };
}

export function createNavigation(obstacles) {
  const inside = p => p.x >= ROOM_BOUNDS.left && p.x <= ROOM_BOUNDS.right
    && p.z >= ROOM_BOUNDS.back && p.z <= ROOM_BOUNDS.front;
  const clear = (a, b = a) => inside(a) && inside(b)
    && !obstacles.some(ob => obstacleHitSegment(a, b, ob));
  const nodes = [];
  const grid = [];
  for (let i = 0; ROOM_BOUNDS.left + i * step <= ROOM_BOUNDS.right; i++) {
    grid[i] = [];
    for (let j = 0; ROOM_BOUNDS.back + j * step <= ROOM_BOUNDS.front; j++) {
      const p = { x: ROOM_BOUNDS.left + i * step, z: ROOM_BOUNDS.back + j * step };
      if (!clear(p)) continue;
      const id = nodes.length;
      const edges = [];
      nodes.push({ p, edges });
      grid[i][j] = id;
      for (const n of [grid[i][j-1], grid[i-1]?.[j-1], grid[i-1]?.[j], grid[i-1]?.[j+1]]) {
        if (n !== undefined && clear(p, nodes[n].p)) {
          edges.push(n);
          nodes[n].edges.push(id);
        }
      }
    }
  }

  function nearest(p) {
    if (clear(p)) return p;
    let best = null;
    for (const n of nodes) {
      if (!best || distance(n.p, p) < distance(best, p)) best = n.p;
    }
    return best;
  }

  // Search only the connected floor. Unreachable clicks resolve to the
  // closest reachable point. Every shortcut must clear the full segment.
  function route(start, goal) {
    if (clear(start, goal)) return [goal];
    if (!clear(start)) return [];
    const parent = new Int32Array(nodes.length).fill(-1);
    const queue = [];
    nodes.forEach(({ p }, i) => {
      if (distance(start, p) < step * 2 && clear(start, p)) {
        parent[i] = i;
        queue.push(i);
      }
    });
    let best = -1, gap = Infinity;
    for (let i = 0; i < queue.length; i++) {
      const id = queue[i], node = nodes[id];
      const d = distance(node.p, goal);
      if (d < gap) { best = id; gap = d; }
      if (d < step && clear(node.p, goal)) break;
      for (const n of node.edges) {
        if (parent[n] !== -1) continue;
        parent[n] = id;
        queue.push(n);
      }
    }
    if (best < 0) return [];
    const reverse = [];
    if (clear(nodes[best].p, goal)) reverse.push(goal);
    for (let i = best; ; i = parent[i]) {
      reverse.push(nodes[i].p);
      if (parent[i] === i) break;
    }
    const path = [];
    let from = start;
    while (reverse.length) {
      const i = reverse.findIndex(p => clear(from, p));
      if (i < 0) return [];
      from = reverse[i];
      path.push(from);
      reverse.length = i;
    }
    return path;
  }
  return { clear, nearest, route };
}
