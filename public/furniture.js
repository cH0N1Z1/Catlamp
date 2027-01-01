import * as THREE from './vendor/three.module.js';

import { FURNITURE_LAYOUT, FURNITURE_FOOTPRINTS, FURNITURE_SURFACES, FURNITURE_TOP_AREAS } from './layouts.mjs';
import { addModel, disposeModel } from './models.js';

/* ------------------------------------------------------------------ */
/*  small pixel-texture helpers (furniture renders its own textures)   */
/* ------------------------------------------------------------------ */

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function pxRect(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function pxDisc(ctx, cx, cy, r, color) {
  ctx.fillStyle = color;
  const r2 = r * r;
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      if (dx * dx + dy * dy <= r2) ctx.fillRect(x, y, 1, 1);
    }
  }
}

function pxRoundRect(ctx, x, y, w, h, r, color) {
  ctx.fillStyle = color;
  for (let yy = 0; yy < h; yy++) {
    const edge = yy < r ? yy : (yy >= h - r ? h - 1 - yy : r);
    const inset = edge < r ? Math.round(r - Math.sqrt(r * r - (r - edge) * (r - edge))) : 0;
    ctx.fillRect(x + inset, y + yy, w - inset * 2, 1);
  }
}

function drawHeart(ctx, ox, oy, scale, color) {
  const rows = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'];
  rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (ch === '#') pxRect(ctx, ox + x * scale, oy + y * scale, scale, scale, color);
    });
  });
}

function drawRugTexture(ctx, w, h, theme) {
  pxRoundRect(ctx, 0, 0, w, h, 17, theme.rugA);
  pxRoundRect(ctx, 5, 5, w - 10, h - 10, 13, theme.rugB);
  pxRoundRect(ctx, 11, 11, w - 22, h - 22, 9, theme.rugC);
  drawHeart(ctx, Math.floor((w - 18) / 2), Math.floor((h - 16) / 2), 2, theme.rugDot);
  [[20, 20], [w - 23, 20], [20, h - 21], [w - 23, h - 21]].forEach(([x, y]) => {
    pxRect(ctx, x, y, 3, 3, theme.rugDot);
    pxRect(ctx, x - 1, y + 1, 5, 1, theme.rugDot);
  });
}

function drawPawTexture(ctx) {
  const ink = '#8A5F3C';
  pxDisc(ctx, 12, 15, 4.2, ink);
  pxDisc(ctx, 6, 9, 2.2, ink);
  pxDisc(ctx, 11, 6.5, 2.2, ink);
  pxDisc(ctx, 16, 7.5, 2.1, ink);
  pxDisc(ctx, 20, 11, 2.0, ink);
}

/* ------------------------------------------------------------------ */
/*  builders                                                           */
/* ------------------------------------------------------------------ */

export function buildFurniture(scene, theme, layout = FURNITURE_LAYOUT, windowTex = null) {
  const M = (color, opts = {}) => new THREE.MeshStandardMaterial({
    color, roughness: 0.96, metalness: 0, ...opts,
  });

  const mats = {
    wood: M(theme.wood),
    woodDark: M(theme.woodDark),
    trim: M(theme.trim),
    trimDark: M(theme.trimDark),
    desk: M(theme.desk),
    blanket: M(theme.blanket),
    blanketFold: M(theme.blanketFold),
    pillow: M(theme.pillow, { roughness: 0.88 }),
    stool: M(theme.stool),
    cushion: M(theme.cushion),
    accent: M(theme.accent),
    plant: M('#7FB58F', { flatShading: true }),
    plantLight: M('#9BCBA4', { flatShading: true }),
    plantDark: M('#6CA383', { flatShading: true }),
    pot: M('#D2A07F'),
    soil: M('#7A5C48'),
    dark: M('#4A3B33'),
    paper: M('#FFFDF7', { roughness: 0.9 }),
    cardboard: M('#C99A62'),
    cardboardLight: M('#D8AA74'),
    cardboardDark: M('#B98A58'),
    mug: M(theme.curtain),
    bookBlue: M('#B7C7ED'),
    bookCoral: M('#F4BFB0'),
    bookCream: M('#FFF1D2'),
    lampShade: M(theme.lamp, {
      emissive: theme.lampGlow, emissiveIntensity: 0.55, roughness: 0.8, flatShading: true,
    }),
    bookA: M('#E7A79E'),
    bookB: M('#A9C7B8'),
    bookC: M('#F2D296'),
    bookD: M('#B4BEE6'),
    bookE: M('#FFF4DF'),
    bookF: M('#D8A9C4'),
    bookG: M('#C9916F'),
    brass: M('#D9B26A', { roughness: 0.7 }),
    lens: M('#7FA9C8', { roughness: 0.35 }),
  };

  const root = new THREE.Group();
  root.name = 'furnitureRoot';
  scene.add(root);
  const registry = new Map();
  const boxRigs = [];
  const lampRigs = [];
  const playerRigs = [];
  const screenRigs = [];


  const add = (mesh, parent, opt = {}) => {
    mesh.castShadow = opt.cast !== false;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const box = (parent, w, h, d, material, x, y, z, opt = {}) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    if (opt.rx) mesh.rotation.x = opt.rx;
    if (opt.ry) mesh.rotation.y = opt.ry;
    if (opt.rz) mesh.rotation.z = opt.rz;
    return add(mesh, parent, opt);
  };
  const cyl = (parent, rt, rb, h, seg, material, x, y, z, opt = {}) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
    mesh.position.set(x, y, z);
    if (opt.rx) mesh.rotation.x = opt.rx;
    if (opt.ry) mesh.rotation.y = opt.ry;
    if (opt.rz) mesh.rotation.z = opt.rz;
    return add(mesh, parent, opt);
  };
  const ball = (parent, r, ws, hs, material, x, y, z, opt = {}) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, ws, hs), material);
    mesh.position.set(x, y, z);
    return add(mesh, parent, opt);
  };
  const plane = (parent, w, h, material, x, y, z, opt = {}) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    mesh.position.set(x, y, z);
    if (opt.rx) mesh.rotation.x = opt.rx;
    if (opt.ry) mesh.rotation.y = opt.ry;
    if (opt.rz) mesh.rotation.z = opt.rz;
    return add(mesh, parent, opt);
  };

  const builders = {
    rug(g) {
      const tex = canvasTexture(84, 56, (ctx, w, h) => drawRugTexture(ctx, w, h, theme));
      const material = new THREE.MeshStandardMaterial({
        map: tex, transparent: true, alphaTest: 0.5, roughness: 1, metalness: 0,
        depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      });
      const mesh = plane(g, 5.6, 3.6, material, 0, 0.022, 0, { rx: -Math.PI / 2, cast: false });
      mesh.receiveShadow = true;
      // Ground decals live below pet sprites: never cut a cat in half.
      mesh.renderOrder = -1;
      mesh.userData.noOcclude = true;
    },

    bed(g) {
      box(g, 3.0, 0.55, 3.5, mats.wood, 0, 0.275, 0);
      box(g, 2.82, 0.4, 3.26, mats.pillow, 0, 0.74, 0);
      box(g, 2.86, 0.17, 2.05, mats.blanket, 0, 0.99, 0.53);
      box(g, 2.88, 0.08, 0.3, mats.blanketFold, 0, 1.08, -0.4);
      box(g, 1.82, 0.27, 0.86, mats.pillow, 0, 1.1, -1.07);
      box(g, 3.12, 1.5, 0.24, mats.wood, 0, 1.02, -1.83);
      box(g, 3.12, 0.68, 0.18, mats.wood, 0, 0.34, 1.73);
      box(g, 3.16, 0.12, 0.06, mats.trim, 0, 1.72, -1.83);
      box(g, 1.6, 0.45, 0.16, mats.blanketFold, 0, 0.55, 1.77);
    },

    desk(g) {
      box(g, 3.6, 0.18, 1.55, mats.desk, 0, 1.72, 0);
      [[-1.68, -0.64], [1.68, -0.64], [-1.68, 0.64], [1.68, 0.64]].forEach(([x, z]) => {
        box(g, 0.18, 1.63, 0.18, mats.woodDark, x, 0.815, z);
      });
      box(g, 1.05, 1.25, 1.22, mats.wood, 1.18, 0.625, 0);
      box(g, 0.92, 0.035, 0.04, mats.woodDark, 1.18, 0.88, 0.63);
      box(g, 0.92, 0.035, 0.04, mats.woodDark, 1.18, 0.46, 0.63);
      ball(g, 0.055, 6, 4, mats.trim, 1.18, 0.72, 0.68);
    },

    deskDecor(g) {
      box(g, 0.86, 0.13, 0.58, mats.bookBlue, -0.18, 1.875, -0.23, { ry: 0.12 });
      box(g, 0.78, 0.12, 0.52, mats.bookCoral, -0.16, 2.0, -0.22, { ry: -0.05 });
      box(g, 0.7, 0.11, 0.46, mats.bookCream, -0.19, 2.115, -0.21, { ry: 0.1 });
      box(g, 1.04, 0.035, 0.72, mats.paper, 0.65, 1.825, 0.08, { ry: -0.12 });
      box(g, 0.05, 0.04, 0.5, mats.accent, 0.94, 1.86, -0.05, { ry: 0.55 });
      cyl(g, 0.17, 0.15, 0.32, 10, mats.mug, 1.25, 1.97, 0.3);
      cyl(g, 0.13, 0.13, 0.025, 10, mats.dark, 1.25, 2.14, 0.3);
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.035, 5, 8, Math.PI), mats.mug);
      handle.position.set(1.43, 1.97, 0.3);
      handle.rotation.set(0, Math.PI / 2, -Math.PI / 2);
      add(handle, g);
    },

    lamp(g) {
      cyl(g, 0.28, 0.34, 0.09, 10, mats.woodDark, 0, 1.855, 0);
      cyl(g, 0.04, 0.04, 1.0, 6, mats.trimDark, 0, 2.4, 0);
      const shade=mats.lampShade.clone();
      cyl(g, 0.25, 0.52, 0.56, 10, shade, 0, 3.05, 0);
      const light = new THREE.PointLight(theme.lampGlow, 8 * theme.lampPower, 9, 2);
      light.position.set(0, 2.86, 0.78);
      g.add(light);
      const halo = new THREE.Mesh(
        new THREE.CircleGeometry(1.25, 20),
        new THREE.MeshBasicMaterial({
          color: theme.lampGlow, transparent: true, opacity: 0.075,
          depthWrite: false, toneMapped: false,
        }),
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.set(0, 0.03, 0.78);
      halo.renderOrder = -1;
      halo.userData.noOcclude = true;
      halo.raycast = () => {};
      g.add(halo);
      lampRigs.push({ id:g.userData.id, shade, on:true, brightness:1, light, halo, baseIntensity: 8 * theme.lampPower });
    },

    floorLamp(g) {
      cyl(g, 0.34, 0.4, 0.1, 10, mats.woodDark, 0, 0.05, 0);
      cyl(g, 0.045, 0.05, 2.75, 6, mats.trimDark, 0, 1.42, 0);
      const shade=mats.lampShade.clone();
      cyl(g, 0.26, 0.54, 0.55, 10, shade, 0, 2.85, 0);
      const light = new THREE.PointLight(theme.lampGlow, 9 * theme.lampPower, 9.5, 2);
      light.position.set(0, 2.62, 0.35);
      g.add(light);
      const halo = new THREE.Mesh(
        new THREE.CircleGeometry(1.45, 20),
        new THREE.MeshBasicMaterial({
          color: theme.lampGlow, transparent: true, opacity: 0.085,
          depthWrite: false, toneMapped: false,
        }),
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.set(0, 0.03, 0.35);
      halo.renderOrder = -1;
      halo.userData.noOcclude = true;
      halo.raycast = () => {};
      g.add(halo);
      lampRigs.push({ id:g.userData.id, shade, on:true, brightness:1, light, halo, baseIntensity: 9 * theme.lampPower });
    },

    bookshelf(g) {
      box(g, 2.5, 3.34, 0.08, mats.woodDark, 0, 1.75, -0.26);
      box(g, 0.18, 3.5, 0.62, mats.woodDark, -1.34, 1.75, 0);
      box(g, 0.18, 3.5, 0.62, mats.woodDark, 1.34, 1.75, 0);
      box(g, 2.86, 0.16, 0.62, mats.woodDark, 0, 3.42, 0);
      box(g, 2.86, 0.18, 0.62, mats.woodDark, 0, 0.09, 0);
      const shelfY = [0.85, 1.75, 2.65];
      shelfY.forEach((y) => box(g, 2.5, 0.1, 0.56, mats.wood, 0, y, 0));
      const books = [mats.bookA, mats.bookB, mats.bookC, mats.bookD, mats.bookE, mats.bookF, mats.bookG, mats.accent];
      shelfY.forEach((y, row) => {
        let x = -1.12;
        let n = 0;
        while (x < 1.02) {
          const bw = 0.11 + ((row * 7 + n * 5) % 5) * 0.028;
          const bh = 0.42 + ((row * 3 + n * 11) % 4) * 0.04;
          const lean = (row + n) % 6 === 0;
          box(
            g, bw, bh, 0.38, books[(row * 3 + n * 2) % books.length],
            x + bw / 2, y + 0.05 + bh / 2, 0.06, { rz: lean ? 0.1 : 0 },
          );
          x += bw + 0.03 + ((row + n) % 4 === 0 ? 0.08 : 0);
          n++;
        }
      });
      // a little plant and a book stack on top of the shelf
      cyl(g, 0.16, 0.12, 0.26, 8, mats.pot, -1.0, 3.63, 0.02);
      ball(g, 0.24, 6, 4, mats.plant, -1.0, 3.93, 0.02);
      box(g, 0.72, 0.12, 0.42, mats.bookC, 0.85, 3.56, 0.05, { ry: 0.08 });
      box(g, 0.62, 0.1, 0.36, mats.bookA, 0.85, 3.67, 0.05, { ry: -0.06 });
    },

    armchair(g) {
      [[-0.8, -0.6], [0.8, -0.6], [-0.8, 0.6], [0.8, 0.6]].forEach(([x, z]) => {
        box(g, 0.14, 0.34, 0.14, mats.woodDark, x, 0.17, z);
      });
      box(g, 1.9, 0.45, 1.55, mats.blanket, 0, 0.56, 0);
      box(g, 1.5, 0.22, 1.15, mats.pillow, 0, 0.86, 0.08);
      box(g, 1.95, 1.5, 0.38, mats.blanket, 0, 1.32, -0.68, { rx: -0.1 });
      box(g, 0.3, 0.95, 1.5, mats.blanket, -0.88, 0.97, 0);
      box(g, 0.3, 0.95, 1.5, mats.blanket, 0.88, 0.97, 0);
      box(g, 1.55, 0.28, 0.36, mats.blanketFold, 0, 2.0, -0.72, { rx: -0.1 });
      box(g, 0.62, 0.52, 0.16, mats.accent, 0.28, 1.25, -0.42, { rz: 0.14, rx: -0.1 });
      // a throw blanket over the right arm
      box(g, 0.28, 0.7, 0.1, mats.blanketFold, 0.88, 1.38, 0.18);
    },

    table(g) {
      cyl(g, 0.82, 0.82, 0.12, 12, mats.wood, 0, 1.25, 0);
      cyl(g, 0.12, 0.14, 1.18, 8, mats.woodDark, 0, 0.6, 0);
      cyl(g, 0.5, 0.58, 0.1, 12, mats.woodDark, 0, 0.07, 0);
      box(g, 0.56, 0.09, 0.42, mats.bookC, 0.23, 1.36, -0.38, { ry: 0.25 });
      box(g, 0.48, 0.07, 0.34, mats.bookA, 0.23, 1.44, -0.38, { ry: 0.1 });
      cyl(g, 0.16, 0.14, 0.24, 8, mats.mug, -0.38, 1.43, -0.36);
      cyl(g, 0.12, 0.12, 0.03, 8, mats.dark, -0.38, 1.56, -0.36);
      cyl(g, 0.20, 0.19, 0.02, 10, mats.paper, -0.38, 1.32, -0.36);
    },

    telescope(g) {
      box(g, 0.08, 1.9, 0.08, mats.woodDark, 0.04, 0.95, 0.04, { rz: -0.22, rx: -0.18 });
      box(g, 0.08, 1.9, 0.08, mats.woodDark, -0.04, 0.95, 0.04, { rz: 0.22, rx: -0.18 });
      box(g, 0.08, 1.9, 0.08, mats.woodDark, 0, 0.95, -0.315, { rx: 0.33 });
      cyl(g, 0.28, 0.32, 0.22, 10, mats.brass, 0, 2.0, 0);
      box(g, 0.14, 0.54, 0.14, mats.dark, 0, 2.28, -0.04);
      const tube = new THREE.Group();
      tube.position.set(0, 2.78, -0.45);
      tube.rotation.x = -1.05;
      g.add(tube);
      cyl(tube, 0.18, 0.25, 2.1, 10, mats.brass, 0, 0, 0);
      cyl(tube, 0.2, 0.2, 0.12, 10, mats.dark, 0, -0.92, 0);
      cyl(tube, 0.19, 0.19, 0.1, 10, mats.dark, 0, 0.92, 0);
      cyl(tube, 0.15, 0.15, 0.03, 10, mats.lens, 0, 1.08, 0);
      cyl(tube, 0.06, 0.06, 0.28, 6, mats.dark, 0, -1.16, 0);
    },

    stool(g) {
      cyl(g, 0.13, 0.2, 1.05, 10, mats.woodDark, 0, 0.525, 0);
      cyl(g, 0.56, 0.56, 0.2, 12, mats.stool, 0, 1.15, 0);
      cyl(g, 0.5, 0.5, 0.06, 12, mats.accent, 0, 1.28, 0);
    },

    cushion(g) {
      // Floor cushion belongs to the ground layer: no depth write so a cat
      // standing near/behind it is never sliced in half from steep angles.
      const mat = mats.cushion.clone();
      mat.depthWrite = false;
      const base = cyl(g, 0.55, 0.58, 0.22, 12, mat, 0, 0.13, 0);
      const dotMat = mats.accent.clone();
      dotMat.depthWrite = false;
      const dot = ball(g, 0.07, 6, 4, dotMat, 0, 0.26, 0);
      for (const m of [base, dot]) {
        m.renderOrder = -1;
        m.userData.noOcclude = true;
      }
    },

    plant(g) {
      cyl(g, 0.4, 0.31, 0.62, 10, mats.pot, 0, 0.31, 0);
      cyl(g, 0.33, 0.33, 0.05, 10, mats.soil, 0, 0.63, 0);
      cyl(g, 0.05, 0.06, 0.9, 6, mats.plantDark, 0, 1.05, 0);
      ball(g, 0.46, 7, 5, mats.plant, 0, 1.78, 0);
      ball(g, 0.36, 7, 5, mats.plantLight, -0.35, 1.46, -0.06);
      ball(g, 0.38, 7, 5, mats.plantDark, 0.35, 1.45, 0.08);
      ball(g, 0.3, 7, 5, mats.plantLight, -0.07, 1.3, 0.28);
      ball(g, 0.26, 7, 5, mats.plant, 0.13, 2.02, -0.06);
    },

    box(g) {
      // Open shell. Each lid starts pointing inward and swings up and out.
      box(g,1.50,0.08,1.12,mats.cardboardDark,0,0.04,0);
      for(const side of [-1,1]) {
        box(g,1.50,0.99,0.065,mats.cardboard,0,0.495,side*0.53);
        box(g,0.065,0.92,1,mats.cardboardDark,side*0.715,0.46,0);
      }
      box(g,1.36,0.04,0.99,M('#795239'),0,0.1,0);
      const rig = {id:g.userData.id,open:1,hinges:{}};
      const defs = [
        ['front',[0,1.01,0.53],'x',1,[1.49,0.05,0.52],[0,0,-0.26]],
        ['back',[0,1.01,-0.53],'x',-1,[1.49,0.05,0.52],[0,0,0.26]],
        ['right',[0.715,0.95,0],'z',-1,[0.43,0.05,0.99],[-0.215,0,0]],
        ['left',[-0.715,0.95,0],'z',1,[0.43,0.05,0.99],[0.215,0,0]],
      ];
      defs.forEach(([name, pos, axis, sign, size, offset]) => {
        const hinge = new THREE.Group();
        hinge.position.set(pos[0], pos[1], pos[2]);
        g.add(hinge);
        box(hinge, size[0], size[1], size[2], mats.cardboardLight, offset[0], offset[1], offset[2]);
        if (axis==='x') box(hinge,0.24,0.012,0.51,mats.cardboard,0,0.027,offset[2]);
        rig.hinges[name] = { hinge, axis, sign };
      });
      const pawTex = canvasTexture(24, 24, drawPawTexture);
      plane(g, 0.36, 0.36, new THREE.MeshBasicMaterial({
        map: pawTex, transparent: true, alphaTest: 0.4, toneMapped: false,
      }), 0, 0.44, 0.566, { cast: false });
      boxRigs.push(rig);
    },

    recordPlayer(g) {
      // Retro record player: wooden cabinet, spinning vinyl, tonearm, grille.
      box(g, 1.44, 0.66, 1.18, mats.wood, 0, 0.35, 0);
      box(g, 1.54, 0.1, 1.28, mats.woodDark, 0, 0.73, 0);
      [[-0.62, -0.44], [0.62, -0.44], [-0.62, 0.44], [0.62, 0.44]].forEach(([x, z]) => {
        box(g, 0.12, 0.09, 0.12, mats.dark, x, 0.045, z);
      });
      box(g, 0.78, 0.36, 0.06, mats.dark, -0.22, 0.4, 0.6);
      for (let i = 0; i < 4; i++) {
        box(g, 0.68, 0.03, 0.02, mats.trimDark, -0.22, 0.26 + i * 0.09, 0.64);
      }
      ball(g, 0.055, 8, 6, mats.brass, 0.48, 0.42, 0.62);
      ball(g, 0.055, 8, 6, mats.brass, 0.48, 0.24, 0.62);
      box(g, 0.2, 0.05, 0.14, mats.trim, -0.22, 0.78, 0.5);

      const spin = new THREE.Group();
      spin.position.set(0.1, 0.82, -0.04);
      g.add(spin);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.035, 24), mats.dark);
      disc.castShadow = true;
      disc.receiveShadow = true;
      spin.add(disc);
      const label = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.04, 16), mats.accent);
      label.position.y = 0.006;
      spin.add(label);
      const mark = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 0.05), mats.paper);
      mark.position.set(0.09, 0.008, 0);
      spin.add(mark);

      cyl(g, 0.03, 0.03, 0.52, 6, mats.brass, 0.58, 0.93, -0.4, { rx: Math.PI / 2, rz: 0.32 });
      ball(g, 0.06, 6, 4, mats.brass, 0.7, 0.92, -0.62);
      ball(g, 0.05, 6, 4, mats.brass, 0.5, 0.86, -0.14);

      playerRigs.push({ id: g.userData.id, spin, playing: false, speed: 0 });
    },

    window(g) {
      // Wall-mounted pixel window with curtains; shares the room's live sky
      // texture so day/night changes apply to every window copy.
      const spec = g.userData.spec || {};
      // The group is already positioned at the window's height (spec.y).
      const w = spec.w ?? 2.75, h = spec.h ?? 2.15, y = 0;
      const winMat = windowTex
        ? new THREE.MeshBasicMaterial({ map: windowTex, toneMapped: false })
        : new THREE.MeshBasicMaterial({ color: '#cfe6ee', toneMapped: false });
      const curtainH = h * 1.19;
      const curtainY = y - 0.03;
      const rodY = y + h / 2 + 1.28;
      plane(g, w, h, winMat, 0, y, -0.045, { cast: false });
      box(g, w + 0.36, 0.20, 0.12, mats.trim, 0, y + h / 2 + 0.10, -0.07);
      box(g, w + 0.36, 0.24, 0.14, mats.trim, 0, y - h / 2 - 0.10, -0.07);
      box(g, 0.18, h + 0.4, 0.12, mats.trim, -(w / 2 + 0.28), y, -0.05);
      box(g, 0.18, h + 0.4, 0.12, mats.trim, (w / 2 + 0.28), y, -0.05);
      box(g, 0.08, h + 0.1, 0.08, mats.trimDark, 0, y, -0.01);
      box(g, w + 0.1, 0.08, 0.08, mats.trimDark, 0, y, -0.01);
      cyl(g, 0.06, 0.06, w + 1.0, 6, mats.woodDark, 0, rodY, 0.21, { rz: Math.PI / 2 });
      ball(g, 0.1, 6, 4, mats.woodDark, -(w / 2 + 0.5), rodY, 0.21);
      ball(g, 0.1, 6, 4, mats.woodDark, (w / 2 + 0.5), rodY, 0.21);
      [-(w / 2 + 0.36), (w / 2 + 0.36)].forEach((center) => {
        [-0.23, 0, 0.23].forEach((d, i) => {
          box(g, 0.18, curtainH, 0.07, i % 2 ? mats.curtainFold : mats.curtain, center + d, curtainY, 0.21);
        });
      });
    },

    tv(g) {
      // Wall-mounted bezel-less cinema screen (16:9), hung on the room wall and
      // facing +z. The video overlay maps onto this glass plane, so when a video
      // plays the blank wall area itself becomes the picture.
      const W = 4.6, H = 2.5875, CY = 4.1;
      // ultra-slim frame edge
      box(g, W + 0.05, H + 0.05, 0.045, mats.dark, 0, CY, 0);
      // hidden wall bracket
      box(g, 1.5, 0.6, 0.05, mats.dark, 0, CY, -0.045);
      // dark glass panel (standby look; the DOM overlay sits exactly here)
      const screenMat = new THREE.MeshBasicMaterial({ color: '#101b22', toneMapped: false });
      const screen = plane(g, W, H, screenMat, 0, CY, 0.025, { cast: false });
      screen.userData.noOcclude = true;
      // low-profile soundbar tucked under the screen
      box(g, 1.9, 0.1, 0.11, mats.dark, 0, CY - H / 2 - 0.13, 0.01);
      box(g, 1.7, 0.02, 0.02, mats.trim, 0, CY - H / 2 - 0.13, 0.07);
      // tiny standby LED
      box(g, 0.06, 0.02, 0.02, mats.accent, 0, CY - H / 2 - 0.03, 0.02);

      screenRigs.push({
        id: g.userData.id, width: W, height: H,
        cx: 0, cy: CY, z: 0.032, mesh: screen,
      });
    },
  };

  layout.forEach((item) => {
    const builder = item.type==='model' ? group=>addModel(group,item,root) : builders[item.type];
    if (!builder) return;
    const g = new THREE.Group();
    g.name = `furniture:${item.id}`;
    g.userData = { id:item.id, type:item.type, owner:item.owner||item.id, spec:item };
    g.position.set(item.x, item.y ?? 0, item.z);
    g.rotation.y = item.ry ?? 0;
    root.add(g);
    builder(g);
    registry.set(item.id, g);
  });

  function setBoxOpen(value,id) {
    for(const rig of boxRigs) {
      if(id && rig.id!==id) continue;
      rig.open = THREE.MathUtils.clamp(value,0,1);
      for(const {hinge,axis,sign} of Object.values(rig.hinges)) {
        const t=THREE.MathUtils.smoothstep(rig.open,axis==='x'?0:0.36,axis==='x'?0.64:1);
        hinge.rotation[axis]=sign*(2.07*t+0.075*Math.sin(t*Math.PI*2));
      }
    }
  }
  setBoxOpen(1);
  let night=0;
  const lampFor=id=>lampRigs.find(l=>l.id===id) || lampRigs[0];
  function setLampOn(on,id) {
    const lamp=lampFor(id);
    if(!lamp) return false;
    lamp.on=!!on;
    if(matchMedia('(prefers-reduced-motion: reduce)').matches) lamp.brightness=Number(on);
    paintLamp(lamp);
    return lamp.on;
  }
  function paintLamp({brightness,shade,light,halo,baseIntensity}) {
    shade.emissiveIntensity=brightness*(0.44+night*0.55);
    light.intensity=brightness*baseIntensity*(0.78+night*0.72);
    halo.visible=brightness>0;
    halo.material.opacity=brightness*0.08;
  }
  function updateLamp(dt) {
    let changed=false;
    for(const lamp of lampRigs) {
      const target=Number(lamp.on);
      if(lamp.brightness===target) continue;
      lamp.brightness+=(target-lamp.brightness)*(1-Math.exp(-dt*11));
      if(Math.abs(target-lamp.brightness)<0.008) lamp.brightness=target;
      paintLamp(lamp);
      changed=true;
    }
    return changed;
  }
  lampRigs.forEach(paintLamp);

  function setPlayerPlaying(on, id) {
    let changed = false;
    for (const rig of playerRigs) {
      if (id && rig.id !== id) continue;
      rig.playing = !!on;
      changed = true;
    }
    return changed;
  }
  function updatePlayer(dt) {
    let active = false;
    for (const rig of playerRigs) {
      const target = rig.playing ? 1 : 0;
      rig.speed += (target - rig.speed) * (1 - Math.exp(-dt * 6));
      if (rig.speed < 0.004 && !rig.playing) { rig.speed = 0; continue; }
      rig.spin.rotation.y += dt * 3.4 * rig.speed;
      if (rig.speed > 0.002) active = true;
    }
    return active;
  }

  /** Four world-space corners of the TV screen (TL, TR, BR, BL) for overlays. */
  function getScreenCorners(id = 'tv') {
    // Any TV copy (copy:N:tv) works as the room screen.
    const want = String(id).replace(/^copy:[0-9]{1,3}:/, '');
    const rig = screenRigs.find((r) => r.id === want || r.id.replace(/^copy:[0-9]{1,3}:/, '') === want);
    const item = rig && registry.get(rig.id);
    if (!rig || !item || !item.visible) return null;
    const w = rig.width / 2, h = rig.height / 2;
    return [
      [-w, rig.cy + h, rig.z], [w, rig.cy + h, rig.z],
      [w, rig.cy - h, rig.z], [-w, rig.cy - h, rig.z],
    ].map(([x, y, z]) => item.localToWorld(new THREE.Vector3(x, y, z)));
  }

  const toWorld = (item, lx, lz) => {
    const c = Math.cos(item.rotation.y);
    const s = Math.sin(item.rotation.y);
    return {
      x: item.position.x + lx * c + lz * s,
      z: item.position.z - lx * s + lz * c,
    };
  };

  function getApproach(id) {
    const item = registry.get(id);
    const def = layout.find((entry) => entry.id === id);
    if (!item || !def || !def.approach) return null;
    return toWorld(item, def.approach[0], def.approach[1]);
  }

  function getSurface(id) {
    const item = registry.get(id);
    const def = layout.find((entry) => entry.id === id);
    const spec = def && FURNITURE_SURFACES[def.type];
    if (!item || !spec) return null;
    const p = toWorld(item, spec.x, spec.z);
    return {
      id,
      type: def.type,
      x: p.x,
      y: item.position.y + spec.y,
      z: p.z,
      scale: spec.scale ?? 1,
    };
  }

  function   getSurfaceApproach(id) {
    const item = registry.get(id);
    const def = layout.find((entry) => entry.id === id);
    if (!item || !def || !FURNITURE_SURFACES[def.type]) return null;
    const existing = getApproach(id);
    if (existing) return existing;
    const fp = FURNITURE_FOOTPRINTS[def.type];
    const out = (fp ? (fp.shape === 'box' ? fp.hz : fp.r) : 0.8) + 0.8;
    return toWorld(item, 0, out);
  }

  /** Walkable top region of a climbable surface (world centre + size). */
  function getTopArea(id) {
    const item = registry.get(id);
    const def = layout.find((entry) => entry.id === id);
    const area = def && FURNITURE_TOP_AREAS[def.type];
    if (!item || !area) return null;
    const p = toWorld(item, area.cx || 0, area.cz || 0);
    return {
      id, type: def.type, shape: area.shape,
      x: p.x, z: p.z, y: item.position.y + area.y,
      hx: area.hx || 0, hz: area.hz || 0, r: area.r || 0,
      ry: item.rotation.y || 0,
    };
  }

  /** Clamp a world point into the top region; reports whether it was already inside. */
  function clampToTop(id, x, z) {
    const area = getTopArea(id);
    const item = registry.get(id);
    if (!area || !item) return null;
    const ry = item.rotation.y || 0;
    const c = Math.cos(ry), s = Math.sin(ry);
    const dx = x - item.position.x, dz = z - item.position.z;
    let lx = dx * c - dz * s, lz = dx * s + dz * c;
    const ox = area.x - item.position.x; // world offset of area centre -> local
    const oz = area.z - item.position.z;
    const cx = ox * c - oz * s, cz = ox * s + oz * c;
    const alx = lx - cx, alz = lz - cz;
    let inside = true;
    if (area.shape === 'circle') {
      const d = Math.hypot(alx, alz);
      if (d > area.r) {
        inside = false;
        const k = area.r / (d || 1);
        lx = cx + alx * k; lz = cz + alz * k;
      }
    } else {
      if (Math.abs(alx) > area.hx) { inside = false; lx = cx + Math.sign(alx) * area.hx; }
      if (Math.abs(alz) > area.hz) { inside = false; lz = cz + Math.sign(alz) * area.hz; }
    }
    return {
      x: item.position.x + lx * c + lz * s,
      z: item.position.z - lx * s + lz * c,
      y: area.y,
      inside,
    };
  }

  return {
    getTopArea,
    clampToTop,
    root,
    layout: layout.map((item) => ({ ...item })),
    list() { return [...registry.keys()]; },
    snapshot() {
      return [...registry.entries()].map(([id, g]) => ({
        id,
        type: g.userData.type,
        x: g.position.x,
        y: g.position.y,
        z: g.position.z,
        ry: g.rotation.y,
        visible: g.visible,
      }));
    },
    getItem(id) { return registry.get(id) || null; },
    getItemByType(type) {
      for (const [id, g] of registry) if (g.userData.type === type && g.visible) return g;
      return null;
    },
    occluders() {
      const list = [];
      root.traverse((o) => {
        if (o.isMesh && !o.userData.noOcclude && o.visible) list.push(o);
      });
      return list;
    },
    getApproach,
    getSurface,
    getSurfaceApproach,
    obstacles() {
      const list = [];
      const addVolume = (item, g, fp, key) => {
        const ry = g.rotation.y || 0;
        const c = Math.cos(ry), s = Math.sin(ry);
        const lx = fp.cx || 0, lz = fp.cz || 0;
        const x = g.position.x + lx * c + lz * s;
        const z = g.position.z - lx * s + lz * c;
        const topY = g.position.y + (fp.topY ?? 1.5);
        if (fp.shape === 'circle') {
          list.push({ id: key, type: 'circle', x, z, r: fp.r, ry, topY, pad: fp.pad });
          return;
        }
        // Oriented box: navigation.mjs rotates into local space before testing,
        // so a rotated chair collides exactly along its visible edges.
        list.push({ id: key, type: 'box', x, z, ry, hx: fp.hx, hz: fp.hz, topY, pad: fp.pad });
      };
      layout.forEach((item) => {
        const fp = item.fp || FURNITURE_FOOTPRINTS[item.type];
        const g = registry.get(item.id);
        if (!fp || !g || !g.visible) return;
        addVolume(item, g, fp, item.id);
        (fp.parts || []).forEach((part, i) => addVolume(item, g, part, `${item.id}:part${i}`));
      });
      return list;
    },
    setVisible(id, visible) {
      const item = registry.get(id);
      if (!item) return false;
      item.visible = !!visible;
      return true;
    },
    setPosition(id, x, z, ry = 0) {
      const item = registry.get(id);
      if (!item) return false;
      item.position.x = x;
      item.position.z = z;
      item.rotation.y = ry;
      return true;
    },
    setBoxOpen,
    getBoxOpen(id) { return (id?boxRigs.find(r=>r.id===id):boxRigs[0])?.open ?? 1; },
    updateLamp,
    updatePlayer,
    setPlayerPlaying,
    getScreenCorners,
    setNight(value) { night = value; lampRigs.forEach(paintLamp); },
    setLampOn,
    toggleLamp(id) { return setLampOn(!lampFor(id)?.on,id); },
    getLampOn(id) { return !!lampFor(id)?.on; },
    dispose() {
      disposeModel(root);
      scene.remove(root);
      registry.clear();
      boxRigs.length = 0;
      lampRigs.length = 0;
      playerRigs.length = 0;
      screenRigs.length = 0;
    },
  };
}
