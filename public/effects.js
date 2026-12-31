/* ------------------------------------------------------------------ */
/*  Pixel room effects: floating music notes from the record player    */
/*  and drifting Zzz above a sleeping cat. Pure canvas pixel sprites.  */
/* ------------------------------------------------------------------ */

import * as THREE from './vendor/three.module.js';

const CELLS = 18; // sampling grid for turning a symbol into chunky pixels
const PX = 2;      // canvas pixels per cell

const NOTE_CHARS = ['♪', '♫', '♬', '♩', '♭', '♯'];
const NOTE_COLORS = ['#fff1cf', '#a5d98c', '#f6b1ab', '#ffd36e', '#a8d4ff', '#d7c2ff'];
const ZZZ_COLORS = ['#fff8e8', '#fff1cf', '#ffffff'];
const INK = '#5b463e';

const texCache = new Map();

/** Turn a unicode symbol into a crisp pixel-art texture with a 1px ink outline. */
function pixelTexture(char, fill, outline = INK) {
  const key = `${char}|${fill}|${outline}`;
  if (texCache.has(key)) return texCache.get(key);
  const grid = document.createElement('canvas');
  grid.width = grid.height = CELLS;
  const g = grid.getContext('2d', { willReadFrequently: true });
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.font = `bold ${Math.floor(CELLS * 0.9)}px "Segoe UI Symbol","Apple Symbols","Noto Sans Symbols 2","Segoe UI Emoji",system-ui,sans-serif`;
  g.fillText(char, CELLS / 2, CELLS / 2 + 1);
  let data;
  try { data = g.getImageData(0, 0, CELLS, CELLS).data; }
  catch (_) { data = null; }
  const on = (x, y) => !!data && x >= 0 && y >= 0 && x < CELLS && y < CELLS
    && data[(y * CELLS + x) * 4 + 3] > 105;

  const size = (CELLS + 2) * PX;
  const out = document.createElement('canvas');
  out.width = out.height = size;
  const ctx = out.getContext('2d');
  const paint = (color, ox, oy) => {
    ctx.fillStyle = color;
    for (let y = 0; y < CELLS; y++) {
      for (let x = 0; x < CELLS; x++) {
        if (!on(x, y)) continue;
        ctx.fillRect((x + 1) * PX + ox, (y + 1) * PX + oy, PX, PX);
      }
    }
  };
  for (const [ox, oy] of [[-PX, 0], [PX, 0], [0, -PX], [0, PX], [-PX, -PX], [PX, -PX], [-PX, PX], [PX, PX]]) {
    paint(outline, ox, oy);
  }
  paint(fill, 0, 0);

  const tex = new THREE.CanvasTexture(out);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, tex);
  return tex;
}

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export function createRoomEffects(scene) {
  const particles = [];
  let noteTimer = 0;
  let zzzTimer = 0;
  let spawnedNotes = 0;
  let spawnedZzz = 0;

  function spawnNote(anchor) {
    const tex = pixelTexture(pick(NOTE_CHARS), pick(NOTE_COLORS));
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    const sprite = new THREE.Sprite(mat);
    sprite.renderOrder = 6;
    scene.add(sprite);
    const size = pick([0.26, 0.32, 0.38, 0.46, 0.56, 0.68]);
    const p = {
      kind: 'note', sprite, mat,
      x: anchor.x + rnd(-0.28, 0.28), y: anchor.y + rnd(0.0, 0.22), z: anchor.z + rnd(-0.16, 0.24),
      vx: rnd(-0.18, 0.18), vy: rnd(0.42, 0.78), vz: rnd(-0.05, 0.05),
      sway: rnd(0.08, 0.22), freq: rnd(1.4, 2.6), phase: rnd(0, Math.PI * 2),
      age: 0, life: rnd(2.2, 3.8), size, grow: pick([0.85, 1, 1, 1.15]),
      rot: rnd(-0.3, 0.3),
    };
    sprite.scale.setScalar(size);
    particles.push(p);
    spawnedNotes += 1;
  }

  function spawnZzz(cat) {
    const big = Math.random() < 0.45;
    const char = big ? 'Z' : 'z';
    const tex = pixelTexture(char, pick(ZZZ_COLORS));
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    const sprite = new THREE.Sprite(mat);
    sprite.renderOrder = 7;
    scene.add(sprite);
    const size = big ? rnd(0.24, 0.34) : rnd(0.12, 0.19);
    const dir = cat.facingLeft ? -1 : 1;
    const p = {
      kind: 'zzz', sprite, mat,
      x: cat.x + dir * rnd(0.05, 0.2) * cat.scale, y: cat.y + rnd(0.5, 0.62) * cat.scale, z: cat.z + 0.02,
      vx: dir * rnd(0.1, 0.26), vy: rnd(0.2, 0.36), vz: 0,
      sway: rnd(0.05, 0.12), freq: rnd(1.2, 2.0), phase: rnd(0, Math.PI * 2),
      age: 0, life: rnd(2.0, 2.9), size, grow: 1.55,
    };
    sprite.scale.setScalar(size);
    particles.push(p);
    spawnedZzz += 1;
  }

  function removeAt(i) {
    const p = particles[i];
    scene.remove(p.sprite);
    p.mat.dispose();
    particles.splice(i, 1);
  }

  /**
   * ctx = { notes: {x,y,z,active}|null, cat: {x,y,z,scale,visible,pose,facingLeft}|null }
   * Returns true while anything is still animating (caller keeps rendering).
   */
  function update(time, dt, ctx) {
    let active = false;
    const step = Math.min(0.06, Math.max(0, dt));

    // --- emit ---
    const notes = ctx && ctx.notes;
    if (notes && notes.active) {
      active = true;
      noteTimer -= step;
      while (noteTimer <= 0) {
        spawnNote(notes);
        if (Math.random() < 0.22) spawnNote(notes);
        noteTimer += rnd(0.24, 0.42);
      }
    } else {
      noteTimer = Math.min(noteTimer, 0.12);
    }
    const cat = ctx && ctx.cat;
    if (cat && cat.visible && cat.pose === 'sleep') {
      active = true;
      zzzTimer -= step;
      while (zzzTimer <= 0) {
        spawnZzz(cat);
        zzzTimer += rnd(0.72, 1.15);
      }
    } else {
      zzzTimer = 0;
    }

    // --- animate ---
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += step;
      if (p.age >= p.life) { removeAt(i); continue; }
      active = true;
      const t = p.age / p.life;
      const px = p.x + p.vx * p.age + Math.sin(p.age * p.freq + p.phase) * p.sway;
      const py = p.y + p.vy * p.age + Math.sin(p.age * p.freq * 0.5 + p.phase) * 0.04;
      p.sprite.position.set(px, py, p.z + p.vz * p.age);
      const pop = Math.min(1, p.age / 0.16);
      const fade = t > 0.68 ? Math.max(0, 1 - (t - 0.68) / 0.32) : 1;
      p.mat.opacity = Math.min(1, pop) * fade * 0.96;
      const grow = 1 + (p.grow - 1) * Math.min(1, t * 1.6);
      p.sprite.scale.setScalar(p.size * pop * grow);
      if (p.kind === 'note') p.sprite.material.rotation = Math.sin(p.age * 1.6 + p.phase) * 0.22 + p.rot;
    }
    return active;
  }

  return {
    update,
    debug() {
      let notes = 0, zzz = 0;
      for (const p of particles) (p.kind === 'note' ? notes++ : zzz++);
      return { notes, zzz, spawnedNotes, spawnedZzz };
    },
    reset() {
      while (particles.length) removeAt(particles.length - 1);
    },
    dispose() {
      while (particles.length) removeAt(particles.length - 1);
    },
  };
}
