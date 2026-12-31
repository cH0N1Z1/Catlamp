// Half of the cat's visible body width (body is ~0.9 units wide; only the
// thin tail tip reaches further), so the cat walks right up to furniture edges.
export const CAT_RADIUS = 0.45;
const bounds = { left: -5.15, right: 5.25, back: -4.3, front: 4.3 };
const step = 0.15;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function intersects(a, b, ob) {
  const dx = b.x - a.x, dz = b.z - a.z;
  if (ob.type === 'circle') {
    const dot = (ob.x - a.x) * dx + (ob.z - a.z) * dz;
    const t = clamp(dot / (dx * dx + dz * dz || 1), 0, 1);
    return Math.hypot(a.x + dx * t - ob.x, a.z + dz * t - ob.z) <= ob.r + CAT_RADIUS;
  }
  // Slab test on the expanded rectangle, including both endpoints.
  let enter = 0, leave = 1;
  for (const axis of ['x', 'z']) {
    const extent = ob['h' + axis] + CAT_RADIUS;
    const offset = ob[axis] - a[axis], d = b[axis] - a[axis];
    if (!d) {
      if (Math.abs(offset) > extent) return false;
    } else {
      const t1 = (offset - extent) / d, t2 = (offset + extent) / d;
      enter = Math.max(enter, Math.min(t1, t2));
      leave = Math.min(leave, Math.max(t1, t2));
      if (leave < enter) return false;
    }
  }
  return true;
}

export function createNavigation(obstacles) {
  const inside = p => p.x >= bounds.left && p.x <= bounds.right && p.z >= bounds.back && p.z <= bounds.front;
  const clear = (a, b = a) => inside(a) && inside(b) && !obstacles.some(ob => intersects(a, b, ob));
  const nodes = [];
  const grid = [];
  for (let i = 0; bounds.left + i * step <= bounds.right; i++) {
    grid[i] = [];
    for (let j = 0; bounds.back + j * step <= bounds.front; j++) {
      const p = { x: bounds.left + i * step, z: bounds.back + j * step };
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
