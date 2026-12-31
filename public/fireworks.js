/* ------------------------------------------------------------------ */
/*  Pixel fireworks in the empty sky around the room.                   */
/*  A low-resolution canvas overlay (scaled with pixelated rendering)   */
/*  draws chunky pixel bursts inside the free sky bands around the      */
/*  diorama — never over the room or the HUD. Bursts come in several    */
/*  shapes (burst / ring / double / willow / heart / paw / year digits).*/
/*  Manual launches are broadcast to the room so everyone watches the   */
/*  same sky; during New Year a gentle ambient show runs locally.       */
/* ------------------------------------------------------------------ */

const TAU = Math.PI * 2;
const PIXEL = 3; // CSS pixels per firework "art pixel"
const YEAR = new Date().getFullYear();

export const FIREWORK_KINDS = ["burst", "ring", "double", "willow", "heart", "paw", "digits"];

const COLORS = {
  cream: "#fff1cf",
  gold: "#ffd166",
  amber: "#ffb347",
  lime: "#b9e86f",
  mint: "#8fe3c0",
  pink: "#ff9db5",
  coral: "#ff7a6b",
  sky: "#7fd3f7",
  lavender: "#c9a7ff",
  white: "#fffdf2",
};

const PALETTE = [
  COLORS.gold, COLORS.pink, COLORS.sky, COLORS.lime,
  COLORS.lavender, COLORS.coral, COLORS.amber, COLORS.cream,
];

/* Half-extent factors (multiplied by burst radius) used for placement. */
const EXTENTS = {
  burst: [1.06, 1.06],
  ring: [1.06, 1.06],
  double: [1.06, 1.06],
  willow: [1.0, 1.22],
  heart: [1.06, 1.0],
  paw: [0.98, 0.92],
  digits: [1.78, 0.62],
};

/* 5x7 pixel digits so the year firework stays crisp. */
const DIGITS = {
  "0": [".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."],
  "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
  "2": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
  "3": ["####.", "....#", "....#", ".###.", "....#", "....#", "####."],
  "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  "6": [".###.", "#....", "#....", "####.", "#...#", "#...#", ".###."],
  "7": ["#####", "....#", "...#.", "..#..", ".#...", ".#...", ".#..."],
  "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  "9": [".###.", "#...#", "#...#", ".####", "....#", "....#", ".###."],
};

/* Small deterministic RNG so a shared seed draws the same firework. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (rng, list) => list[Math.floor(rng() * list.length) % list.length];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** True during New Year's Eve night and New Year's Day. */
export function isCelebration(date = new Date()) {
  const m = date.getMonth(), d = date.getDate(), h = date.getHours();
  return (m === 11 && d === 31 && h >= 20) || (m === 0 && d === 1);
}

export function setupFireworks({ getRoomHull, broadcast } = {}) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");

  const canvas = document.createElement("canvas");
  canvas.id = "fx-canvas";
  canvas.setAttribute("aria-hidden", "true");
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");

  let W = innerWidth, H = innerHeight;
  let cols = 1, rows = 1;
  let particles = [];
  let flashes = [];
  let raf = 0, lastT = 0;
  let launched = 0, remoteCount = 0, autoCount = 0;
  let lastKind = "";
  let autoEnabled = isCelebration() && !reduced.matches;
  let autoTimer = 0, autoStarted = false, autoStep = 0;

  function resize() {
    W = Math.max(200, innerWidth);
    H = Math.max(200, innerHeight);
    cols = Math.ceil(W / PIXEL);
    rows = Math.ceil(H / PIXEL);
    canvas.width = cols;
    canvas.height = rows;
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    ctx.imageSmoothingEnabled = false;
    // Particle coordinates are art pixels; a resize invalidates them.
    particles = [];
    flashes = [];
    if (!raf) ctx.clearRect(0, 0, cols, rows);
  }
  resize();
  window.addEventListener("resize", resize);

  const toArt = (v) => v / PIXEL;

  function collectBlocked() {
    const list = [];
    const nodes = document.querySelectorAll(
      ".study-tools .clock-bar,.study-tools .actions,.pet-bar,.palettes,.sheet:not([hidden]),#editor:not([hidden])",
    );
    for (const node of nodes) {
      const r = node.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        list.push({ x0: r.left - 8, y0: r.top - 8, x1: r.right + 8, y1: r.bottom + 8 });
      }
    }
    return list;
  }

  /* --- sky clearance against the room silhouette ------------------- */
  function insidePoly(x, y, poly) {
    let sign = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const cross = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
      if (Math.abs(cross) < 1e-6) continue;
      const s = cross > 0 ? 1 : -1;
      if (!sign) sign = s;
      else if (s !== sign) return false;
    }
    return true;
  }

  function distToSegment(px, py, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const len2 = dx * dx + dy * dy || 1;
    let t = ((px - a.x) * dx + (py - a.y) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
  }

  function clearOfHull(x, y, hull, margin) {
    if (!hull || hull.length < 3) return true;
    if (insidePoly(x, y, hull)) return false;
    for (let i = 0; i < hull.length; i++) {
      const a = hull[i], b = hull[(i + 1) % hull.length];
      if (distToSegment(x, y, a, b) < margin) return false;
    }
    return true;
  }

  /* An ellipse (burst footprint) must sit fully in clear sky. */
  function ellipseClear(cx, cy, hw, hh, hull, blocked, margin = 5) {
    if (cx - hw < 4 || cy - hh < 4 || cx + hw > W - 4 || cy + hh > H - 4) return false;
    for (const r of blocked) {
      if (cx + hw > r.x0 && cx - hw < r.x1 && cy + hh > r.y0 && cy - hh < r.y1) return false;
    }
    if (hull && hull.length >= 3) {
      const steps = 12;
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * TAU;
        const px = cx + Math.cos(a) * hw;
        const py = cy + Math.sin(a) * hh;
        if (!clearOfHull(px, py, hull, margin)) return false;
      }
      if (!clearOfHull(cx, cy, hull, margin)) return false;
    }
    return true;
  }

  /* Pick a sky spot with a radius that keeps the whole burst in clear sky. */
  function pickSpot(kind, rng) {
    const [ax, ay] = EXTENTS[kind] || EXTENTS.burst;
    const hull = getRoomHull?.() || null;
    const blocked = collectBlocked();
    const baseR = Math.min(W, H) * 0.105;
    for (let pass = 0; pass < 5; pass++) {
      const shrink = 1 - pass * 0.15;
      for (let i = 0; i < 160; i++) {
        const R = Math.min(baseR * (0.82 + rng() * 0.34), 132) * shrink;
        if (R < 18) continue;
        const hw = R * ax, hh = R * ay;
        if (hw * 2 > W - 12 || hh * 2 > H - 12) continue;
        const cx = 4 + hw + rng() * (W - 8 - hw * 2);
        const cy = 4 + hh + rng() * (H - 8 - hh * 2);
        if (ellipseClear(cx, cy, hw, hh, hull, blocked)) return { x: cx, y: cy, R };
      }
    }
    return null;
  }

  function add(p) {
    particles.push(p);
  }

  function addFlash(x, y, life, color, big = 1) {
    flashes.push({ x, y, life, maxLife: life, color, big });
  }

  function sparkBurst(cx, cy, R, rng, kind) {
    const main = pick(rng, PALETTE);
    let accent = pick(rng, PALETTE);
    if (accent === main) accent = COLORS.cream;
    addFlash(cx, cy, 0.16, COLORS.cream, R > 60 ? 1.3 : 1);

    const push = (x, y, vx, vy, opt = {}) => add({
      x, y, vx, vy,
      life: opt.life ?? 1.3, maxLife: opt.life ?? 1.3,
      fade: opt.fade ?? 0.55,
      color: opt.color ?? main,
      size: opt.size ?? 1,
      drag: opt.drag ?? 1.5,
      grav: opt.grav ?? 7,
      twinkle: !!opt.twinkle,
      phase: rng() * TAU,
    });

    if (kind === "ring") {
      const n = clamp(Math.round(R * 1.55), 26, 62);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + (rng() - 0.5) * 0.06;
        const v = R * 1.74 * (0.96 + rng() * 0.08);
        push(cx, cy, Math.cos(a) * v, Math.sin(a) * v, {
          color: i % 4 === 0 ? accent : main,
          size: i % 5 === 0 ? 2 : 1,
          life: 1.25 + rng() * 0.5,
          twinkle: i % 3 === 0,
        });
      }
      const m = clamp(Math.round(R * 0.55), 10, 26);
      for (let i = 0; i < m; i++) {
        const a = (i / m) * TAU;
        const v = R * 0.82 * (0.95 + rng() * 0.1);
        push(cx, cy, Math.cos(a) * v, Math.sin(a) * v, { color: accent, life: 1.0 + rng() * 0.4, twinkle: true });
      }
      return;
    }

    if (kind === "double") {
      const n = clamp(Math.round(R * 1.15), 22, 48);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + rng() * 0.05;
        const v = R * 1.76 * (0.95 + rng() * 0.09);
        push(cx, cy, Math.cos(a) * v, Math.sin(a) * v, { color: main, size: i % 4 === 0 ? 2 : 1, life: 1.3 + rng() * 0.45 });
      }
      const m = clamp(Math.round(R * 1.1), 16, 40);
      for (let i = 0; i < m; i++) {
        const a = rng() * TAU;
        const v = R * (0.3 + rng() * 0.68);
        push(cx, cy, Math.cos(a) * v, Math.sin(a) * v, { color: accent, life: 1.0 + rng() * 0.5, twinkle: i % 3 === 0 });
      }
      return;
    }

    if (kind === "willow") {
      const n = clamp(Math.round(R * 1.5), 24, 54);
      const golds = [COLORS.gold, COLORS.cream, COLORS.amber];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + (rng() - 0.5) * 0.12;
        const v = R * (0.45 + rng() * 0.72);
        push(cx, cy, Math.cos(a) * v, Math.sin(a) * v, {
          color: pick(rng, golds), life: 2.0 + rng() * 0.8, fade: 0.95,
          drag: 1.15, grav: 17, size: i % 4 === 0 ? 2 : 1,
        });
      }
      return;
    }

    if (kind === "heart") {
      const n = clamp(Math.round(R * 1.5), 34, 64);
      const cols = [COLORS.pink, COLORS.coral, COLORS.pink, COLORS.cream];
      for (let i = 0; i < n; i++) {
        const t = (i / n) * TAU;
        const hx = (16 * Math.pow(Math.sin(t), 3)) / 17;
        const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17;
        const ox = hx * R * 1.03, oy = hy * R * 1.03;
        push(cx + ox, cy + oy, ox * 0.16, oy * 0.16 - 1, {
          color: i % 4 === 3 ? COLORS.cream : (i % 2 ? COLORS.pink : COLORS.coral),
          life: 1.55 + rng() * 0.45, fade: 0.6, drag: 0.8, grav: 3.2,
          size: i % 5 === 0 ? 2 : 1, twinkle: i % 4 === 0,
        });
      }
      for (let i = 0; i < 14; i++) {
        const a = rng() * TAU, d = rng() * R * 0.45;
        push(cx + Math.cos(a) * d, cy + Math.sin(a) * d, Math.cos(a) * 5, Math.sin(a) * 5 - 2, {
          color: COLORS.cream, life: 0.9 + rng() * 0.4, size: 1, twinkle: true, grav: 2.5,
        });
      }
      return;
    }

    if (kind === "paw") {
      // Cat paw: one big pad + four toes drawn as a grid of chunky pixels.
      const step = Math.max(1.7, R / 8.2);
      const pad = { cx: 0, cy: 0.24 * R, rx: 0.42 * R, ry: 0.34 * R };
      const toes = [
        { cx: -0.54 * R, cy: -0.2 * R, rx: 0.17 * R, ry: 0.19 * R },
        { cx: -0.2 * R, cy: -0.47 * R, rx: 0.18 * R, ry: 0.2 * R },
        { cx: 0.2 * R, cy: -0.47 * R, rx: 0.18 * R, ry: 0.2 * R },
        { cx: 0.54 * R, cy: -0.2 * R, rx: 0.17 * R, ry: 0.19 * R },
      ];
      const size = Math.max(1, Math.round(step * 0.78));
      for (let gy = -0.78 * R; gy <= 0.66 * R; gy += step) {
        for (let gx = -0.78 * R; gx <= 0.78 * R; gx += step) {
          let inPad = ((gx - pad.cx) / pad.rx) ** 2 + ((gy - pad.cy) / pad.ry) ** 2 <= 1;
          let inToe = false;
          for (const toe of toes) {
            if (((gx - toe.cx) / toe.rx) ** 2 + ((gy - toe.cy) / toe.ry) ** 2 <= 1) { inToe = true; break; }
          }
          if (!inPad && !inToe) continue;
          const mainColor = inPad ? (rng() < 0.25 ? COLORS.white : COLORS.lime) : (rng() < 0.3 ? COLORS.mint : COLORS.lime);
          push(cx + gx, cy + gy, gx * 0.1, gy * 0.1 - 0.6, {
            color: mainColor, life: 1.5 + rng() * 0.45, fade: 0.6, drag: 0.9, grav: 3,
            size, twinkle: rng() < 0.15,
          });
        }
      }
      for (let i = 0; i < 10; i++) {
        const a = rng() * TAU, d = R * (0.65 + rng() * 0.3);
        push(cx + Math.cos(a) * d, cy + Math.sin(a) * d, Math.cos(a) * 14, Math.sin(a) * 14, {
          color: COLORS.gold, life: 0.7 + rng() * 0.5, size: 1, twinkle: true,
        });
      }
      return;
    }

    if (kind === "digits") {
      const text = String(YEAR);
      const gap = 1;
      const width = text.length * 5 + (text.length - 1) * gap;
      const unit = Math.max(1, Math.round(R * 0.148));
      const size = Math.max(1, Math.floor(unit * 0.8));
      const x0 = cx - (width * unit) / 2 + unit / 2;
      const y0 = cy - (7 * unit) / 2 + unit / 2;
      let col = 0;
      for (const ch of text) {
        const glyph = DIGITS[ch] || DIGITS["0"];
        for (let r = 0; r < 7; r++) {
          for (let c = 0; c < 5; c++) {
            if (glyph[r][c] !== "#") continue;
            const px = x0 + (col + c) * unit;
            const py = y0 + r * unit;
            push(px, py, (px - cx) * 0.12, (py - cy) * 0.12 - 0.5, {
              color: (r === 3 || rng() < 0.14) ? COLORS.pink : (rng() < 0.25 ? COLORS.cream : COLORS.gold),
              life: 1.7 + rng() * 0.55, fade: 0.75, drag: 0.7, grav: 3.4,
              size, twinkle: rng() < 0.18,
            });
          }
        }
        col += 5 + gap;
      }
      for (let i = 0; i < 18; i++) {
        const a = rng() * TAU, d = R * (0.8 + rng() * 0.45);
        push(cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.5, Math.cos(a) * 16, Math.sin(a) * 10, {
          color: pick(rng, [COLORS.cream, COLORS.pink, COLORS.gold]), life: 0.8 + rng() * 0.6,
          size: 1, twinkle: true,
        });
      }
      return;
    }

    // Classic chrysanthemum burst.
    const n = clamp(Math.round(R * 1.9), 28, 76);
    for (let i = 0; i < n; i++) {
      const a = rng() * TAU;
      const v = R * (0.32 + Math.pow(rng(), 0.58) * 1.42);
      push(cx, cy, Math.cos(a) * v, Math.sin(a) * v, {
        color: rng() < 0.24 ? accent : main,
        size: rng() < 0.22 ? 2 : 1,
        life: 1.15 + rng() * 0.65,
        grav: 6.5 + rng() * 5,
        twinkle: rng() < 0.35,
      });
    }
    for (let i = 0; i < 10; i++) {
      const a = rng() * TAU, v = R * (0.08 + rng() * 0.3);
      push(cx, cy, Math.cos(a) * v, Math.sin(a) * v, {
        color: COLORS.white, size: 1, life: 0.75 + rng() * 0.35, grav: 3, drag: 1.8, twinkle: true,
      });
    }
  }

  function spawnAt(xCss, yCss, Rcss, kind, seed) {
    const rng = mulberry32(seed);
    const cx = toArt(xCss), cy = toArt(yCss), R = toArt(Rcss);
    sparkBurst(cx, cy, R, rng, kind);
  }

  function randomKind(rng, allowDigits = true) {
    const pool = allowDigits
      ? ["burst", "burst", "burst", "ring", "ring", "double", "willow", "heart", "paw", "digits"]
      : ["burst", "burst", "burst", "ring", "ring", "double", "willow", "heart", "paw"];
    return pick(rng, pool);
  }

  function launchResolved(xCss, yCss, kind, seed, { sync = false, remote = false } = {}) {
    const rng = mulberry32(seed ^ 0x9e3779b9);
    const [ax, ay] = EXTENTS[kind] || EXTENTS.burst;
    const blocked = collectBlocked();
    const hull = getRoomHull?.() || null;
    const baseR = Math.min(W, H) * 0.105;
    let spot = null;
    if (Number.isFinite(xCss) && Number.isFinite(yCss)) {
      for (const scale of [1, 0.8, 0.62, 0.45]) {
        const R = Math.min(baseR, 132) * scale * (0.9 + rng() * 0.2);
        const hw = R * ax, hh = R * ay;
        const cx = clamp(xCss, 4 + hw, W - 4 - hw), cy = clamp(yCss, 4 + hh, H - 4 - hh);
        if (R >= 16 && ellipseClear(cx, cy, hw, hh, hull, blocked)) {
          spot = { x: cx, y: cy, R };
          break;
        }
      }
    }
    if (!spot) spot = pickSpot(kind, rng);
    if (!spot) return null;
    spawnAt(spot.x, spot.y, spot.R, kind, seed);
    launched++;
    lastKind = kind;
    if (remote) remoteCount++;
    ensureLoop();
    if (sync && broadcast) {
      broadcast({
        kind, seed,
        x: Math.round((spot.x / W) * 1000) / 1000,
        y: Math.round((spot.y / H) * 1000) / 1000,
      });
    }
    return { kind, seed, x: spot.x / W, y: spot.y / H };
  }

  /* --- frame loop -------------------------------------------------- */
  function tick(now) {
    raf = 0;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
    lastT = now;
    const time = now / 1000;
    for (const p of particles) {
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp;
      p.vy = p.vy * damp + p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
    }
    if (particles.length && particles.some((p) => p.life <= 0)) {
      particles = particles.filter((p) => p.life > 0);
    }
    for (const f of flashes) f.life -= dt;
    if (flashes.length) flashes = flashes.filter((f) => f.life > 0);

    ctx.clearRect(0, 0, cols, rows);

    for (const f of flashes) {
      const a = clamp(f.life / f.maxLife, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = f.color;
      const s = Math.round((f.big || 1) * 3);
      ctx.fillRect(Math.round(f.x) - s, Math.round(f.y) - 1, s * 2 + 1, 3);
      ctx.fillRect(Math.round(f.x) - 1, Math.round(f.y) - s, 3, s * 2 + 1);
      ctx.fillRect(Math.round(f.x) - 2, Math.round(f.y) - 2, 5, 5);
    }

    for (const p of particles) {
      let alpha = p.life < p.fade ? p.life / p.fade : 1;
      if (p.twinkle) alpha *= 0.62 + 0.38 * Math.sin(time * 34 + p.phase);
      if (alpha <= 0.02) continue;
      const color = p.color;
      ctx.fillStyle = color;
      // Short pixel trail opposite to velocity.
      ctx.globalAlpha = alpha * 0.28;
      ctx.fillRect(Math.round(p.x - p.vx * 0.02), Math.round(p.y - p.vy * 0.02), 1, 1);
      ctx.globalAlpha = alpha * 0.16;
      ctx.fillRect(Math.round(p.x - p.vx * 0.045), Math.round(p.y - p.vy * 0.045), 1, 1);
      ctx.globalAlpha = alpha;
      const s = p.size || 1;
      ctx.fillRect(Math.round(p.x - (s - 1) / 2), Math.round(p.y - (s - 1) / 2), s, s);
    }
    ctx.globalAlpha = 1;

    if (particles.length || flashes.length) {
      raf = requestAnimationFrame(tick);
    } else {
      ctx.clearRect(0, 0, cols, rows);
    }
  }

  function ensureLoop() {
    if (raf) return;
    lastT = performance.now();
    raf = requestAnimationFrame(tick);
  }

  /* --- public launches --------------------------------------------- */
  function launchAt(cssX, cssY, opts = {}) {
    const rng = mulberry32((Date.now() ^ (Math.random() * 0xffffffff)) >>> 0);
    const kind = FIREWORK_KINDS.includes(opts.kind) ? opts.kind : randomKind(rng);
    const seed = (opts.seed ?? Math.floor(Math.random() * 0xffffffff)) >>> 0;
    return launchResolved(cssX, cssY, kind, seed, { sync: opts.sync !== false });
  }

  function launchRandom(kind, opts = {}) {
    const rng = mulberry32((Date.now() ^ (Math.random() * 0xffffffff)) >>> 0);
    const chosen = FIREWORK_KINDS.includes(kind) ? kind : randomKind(rng);
    const seed = (opts.seed ?? Math.floor(Math.random() * 0xffffffff)) >>> 0;
    return launchResolved(NaN, NaN, chosen, seed, { sync: opts.sync !== false });
  }

  function launchRemote(data) {
    if (!data) return null;
    const kind = FIREWORK_KINDS.includes(data.kind) ? data.kind : "burst";
    const seed = Number.isFinite(Number(data.seed)) ? (Number(data.seed) >>> 0) : Math.floor(Math.random() * 0xffffffff);
    const x = Number.isFinite(data.x) ? Number(data.x) * W : NaN;
    const y = Number.isFinite(data.y) ? Number(data.y) * H : NaN;
    return launchResolved(x, y, kind, seed, { sync: false, remote: true });
  }

  function trigger(kind) {
    return launchRandom(kind, { sync: true });
  }

  /* --- ambient New Year show (local, not broadcast) ---------------- */
  function armAuto(delay) {
    clearTimeout(autoTimer);
    autoTimer = setTimeout(autoTick, delay);
  }

  function autoTick() {
    if (!autoEnabled || reduced.matches) return;
    if (!document.hidden) {
      const rng = mulberry32((Date.now() ^ (Math.random() * 0xffffffff)) >>> 0);
      autoStep++;
      if (!autoStarted) {
        autoStarted = true;
        // Opening volley: the new year digits plus a ring and a burst.
        launchResolved(NaN, NaN, "digits", (Math.random() * 0xffffffff) >>> 0, { sync: false });
        autoCount++;
        setTimeout(() => { if (autoEnabled) { launchRandom("ring", { sync: false }); autoCount++; } }, 360);
        setTimeout(() => { if (autoEnabled) { launchRandom("burst", { sync: false }); autoCount++; } }, 760);
      } else if (autoStep % 7 === 0) {
        const kind = pick(rng, ["digits", "paw", "heart"]);
        if (launchRandom(kind, { sync: false })) autoCount++;
      } else {
        if (launchRandom(undefined, { sync: false })) autoCount++;
        if (rng() < 0.28) {
          const second = pick(rng, ["burst", "ring", "heart", "willow"]);
          setTimeout(() => {
            if (autoEnabled) { if (launchRandom(second, { sync: false })) autoCount++; }
          }, 280 + rng() * 260);
        }
      }
    }
    armAuto(2800 + Math.random() * 2600);
  }

  if (autoEnabled) armAuto(800);

  function setAuto(on) {
    autoEnabled = !!on && !reduced.matches;
    clearTimeout(autoTimer);
    if (autoEnabled) {
      autoStarted = false;
      armAuto(600);
    }
  }

  function dispose() {
    clearTimeout(autoTimer);
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    window.removeEventListener("resize", resize);
    canvas.remove();
  }

  return {
    launchAt,
    launchRandom,
    launchRemote,
    launchLocal(kind) { return launchRandom(kind, { sync: false }); },
    trigger,
    setAuto,
    dispose,
    resize,
    get state() {
      return {
        active: particles.length,
        launched,
        remote: remoteCount,
        auto: autoEnabled,
        autoCount,
        lastKind,
      };
    },
  };
}
