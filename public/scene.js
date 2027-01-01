import {walls,floors,finish} from './finishes.mjs';
import {makePreview,showGrid,moveItems,transitionItems,updatePositions} from './placement.js';
import {models} from './settings.mjs';
import {originalPlan} from './room-plan.mjs';
import { createSky } from './daylight.js';
import { setupStudy } from './study.js';
import { createNavigation, CAT_RADIUS, ROOM_BOUNDS, blockedBy, resolvePosition } from './navigation.mjs';
import { FURNITURE_FOOTPRINTS } from './layouts.mjs';
import { createRoomEffects } from './effects.js';
import * as THREE from './vendor/three.module.js';
import { createPaperAnimals } from './paperAnimals.js';
import { createPeerCats } from './peers.js';
import { setupMusic } from './music.js';
import { setupVideo } from './tv.js';
import { setupFireworks } from './fireworks.js';
import { setupEditor, loadModels, layout, savedDecor } from './editor.js';
import { buildFurniture } from './furniture.js';

/* ------------------------------------------------------------------ */
/*  themes                                                             */
/* ------------------------------------------------------------------ */

const THEMES = [
  {
    id: 'rain', name: '薄荷听雨', sky: 'rain',
    page: ['#E9F5EF', '#CDE3DA'],
    wallA: '#F6FCF8', wallB: '#EAF5EF',
    trim: '#C9A27E', trimDark: '#B58B67',
    floorBase: '#E3CDB0', plankLight: '#EFDEC6', plankDark: '#D3B998', base: '#CDB08C',
    rugA: '#F3C6C4', rugB: '#FBE0D8', rugC: '#FFF6EC', rugDot: '#F2A9A9',
    blanket: '#A8D8C8', blanketFold: '#C7E8DC', pillow: '#FFF9EF',
    wood: '#C9A27E', woodDark: '#AF8765', desk: '#D8B590',
    stool: '#F5CEC8', cushion: '#F4B7B4', accent: '#F3A9A4',
    curtain: '#FFF8EE', curtainFold: '#F0E6D6',
    lamp: '#FFE29A', lampGlow: 0xFFC978, lampPower: 1.05,
    hemi: 1.15, sun: 1.55, card: '#F8E1B0',
    wallpaper: 'dots',
    window: { wall: 'left', a: -2.55, y: 4.28, w: 2.75, h: 2.15 },
    art: { kind: 'heart', wall: 'back', a: 0.3, y: 4.62, w: 1.7, h: 1.38, notes: true },
    lights: ['back', 'left'],
  },
  {
    id: 'lamp', name: '奶油夜灯', sky: 'dusk',
    page: ['#F9E8CB', '#F0CFA6'],
    wallA: '#FFF4DE', wallB: '#F7E1C3',
    trim: '#B9865A', trimDark: '#A5754D',
    floorBase: '#DCC095', plankLight: '#EAD4AF', plankDark: '#CBAF86', base: '#C3A57B',
    rugA: '#FFE2A6', rugB: '#FFEFCE', rugC: '#FFF9EA', rugDot: '#F0B277',
    blanket: '#F5BB8F', blanketFold: '#FBD7BA', pillow: '#FFF8EB',
    wood: '#B9865A', woodDark: '#A07048', desk: '#CFA374',
    stool: '#F4C7A0', cushion: '#F6C4A4', accent: '#F0A777',
    curtain: '#FFF3DD', curtainFold: '#EEDCC1',
    lamp: '#FFE29A', lampGlow: 0xFFBE6E, lampPower: 1.25,
    hemi: 1.05, sun: 1.48, card: '#F3CD9E',
    wallpaper: 'stripes',
    window: { wall: 'left', a: 2.2, y: 4.35, w: 3.2, h: 2.1 },
    art: { kind: 'lantern', wall: 'back', a: 4.95, y: 4.9, w: 1.05, h: 1.15 },
    lights: ['back'],
    bulbs: [0xFFD27A, 0xFFB86E, 0xFFE0A0, 0xF6B27A, 0xFFD9A0],
  },
  {
    id: 'stars', name: '雾蓝星夜', sky: 'stars',
    page: ['#DFE9F8', '#BFD3EE'],
    wallA: '#F1F6FF', wallB: '#DEEAFA',
    trim: '#B7A797', trimDark: '#9E8E7F',
    floorBase: '#D8C9BC', plankLight: '#E8DCCF', plankDark: '#C8B7A8', base: '#BBA997',
    rugA: '#E4DBF8', rugB: '#F1ECFF', rugC: '#FBF9FF', rugDot: '#AEB2EA',
    blanket: '#B3C5EE', blanketFold: '#D0DCF8', pillow: '#F8F9FF',
    wood: '#B9A38E', woodDark: '#9D8875', desk: '#CAB6A1',
    stool: '#DCE0F5', cushion: '#D9D6F4', accent: '#B7BCEB',
    curtain: '#F6F8FF', curtainFold: '#E2E8F6',
    lamp: '#FFE5A5', lampGlow: 0xFFC97E, lampPower: 1.0,
    hemi: 1.08, sun: 1.42, card: '#D8DFF2',
    wallpaper: 'stars',
    window: { wall: 'back', a: 0.2, y: 4.05, w: 3.6, h: 2.55 },
    art: { kind: 'moon', wall: 'left', a: -2.8, y: 4.7, w: 1.5, h: 1.5 },
    lights: ['back', 'left'],
    bulbs: [0xBFD0FF, 0xFFE29A, 0xE9C8FF, 0xA6DCC7, 0xFFF2CF],
  },
  {
    id: 'morning', name: '蜜桃清晨', sky: 'morning',
    page: ['#FCEAE0', '#F7D0C3'],
    wallA: '#FFF5EF', wallB: '#FBE3DA',
    trim: '#C89E7C', trimDark: '#B58A68',
    floorBase: '#EAD2BD', plankLight: '#F5E2CE', plankDark: '#DABEA4', base: '#CFB299',
    rugA: '#FCE1C7', rugB: '#FFF1E1', rugC: '#FFFBF4', rugDot: '#F0AE8A',
    blanket: '#F4BFB0', blanketFold: '#FAD8CC', pillow: '#FFFAF2',
    wood: '#C99F7C', woodDark: '#B08664', desk: '#D9B393',
    stool: '#F7D3C7', cushion: '#F6C0B6', accent: '#F2AC9D',
    curtain: '#FFF9F1', curtainFold: '#F3E4D6',
    lamp: '#FFE7B0', lampGlow: 0xFFC880, lampPower: 0.6,
    hemi: 1.25, sun: 1.78, card: '#F9E7C4',
    wallpaper: 'sun-dots',
    window: { wall: 'left', a: 0.5, y: 4.35, w: 3.4, h: 2.2 },
    art: { kind: 'sun', wall: 'back', a: 3.8, y: 4.85, w: 1.6, h: 1.35 },
    lights: [],
  },
  {
    id: 'shelf', name: '燕麦小屋', sky: 'garden',
    page: ['#F2EAD9', '#E5D5B9'],
    wallA: '#FBF6EA', wallB: '#F1E5D1',
    trim: '#B68D62', trimDark: '#9F7750',
    floorBase: '#DCC5A5', plankLight: '#EAD8BC', plankDark: '#CAB08D', base: '#BDA383',
    rugA: '#F2DFC0', rugB: '#FBF0DB', rugC: '#FFF9EF', rugDot: '#D8B589',
    blanket: '#D8B99B', blanketFold: '#EBD2B8', pillow: '#FFF9EF',
    wood: '#B68D62', woodDark: '#9B734D', desk: '#CDA87E',
    stool: '#EFD8BA', cushion: '#E6C5A4', accent: '#D9A784',
    curtain: '#FFF8EC', curtainFold: '#EDDFC9',
    lamp: '#FFE2A0', lampGlow: 0xFFC576, lampPower: 0.7,
    hemi: 1.15, sun: 1.58, card: '#EFE1C2',
    wallpaper: 'panels',
    window: { wall: 'back', a: 3.7, y: 4.55, w: 2.0, h: 1.75 },
    art: { kind: 'books', wall: 'back', a: 0.9, y: 4.85, w: 1.5, h: 1.35 },
    lights: ['back'],
    bulbs: [0xFFCF88, 0xFFE3AD, 0xF7B987, 0xFFDBA0, 0xF3C281],
  },
];

/* ------------------------------------------------------------------ */
/*  small helpers                                                      */
/* ------------------------------------------------------------------ */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rad = (d) => (d * Math.PI) / 180;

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
  for (let y = Math.floor(cy - r); y <= cy + r; y++) {
    for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      const dx = x - cx + 0.5;
      const dy = y - cy + 0.5;
      if (dx * dx + dy * dy <= r * r) ctx.fillRect(x, y, 1, 1);
    }
  }
}

function pxRoundRect(ctx, x, y, w, h, r, color) {
  ctx.fillStyle = color;
  const cx1 = x + r, cx2 = x + w - r - 1;
  const cy1 = y + r, cy2 = y + h - r - 1;
  for (let py = y; py < y + h; py++) {
    for (let px = x; px < x + w; px++) {
      let dx = 0, dy = 0;
      if (px < cx1) dx = cx1 - px;
      else if (px > cx2) dx = px - cx2;
      if (py < cy1) dy = cy1 - py;
      else if (py > cy2) dy = py - cy2;
      if (dx * dx + dy * dy <= r * r) ctx.fillRect(px, py, 1, 1);
    }
  }
}

const HEART = [
  '.XX...XX.',
  'XXXX.XXXX',
  'XXXXXXXXX',
  'XXXXXXXXX',
  '.XXXXXXX.',
  '..XXXXX..',
  '...XXX...',
  '....X....',
];

function drawHeart(ctx, ox, oy, scale, color) {
  ctx.fillStyle = color;
  HEART.forEach((row, j) => {
    [...row].forEach((ch, i) => {
      if (ch === 'X') ctx.fillRect(ox + i * scale, oy + j * scale, scale, scale);
    });
  });
}

/* ------------------------------------------------------------------ */
/*  pixel textures                                                     */
/* ------------------------------------------------------------------ */

function drawFloorTexture(ctx, w, h, theme) {
  for (let row = 0; row < 10; row++) {
    const y = row * 8;
    const off = (row % 2) * 12;
    for (let x = -off; x < w; x += 24) {
      const plankIndex = Math.round((x + off) / 24) + row * 3;
      pxRect(ctx, x, y, 24, 8, plankIndex % 5 === 0 ? theme.plankLight : theme.floorBase);
    }
    pxRect(ctx, 0, y, w, 1, theme.plankDark);
    for (let x = -off; x < w; x += 24) {
      pxRect(ctx, x, y, 1, 8, theme.plankDark);
      pxRect(ctx, x + 6, y + 3, 5, 1, theme.plankDark);
      pxRect(ctx, x + 15, y + 5, 4, 1, theme.plankLight);
    }
  }
}

function drawHeartTexture(ctx, w, h, theme) {
  pxRect(ctx, 0, 0, w, h, theme.woodDark);
  pxRect(ctx, 2, 2, w - 4, h - 4, theme.curtain);
  pxRect(ctx, 2, 2, w - 4, 2, theme.trim);
  pxRect(ctx, 2, 2, 2, h - 4, theme.trim);
  drawHeart(ctx, Math.floor((w - 18) / 2), Math.floor((h - 16) / 2), 2, theme.accent);
  pxRect(ctx, 4, h - 6, 4, 2, theme.rugB);
  pxRect(ctx, w - 8, 4, 4, 2, theme.rugB);
}

function drawWindowTexture(ctx, w, h, kind, theme) {
  const skies = {
    rain: [[0, 12, '#7FA9C8'], [12, 24, '#A3C8DC'], [24, 36, '#C9E1E8'], [36, 48, '#DCEBED']],
    dusk: [[0, 14, '#3D4B7A'], [14, 26, '#6F6B94'], [26, 36, '#C98D86'], [36, 48, '#F4D2A4']],
    stars: [[0, 16, '#24356D'], [16, 30, '#314A86'], [30, 42, '#425B98'], [42, 48, '#526BA6']],
    morning: [[0, 16, '#FFD9A8'], [16, 30, '#FFE7BE'], [30, 42, '#FFF2D8'], [42, 48, '#FFF7E8']],
    garden: [[0, 14, '#BEE0E8'], [14, 28, '#D9EDE3'], [28, 40, '#ECF6EA'], [40, 48, '#F4F9EF']],
  }[kind];
  skies.forEach(([y0, y1, color]) => pxRect(ctx, 0, y0, w, y1 - y0, color));

  if (kind === 'rain') {
    pxDisc(ctx, 15, 24, 10, '#D6E4E9');
    pxDisc(ctx, 28, 22, 12, '#DCE8EC');
    pxDisc(ctx, 22, 28, 9, '#D6E4E9');
    for (let i = 0; i < 26; i++) {
      const x = (i * 17 + 5) % w;
      const y = (i * 11 + 4) % 34;
      pxRect(ctx, x, y, 1, 3, i % 3 === 0 ? '#EAF5F8' : '#C9DEE7');
      pxRect(ctx, x - 1, y + 3, 1, 1, '#C9DEE7');
    }
    pxDisc(ctx, 14, 55, 25, '#A9D2C0');
    pxDisc(ctx, 48, 58, 26, '#8FBFB0');
    pxDisc(ctx, 34, 62, 20, '#B8DCCB');
  } else if (kind === 'dusk') {
    for (let i = 0; i < 9; i++) {
      pxRect(ctx, (i * 23 + 7) % w, 4 + ((i * 7) % 18), 1, 1, '#F3D9B4');
    }

    pxDisc(ctx, 12, 55, 24, '#4A537A');
    pxDisc(ctx, 48, 58, 26, '#3B456E');
    pxRect(ctx, 0, 44, w, 4, '#3B456E');
    pxRect(ctx, 25, 36, 2, 4, '#3B456E');
    pxRect(ctx, 24, 35, 4, 1, '#3B456E');
    pxRect(ctx, 31, 38, 1, 3, '#3B456E');
  } else if (kind === 'stars') {
    pxDisc(ctx, 45, 14, 7, '#FFE8A6');
    pxDisc(ctx, 48, 12, 6, '#314A86');
    [[8, 8], [16, 15], [24, 7], [52, 26], [30, 24], [12, 28], [54, 6], [37, 20], [4, 21], [40, 31]].forEach(([x, y], i) => {
      pxRect(ctx, x, y, i % 3 === 0 ? 2 : 1, i % 3 === 0 ? 2 : 1, '#FFF4CE');
    });
    pxDisc(ctx, 10, 58, 26, '#23315C');
    pxDisc(ctx, 52, 60, 27, '#1D294D');
    pxRect(ctx, 0, 43, w, 3, '#1D294D');
  } else if (kind === 'morning') {

    pxDisc(ctx, 14, 22, 8, '#FFF3E0');
    pxDisc(ctx, 25, 20, 9, '#FFF3E0');
    pxDisc(ctx, 34, 24, 7, '#FFF3E0');
    pxRect(ctx, 10, 23, 28, 4, '#FFF3E0');
    pxDisc(ctx, 10, 56, 24, '#C7DEBD');
    pxDisc(ctx, 50, 58, 26, '#B7D5B1');
    pxDisc(ctx, 30, 62, 20, '#D3E6C7');
    [[22, 38], [36, 40], [46, 35]].forEach(([x, y]) => pxRect(ctx, x, y, 1, 2, '#F4D9B0'));
  } else {
    pxDisc(ctx, 15, 17, 7, '#FBFDF8');
    pxDisc(ctx, 24, 15, 8, '#FBFDF8');
    pxDisc(ctx, 32, 18, 6, '#FBFDF8');
    pxRect(ctx, 12, 18, 23, 4, '#FBFDF8');
    pxDisc(ctx, 48, 21, 6, '#FBFDF8');
    pxDisc(ctx, 9, 56, 24, '#C4DEBB');
    pxDisc(ctx, 50, 58, 27, '#B4D5AF');
    pxDisc(ctx, 31, 62, 23, '#D3E7C9');
    [[10, 36], [14, 39], [40, 37], [45, 40], [28, 35], [54, 34]].forEach(([x, y], i) => {
      pxRect(ctx, x, y, 1, 1, i % 2 ? '#F8D9B8' : '#FFF7E8');
    });
  }
  pxRect(ctx, 0, 0, w, 1, 'rgba(255,255,255,.22)');
}

function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ar = (pa >> 16) & 255, ag = (pa >> 8) & 255, ab = pa & 255;
  const br = (pb >> 16) & 255, bg = (pb >> 8) & 255, bb = pb & 255;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return `rgb(${r},${g},${bl})`;
}

function wallpaperTexture(theme, base, pattern) {
  const tex = canvasTexture(64, 64, (ctx, w, h) => {
    pxRect(ctx, 0, 0, w, h, base);
    const light = mixHex(base, '#ffffff', 0.38);
    const dark = mixHex(base, theme.trimDark, 0.16);
    if (pattern === 'dots') {
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 4; col++) {
          const x = 6 + col * 16 + (row % 2) * 8;
          const y = 6 + row * 16;
          pxRect(ctx, x, y, 2, 2, light);
        }
      }
    } else if (pattern === 'stripes') {
      for (let x = 0; x < w; x += 16) {
        pxRect(ctx, x, 0, 7, h, light);
        pxRect(ctx, x + 15, 0, 1, h, dark);
      }
    } else if (pattern === 'stars') {
      const pts = [[6, 8], [22, 4], [38, 12], [54, 6], [14, 26], [32, 22], [48, 30], [60, 24],
        [8, 44], [26, 42], [42, 50], [58, 44], [18, 58], [34, 60], [50, 56], [4, 24]];
      pts.forEach(([x, y], i) => {
        pxRect(ctx, x, y, i % 3 === 0 ? 2 : 1, i % 3 === 0 ? 2 : 1, light);
        pxRect(ctx, x - 1, y + 3, 1, 1, light);
      });
      [[28, 10], [10, 36], [46, 36], [56, 58]].forEach(([x, y]) => {
        pxRect(ctx, x, y - 1, 1, 3, light);
        pxRect(ctx, x - 1, y, 3, 1, light);
      });
    } else if (pattern === 'sun-dots') {
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 4; col++) {
          const x = 7 + col * 16 + (row % 2) * 8;
          const y = 7 + row * 16;
          pxRect(ctx, x, y, 3, 3, light);
          if ((row + col) % 2 === 0) {
            pxRect(ctx, x + 1, y - 2, 1, 7, dark);
            pxRect(ctx, x - 2, y + 1, 7, 1, dark);
          }
        }
      }
    } else if (pattern === 'panels') {
      for (let x = 0; x < w; x += 16) {
        pxRect(ctx, x, 0, 1, h, dark);
        pxRect(ctx, x + 1, 0, 1, h, light);
        pxRect(ctx, x + 8, 20, 1, 24, dark);
      }
      pxRect(ctx, 0, 48, w, 1, dark);
      pxRect(ctx, 0, 49, w, 1, light);
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 3);
  return tex;
}

function drawArtTexture(ctx, w, h, kind, theme) {
  pxRect(ctx, 0, 0, w, h, theme.curtain);
  pxRect(ctx, 0, 0, w, 2, theme.woodDark);
  pxRect(ctx, 0, h - 2, w, 2, theme.woodDark);
  pxRect(ctx, 0, 0, 2, h, theme.woodDark);
  pxRect(ctx, w - 2, 0, 2, h, theme.woodDark);
  if (kind === 'heart') {
    pxRect(ctx, 2, 2, w - 4, 2, theme.trim);
    pxRect(ctx, 2, 2, 2, h - 4, theme.trim);
    drawHeart(ctx, Math.floor((w - 27) / 2), Math.floor((h - 24) / 2), 3, theme.accent);
  } else if (kind === 'moon') {
    pxRect(ctx, 4, 4, w - 8, h - 8, '#31427A');
    pxDisc(ctx, 34, 16, 8, '#FFE8A6');
    pxDisc(ctx, 38, 13, 7, '#31427A');
    [[10, 10], [18, 20], [46, 30], [12, 32], [44, 8], [24, 26]].forEach(([x, y], i) => {
      pxRect(ctx, x, y, i % 2 ? 2 : 1, i % 2 ? 2 : 1, '#FFF4CE');
    });
    pxDisc(ctx, 8, 44, 14, '#232F5C');
    pxDisc(ctx, 40, 48, 16, '#1E294D');
    pxRect(ctx, 0, 44, w, 3, '#1E294D');
  } else if (kind === 'sun') {
    pxRect(ctx, 4, 4, w - 8, h - 8, '#FFE9CC');
    pxDisc(ctx, 34, 18, 9, '#FFD27A');
    pxRect(ctx, 10, 20, 18, 4, '#FFF7EA');
    pxRect(ctx, 14, 16, 9, 4, '#FFF7EA');
    pxRect(ctx, 26, 24, 12, 3, '#FFF7EA');
    pxDisc(ctx, 10, 44, 14, '#C7DEBD');
    pxDisc(ctx, 40, 46, 16, '#B7D5B1');
    [[14, 30], [26, 28], [38, 32]].forEach(([x, y], i) => {
      pxRect(ctx, x, y, 1, 3, i % 2 ? '#F4D9B0' : '#E8B88A');
    });
  } else if (kind === 'books') {
    pxRect(ctx, 4, 4, w - 8, h - 8, theme.curtain);
    const colors = ['#E7A79E', '#A9C7B8', '#F2D296', '#B4BEE6', '#D8A9C4', '#C9916F'];
    for (let row = 0; row < 2; row++) {
      const base = 18 + row * 18;
      pxRect(ctx, 8, base + 14, w - 16, 2, theme.woodDark);
      let x = 9;
      let n = 0;
      while (x < w - 10) {
        const bw = 3 + ((row * 3 + n * 5) % 3);
        const bh = 8 + ((row + n * 7) % 5);
        pxRect(ctx, x, base + 14 - bh, bw, bh, colors[(row * 2 + n) % colors.length]);
        x += bw + 1;
        n++;
      }
    }
  } else if (kind === 'lantern') {
    pxRect(ctx, 4, 4, w - 8, h - 8, '#FBE6C4');
    pxDisc(ctx, 32, 22, 13, '#FFE3A8');
    pxDisc(ctx, 32, 22, 9, '#FFD27A');
    pxRect(ctx, 31, 5, 2, 5, theme.trimDark);
    pxRect(ctx, 27, 10, 10, 3, theme.trimDark);
    pxRect(ctx, 28, 13, 8, 12, '#FFB968');
    pxRect(ctx, 29, 15, 6, 8, '#FFE7B0');
    pxRect(ctx, 27, 25, 10, 2, theme.trimDark);
    pxRect(ctx, 26, 36, 12, 3, '#C99A62');
    pxRect(ctx, 28, 39, 8, 9, '#C99A62');
    pxRect(ctx, 29, 41, 6, 5, '#E8C08A');
    pxRect(ctx, 31, 33, 2, 3, '#4A3B33');
  }
  pxRect(ctx, w - 8, 4, 4, 2, theme.rugB);
  pxRect(ctx, 4, h - 8, 4, 2, theme.rugB);
}

/* ------------------------------------------------------------------ */
/*  three.js scene                                                     */
/* ------------------------------------------------------------------ */

const canvas = document.getElementById('scene');
const fgCanvas = document.getElementById('fg');
const palettesEl = document.getElementById('palettes');
const hintEl = document.getElementById('hint');

let renderer, fgRenderer, scene, camera, lighting;
let fgClipPlane, fgActive = false, fgWasActive = false, shadowLights = [];
const sky = createSky();
let activeTheme = THEMES[0];
let activeIndex = 0;
let dirty = true;
let animals = null;
let peers = null;
let furniture = null;
let effects = null;
let studyApi = null, roomState = null, selfId = null, musicCtl = null, videoCtl = null, fireworks = null;

const orbit = {
  theta: rad(38), phi: rad(58), zoom: 1.0,
  tTheta: rad(38), tPhi: rad(58), tZoom: 1.0,
};
const THETA_MIN = rad(-5);
const THETA_MAX = rad(95);
const HOME_TARGET = new THREE.Vector3(0.1, 2.3, 0.05);
const TARGET = HOME_TARGET.clone();
const RADIUS = 46;
const pointerMap = new Map();
const moveKeys = new Set();
let pinchStart = 0;

function updateCamera() {
  const sp = Math.sin(orbit.phi);
  camera.position.set(
    TARGET.x + RADIUS * sp * Math.sin(orbit.theta),
    TARGET.y + RADIUS * Math.cos(orbit.phi),
    TARGET.z + RADIUS * sp * Math.cos(orbit.theta),
  );
  camera.lookAt(TARGET);
  if (Math.abs(camera.zoom - orbit.zoom) > 1e-4) {
    camera.zoom = orbit.zoom;
    camera.updateProjectionMatrix();
  }
}

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  renderer.setPixelRatio(dpr);
  // updateStyle=true keeps the canvas CSS size in lockstep with the drawing
  // buffer. Relying on 100vw/100vh drifts on mobile browsers where 100vh
  // includes the URL bar, which stretched the DOM video overlay off the TV.
  renderer.setSize(w, h, true);
  fgRenderer?.setPixelRatio(dpr);
  fgRenderer?.setSize(w, h, true);
  const aspect = w / h;
  const baseH = 18.4;
  const baseW = 19.5;
  const viewH = Math.max(baseH, baseW / aspect);
  camera.left = (-viewH * aspect) / 2;
  camera.right = (viewH * aspect) / 2;
  camera.top = viewH / 2;
  camera.bottom = -viewH / 2;
  camera.updateProjectionMatrix();
  updateCamera();
  dirty = true;
}

let surfaces, dismissGrid, transition, ghost;
function applyDecor(value) {
  const decor=finish(value);
  const {theme,mats,floorMat,style}=surfaces;
  if(style.wall!==decor.wall){
    const [,a,b,pattern]=walls[decor.wall];
    for(const [key,color] of [['wallA',a],['wallB',b]]){
      const m=mats[key];
      m.map.dispose();
      m.map=wallpaperTexture(theme,color||theme[key],pattern||theme.wallpaper);
    }
  }
  if(style.floor!==decor.floor){
    const [,floorBase,plankLight,plankDark,kind]=floors[decor.floor];
    floorMat.map.dispose();
    floorMat.map=canvasTexture(96,80,(ctx,w,h)=>{
      if(kind==='tile') {
        pxRect(ctx,0,0,w,h,plankDark);
        for(let x=0;x<w;x+=8)for(let y=0;y<h;y+=8)
          pxRect(ctx,x,y,7,7,(x+y)%16?floorBase:plankLight);
      } else drawFloorTexture(ctx,w,h,floorBase?{floorBase,plankLight,plankDark}:theme);
    });
  }
  surfaces.style=decor;
  dirty=true;
}
function finishMotion(){
  if(transition)transition(Infinity);
  transition=null;
}
function disposeScene() {
  peers?.dispose();
  peers = null;
  effects?.dispose();
  effects = null;
  finishMotion();
  cancelInteraction();
  if (furniture) {
    furniture.dispose();
    furniture = null;
  }
  if (animals) {
    animals.dispose();
  }
  animals = null;
  scene.traverse((o) => {
    o.shadow?.dispose();
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const list = Array.isArray(o.material) ? o.material : [o.material];
      list.forEach((m) => {
        if (m.map) m.map.dispose();
        m.dispose();
      });
    }
  });
  while (scene.children.length) scene.remove(scene.children[0]);
}

/* ------------------------------------------------------------------ */
/*  room builder                                                       */
/* ------------------------------------------------------------------ */

function buildRoom(theme) {
  disposeScene();

  const M = (color, opts = {}) => new THREE.MeshStandardMaterial({
    color, roughness: 0.96, metalness: 0, ...opts,
  });

  const wallMat = (base) => new THREE.MeshStandardMaterial({
    map: wallpaperTexture(theme, base, theme.wallpaper),
    color: 0xffffff,
    roughness: 0.96,
    metalness: 0,
  });

  const mats = {
    wallA: wallMat(theme.wallA),
    wallB: wallMat(theme.wallB),
    trim: M(theme.trim),
    trimDark: M(theme.trimDark),
    base: M(theme.base),
    woodDark: M(theme.woodDark),
    curtain: M(theme.curtain),
    curtainFold: M(theme.curtainFold),
  };

  const group = new THREE.Group();
  scene.add(group);

  /* lights */
  const hemi = new THREE.HemisphereLight();
  const warm = new THREE.PointLight(0xffc684, 14, 13, 2);
  warm.position.set(-0.6,5.4,0);
  scene.add(hemi, warm);
  const sun = new THREE.DirectionalLight(0xfff2df, theme.sun);
  sun.position.set(9, 15, 11);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera;
  sc.left = -12;
  sc.right = 12;
  sc.top = 12;
  sc.bottom = -12;
  sc.near = 1;
  sc.far = 45;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
  scene.add(sun.target);
  const fill = new THREE.DirectionalLight(0xe6f3ff, 0.34);
  fill.position.set(-8, 7, 9);
  scene.add(fill);

  /* generic builders */
  const add = (mesh, parent = group) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const box = (w, h, d, material, x, y, z, opt = {}) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    if (opt.rx) mesh.rotation.x = opt.rx;
    if (opt.ry) mesh.rotation.y = opt.ry;
    if (opt.rz) mesh.rotation.z = opt.rz;
    if (opt.cast === false) mesh.castShadow = false;
    return add(mesh, opt.parent || group);
  };
  const cyl = (rt, rb, h, seg, material, x, y, z, opt = {}) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
    mesh.position.set(x, y, z);
    if (opt.rx) mesh.rotation.x = opt.rx;
    if (opt.ry) mesh.rotation.y = opt.ry;
    if (opt.rz) mesh.rotation.z = opt.rz;
    if (opt.cast === false) mesh.castShadow = false;
    return add(mesh, opt.parent || group);
  };
  const ball = (r, ws, hs, material, x, y, z, opt = {}) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, ws, hs), material);
    mesh.position.set(x, y, z);
    if (opt.cast === false) mesh.castShadow = false;
    return add(mesh, opt.parent || group);
  };
  const plane = (w, h, material, x, y, z, opt = {}) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    mesh.position.set(x, y, z);
    if (opt.rx) mesh.rotation.x = opt.rx;
    if (opt.ry) mesh.rotation.y = opt.ry;
    if (opt.rz) mesh.rotation.z = opt.rz;
    if (opt.cast === false) mesh.castShadow = false;
    return add(mesh, opt.parent || group);
  };

  /* soft blob shadow under the diorama */
  const blobTex = canvasTexture(64, 48, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(72,50,40,0.35)');
    g.addColorStop(0.55, 'rgba(72,50,40,0.16)');
    g.addColorStop(1, 'rgba(72,50,40,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry(23, 18),
    new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, toneMapped: false }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.set(-0.1, -0.58, 0.2);
  group.add(blob);

  /* floor slab */
  const floorTex = canvasTexture(96, 80, (ctx, w, h) => drawFloorTexture(ctx, w, h, theme));
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.97, metalness: 0 });
  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(12.3, 0.55, 10.3),
    [mats.base, mats.base, floorMat, mats.base, mats.base, mats.base],
  );
  slab.position.set(-0.15, -0.275, -0.15);
  slab.receiveShadow = true;
  slab.castShadow = true;
  group.add(slab);

  /* walls */
  box(12.3, 7, 0.3, mats.wallB, -0.15, 3.5, -5.15);
  box(0.3, 7, 10.3, mats.wallA, -6.15, 3.5, -0.15);
  box(12.3, 0.17, 0.34, mats.trim, -0.15, 6.92, -5.15);
  box(0.34, 0.17, 10.3, mats.trim, -6.15, 6.92, -0.15);
  box(12.0, 0.32, 0.07, mats.trim, 0, 0.16, -4.975);
  box(0.07, 0.32, 10.0, mats.trim, -5.975, 0.16, 0);

  /* The window is now a furniture piece; its live sky texture is shared by
     every window in the room and repainted as daylight changes. */
  const windowTex = canvasTexture(64, 48, () => {});
  const paint = (ctx, state) => {
    const original = theme.sky === 'dusk' || theme.sky === 'stars' ? 'garden' : theme.sky;
    drawWindowTexture(ctx, 64, 48, 'stars', theme);
    ctx.globalAlpha = state.daylight;
    drawWindowTexture(ctx, 64, 48, original, theme);
    ctx.globalAlpha = state.gold;
    if (state.gold) drawWindowTexture(ctx, 64, 48, 'dusk', theme);
    ctx.globalAlpha = 1;
    if (state.day) pxDisc(ctx, 45, 12, 6, '#fff19b');
    else if (state.gold > 0) {
      pxDisc(ctx, 45, 14, 7, '#FFE8A6');
      pxDisc(ctx, 48, 12, 6, mixHex('#314A86','#6F6B94',state.gold));
    }
  };
  /* framed wall art, per theme, on whichever wall it asks for (plus optional notes) */
  const art = theme.art || { kind: 'heart', wall: 'back', a: 0.3, y: 4.62, w: 1.7, h: 1.38, notes: true };
  const artTex = canvasTexture(40, 36, (ctx, w, h) => drawArtTexture(ctx, w, h, art.kind, theme));
  const artMat = new THREE.MeshBasicMaterial({ map: artTex, toneMapped: false });
  if (art.wall === 'left') {
    box(0.07, art.h + 0.14, art.w + 0.18, mats.trimDark, -5.99, art.y, art.a);
    plane(art.w, art.h, artMat, -5.94, art.y, art.a, { ry: Math.PI / 2, cast: false });
  } else {
    box(art.w + 0.18, art.h + 0.14, 0.07, mats.trimDark, art.a, art.y, -4.99);
    plane(art.w, art.h, artMat, art.a, art.y, -4.94, { cast: false });
  }
  if (art.notes) {
    const noteColors = [theme.accent, '#F7D98B', theme.blanket];
    [[1.32, 0.40, 0.12, 0.36], [1.76, 0.18, -0.08, 0.34], [1.08, 0.0, -0.04, 0.3]].forEach(([dx, dy, r, size], i) => {
      plane(size, size, new THREE.MeshBasicMaterial({ color: noteColors[i], toneMapped: false }),
        art.a + dx, art.y + dy, -4.94, { rz: r, cast: false });
    });
  }

  /* string lights */
  const bulbColors = theme.bulbs || [0xffd27a, 0xf6a6a6, 0xa6dcc7, 0xf3c0e0, 0xb7c9f2];
  const bulbGeo = new THREE.SphereGeometry(0.105, 6, 4);
  const bulbMats = bulbColors.map((c) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false }));
  const wireMat = new THREE.LineBasicMaterial({ color: theme.trimDark, transparent: true, opacity: 0.45 });
  const addStringLights = (axis, from, to, fixed, yTop) => {
    const pts = [];
    const N = 64;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const v = from + (to - from) * t;
      const y = yTop - 0.28 * Math.abs(Math.sin(t * Math.PI * 5));
      pts.push(axis === 'x' ? new THREE.Vector3(v, y, fixed) : new THREE.Vector3(fixed, y, v));
    }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat);
    group.add(line);
    const nBulbs = 13;
    for (let i = 0; i < nBulbs; i++) {
      const t = (i + 0.5) / nBulbs;
      const v = from + (to - from) * t;
      const y = yTop - 0.28 * Math.abs(Math.sin(t * Math.PI * 5)) - 0.07;
      const b = new THREE.Mesh(bulbGeo, bulbMats[i % bulbMats.length]);
      if (axis === 'x') b.position.set(v, y, fixed);
      else b.position.set(fixed, y, v);
      group.add(b);
    }
  };
  if ((theme.lights || []).includes('back')) addStringLights('x', -4.6, 5.1, -4.86, 6.02);
  if ((theme.lights || []).includes('left')) addStringLights('z', -4.5, 4.5, -5.86, 6.02);

  /* furniture is built by its own module and only placed here */
  surfaces={theme,mats,floorMat,style:finish()};
  applyDecor(sharedDecor||savedDecor(theme.id));
  furniture = buildFurniture(scene, theme, layout(theme.id,sharedPlan), windowTex);
  furniture.setPlayerPlaying?.(!!roomState?.music?.playing);
  lighting = { hemi, sun, warm, fill, windowTex, paint, artMat, furniture };
  collectShadowLights();
  sky.sync(new Date(), theme, lighting);
  rebuildNavigation();

  /* paper-cutout pets: click to select, click floor / furniture to walk, double-click to interact */
  animals = createPaperAnimals(scene);
  const spawn = navigation.nearest(animals.getState('cat')) || {x:0,z:0};
  animals.place('cat', spawn.x, spawn.z);
  animals.select('cat');
  effects = createRoomEffects(scene);

  peers = createPeerCats(scene, () => animals?.getState('cat'), (pos) => {
    // Even a peer running older code or reconnecting mid-move must never be
    // drawn inside a solid: clamp its displayed position to legal space.
    const r = resolvePosition(pos.x, pos.z, navObstacles, CAT_RADIUS, ROOM_BOUNDS, pos.y);
    pos.x = r.x; pos.z = r.z;
  });
  if (roomState) {
    peers.sync(roomState.players, selfId);
    if (roomState.interactions) applySharedInteractions(roomState.interactions);
  }

  dirty = true;
}

/* ------------------------------------------------------------------ */
/*  theme handling / UI                                                */
/* ------------------------------------------------------------------ */

function buildPaletteUI() {
  THEMES.forEach((t, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'palette';
    b.title = `${i + 1} · ${t.name}`;
    b.setAttribute('aria-label', `切换到 ${t.name}`);
    b.style.background = `linear-gradient(135deg, ${t.page[0]}, ${t.accent})`;
    b.addEventListener('click', () => applyTheme(i));
    palettesEl.appendChild(b);
  });
}

let sharedDecor=null, sharedTheme = null, sharedPlan = null, personalTheme = null, editor, outline;
/* A room member broadcast a new shared layout: re-apply it live. */
function applySharedPlan(plan, decor) {
  if (!sharedTheme) return;
  sharedPlan = plan ?? originalPlan(sharedTheme);
  sharedDecor = decor ? finish(decor) : sharedDecor;
  applyTheme(THEMES.findIndex(t => t.id === sharedTheme));
}

function applyTheme(index) {
  if (editor?.active) return;
  if (sharedTheme && THEMES[index]?.id !== sharedTheme) {
    showHint('同房时使用小屋的主题，离开后可以切换');
    return;
  }
  activeIndex = clamp(index, 0, THEMES.length - 1);
  activeTheme = THEMES[activeIndex];
  document.documentElement.style.setProperty('--ink', '#5b463e');

  document.title = `${activeTheme.name} · 3D 像素小屋`;
  [...palettesEl.children].forEach((el, i) => el.classList.toggle('active', i === activeIndex));
  history.replaceState(null, '', `?theme=${activeTheme.id}`);
  buildRoom(activeTheme);
  resize();
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    canvas.animate([{opacity:0.5},{opacity:1}],{duration:360,easing:'ease-out'});
  }
}

/* ------------------------------------------------------------------ */
/*  input: orbit + zoom + keys                                         */
/* ------------------------------------------------------------------ */

function setupInput() {
  const dist = () => {
    const p = [...pointerMap.values()];
    return Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
  };
  let press = null;
  const floorAt=(x,y)=>{
    setRay(x,y);
    return raycaster.ray.intersectPlane(floorPlane,floorHit)?.clone();
  };

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointerMap.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.classList.add('dragging');
    if (pointerMap.size === 2) pinchStart = dist();
    if (pointerMap.size === 1) {
      if(editor.active){finishMotion();furniture.root.updateMatrixWorld(true);}
      const at=editor.active && floorAt(e.clientX,e.clientY);
      press = { at, item:at && furnitureIdAt()?.id, id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 };
    } else {
      editor.endDrag(true);
      press = null;
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if(editor.adding && pointerMap.size<=1){
      editor.hover(floorAt(e.clientX,e.clientY));
      return;
    }
    if (!pointerMap.has(e.pointerId)) return;
    const prev = pointerMap.get(e.pointerId);
    const cur = { x: e.clientX, y: e.clientY };
    pointerMap.set(e.pointerId, cur);
    if (press && press.id === e.pointerId) {
      press.moved = Math.max(press.moved, Math.hypot(cur.x - press.x, cur.y - press.y));
    }
    if (pointerMap.size === 1) {
      if(press?.item) {
        if(!editor.dragging && press.moved>5) {
          finishMotion();
          if(!editor.startDrag(press.item,press.at)) press.item=null;
        }
        if(editor.dragging) editor.moveDrag(floorAt(cur.x,cur.y));
        if(press.item)return;
      }
      orbit.tTheta = clamp(orbit.tTheta - (cur.x - prev.x) * 0.0065, THETA_MIN, THETA_MAX);
      orbit.tPhi = clamp(orbit.tPhi - (cur.y - prev.y) * 0.0055, rad(16), rad(84));
    } else if (pointerMap.size === 2 && pinchStart > 0) {
      const d = dist();
      orbit.tZoom = clamp(orbit.tZoom * (d / pinchStart), 0.68, 2.0);
      pinchStart = d;
    }
  });

  canvas.addEventListener('pointerleave',()=>{if(!pointerMap.size)editor.hover(null);});
  const endPointer = (e) => {
    pointerMap.delete(e.pointerId);
    if (pointerMap.size < 2) pinchStart = 0;
    if (pointerMap.size === 0) canvas.classList.remove('dragging');
  };
  canvas.addEventListener('pointerup', (e) => {
    const p = press && press.id === e.pointerId ? press : null;
    const single = pointerMap.size === 1;
    endPointer(e);
    if(p && single && editor.adding) editor.tap(null,floorAt(e.clientX,e.clientY));
    else if(editor.dragging) editor.endDrag(false);
    else if (p && single && p.moved < 7 && performance.now() - p.t < 450) {
      handleTapAt(e.clientX, e.clientY);
    }
    if (p) press = null;
  });
  canvas.addEventListener('pointercancel', (e) => {
    editor.endDrag(true);
    endPointer(e);
    if (press && press.id === e.pointerId) press = null;
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    orbit.tZoom = clamp(orbit.tZoom * Math.exp(-e.deltaY * 0.0011), 0.68, 2.0);
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.target.closest?.('input,textarea,select,[contenteditable]')) return;
    const key = e.key.toLowerCase();
    if (!editor?.active) {
      if (['w', 'a', 's', 'd'].includes(key)) {
        e.preventDefault();
        if (!moveKeys.has(key)) { moveKeys.add(key); interruptForMove(); }
        return;
      }
      if (key === ' ' || e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) jumpByKey();
        return;
      }
    }
    if (['q','e'].includes(key) && !editor.active) {
      orbit.tTheta=clamp(orbit.tTheta+rad(key==='q'?-15:15),THETA_MIN,THETA_MAX);
    } else if (e.key >= '1' && e.key <= '5') {
      applyTheme(Number(e.key) - 1);
    } else if (e.key === 'ArrowLeft') {
    orbit.tTheta = clamp(orbit.tTheta + rad(12), THETA_MIN, THETA_MAX);
    } else if (e.key === 'ArrowRight') {
    orbit.tTheta = clamp(orbit.tTheta - rad(12), THETA_MIN, THETA_MAX);
    } else if (e.key === 'ArrowUp') {
    orbit.tPhi = clamp(orbit.tPhi - rad(6), rad(16), rad(84));
    } else if (e.key === 'ArrowDown') {
    orbit.tPhi = clamp(orbit.tPhi + rad(6), rad(16), rad(84));
    } else if (key === 'r') {
      resetView();
    } else if (key === 'f' && !editor.active) {
      fireworks?.trigger();
    } else if (key === 'h') {
      hintEl.style.display = hintEl.style.display === 'none' ? '' : 'none';
    }
  });
  window.addEventListener('keyup', (e) => {
    moveKeys.delete(e.key.toLowerCase());
  });
  window.addEventListener('blur', () => moveKeys.clear());
}

function resetView() {
  TARGET.copy(HOME_TARGET);
  orbit.tTheta = rad(38);
  orbit.tPhi = rad(58);
  orbit.tZoom = 1.0;
}

/* ------------------------------------------------------------------ */
/*  interaction: select a pet, walk to a tile, double-click furniture  */
/* ------------------------------------------------------------------ */

let navigation;
let navObstacles = [];
function rebuildNavigation() {
  navObstacles = furniture ? furniture.obstacles() : [];
  navigation = createNavigation(navObstacles);
}
const landings = new Map();
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.03);
const floorHit = new THREE.Vector3();

let hintBase = '';
let hintTimer = 0;
let lastTap = null;
let generation = 0;
const tweens = [];
let boxOccupant = null;
let boxBusy = false;
let busyAnimal = null;
const perched = new Map(); // animal kind -> furniture id (bed / armchair / stool / cushion)
let climbBusy = false;
let moveBusy = false;

const SEAT_NAMES = { desk:'书桌', table:'茶几', bed: '床', armchair: '扶手椅', stool: '圆凳', cushion: '坐垫', cushion2: '坐垫' };

const easeInOut = (p) => (p < 0.5 ? 2 * p * p : 1 - ((-2 * p + 2) ** 2) / 2);

function showHint(text, ms = 2200) {
  if (!hintEl) return;
  if (!hintBase) hintBase = hintEl.textContent;
  hintEl.textContent = text;
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => {
    hintEl.textContent = hintBase;
  }, ms);
}

function tween(ms, fn) {
  return new Promise((resolve) => {
    tweens.push({ t0: performance.now(), ms, fn, resolve });
  });
}

function cancelTweens() {
  while (tweens.length) {
    const tw = tweens.pop();
    tw.resolve(false);
  }
}

function updateTweens(now) {
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i];
    const p = Math.min(1, Math.max(0, (now - tw.t0) / tw.ms));
    tw.fn(p);
    if (p >= 1) {
      tweens.splice(i, 1);
      tw.resolve(true);
    }
  }
}

function cancelInteraction() {
  generation += 1;
  queued?.resolve(false);
  queued=occupiedId=null;
  nameTag.hidden=true;
  running=false;
  cancelTweens();
  boxOccupant = null;
  boxBusy = false;
  busyAnimal = null;
  perched.clear();
  landings.clear();
  climbBusy = false;
  moveBusy = false;
  lastTap = null;
}


function setRay(cx, cy) {
  const rect = canvas.getBoundingClientRect();
  ndc.x = ((cx - rect.left) / rect.width) * 2 - 1;
  ndc.y = -((cy - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(ndc, camera);
}

function furnitureIdAt() {
  if (!furniture) return null;
  const hits = raycaster.intersectObject(furniture.root, true);
  for (const hit of hits) {
    let o = hit.object;
    while (o && o !== furniture.root) {
      if (o.visible && o.userData && o.userData.id) return { id: o.userData.id, dist: hit.distance };
      o = o.parent;
    }
  }
  return null;
}

function animalAt() {
  if (!animals) return null;
  const hits = raycaster.intersectObjects(animals.sprites(), false);
  if (!hits.length) return null;
  const sprite = hits[0].object;
  return { kind: sprite.userData && sprite.userData.animal, dist: hits[0].distance };
}

function tapPick(cx, cy) {
  setRay(cx, cy);
  const pet = animalAt();
  const peer = peers?.pick(raycaster);
  const furn = furnitureIdAt();
  if (pet && (!peer || pet.dist <= peer.dist + 0.02) && (!furn || pet.dist <= furn.dist + 0.02)) {
    return { type: 'animal', kind: pet.kind };
  }
  if (peer && (!furn || peer.dist <= furn.dist + 0.02)) return { type: 'peer', pid: peer.pid };
  if (furn) {
    if (furniture.getItem(furn.id).userData.type==='rug' && raycaster.ray.intersectPlane(floorPlane, floorHit)) {
      return { type: 'rug', x: floorHit.x, z: floorHit.z };
    }
    return { type: 'furniture', id: furn.id };
  }
  if (raycaster.ray.intersectPlane(floorPlane, floorHit)) {
    return { type: 'floor', x: floorHit.x, z: floorHit.z };
  }
  return { type: 'none' };
}

// Keep one pending destination. Ground travel is interrupted immediately.
// An airborne cat finishes the arc before starting toward the newest goal.
let queued=null, running=false, occupiedId=null;
const nameTag=document.getElementById('cat-name');
let nameDeadline=0;
function showName(){
  const name=nameTag.dataset.player || document.getElementById('nickname').value.trim() || '青柠猫';
  if(!nameTag.hidden) nameTag.getAnimations().forEach(a=>a.currentTime=0);
  nameTag.textContent=name;
  nameDeadline=performance.now()+2400;
  nameTag.hidden=false;
  dirty=true;
}
function updateName(now) {
  if(nameTag.hidden) return;
  const s=animals.getState('cat');
  if(!s.visible || now>=nameDeadline || editor.active) {nameTag.hidden=true;return;}
  const height = ['loaf','sleep'].includes(s.pose)?0.74:0.95;
  const v=new THREE.Vector3(s.x,s.y+height/Math.sin(orbit.phi),s.z).project(camera);
  nameTag.style.left=(v.x+1)*innerWidth/2+'px';
  nameTag.style.top=(1-v.y)*innerHeight/2+'px';
}

function schedule(action){
  if(!animals || editor?.active) return Promise.resolve(false);
  return new Promise(resolve=>{
    queued?.resolve(false);
    queued={...action,resolve};
    animals.stop('cat');
    if(!running) drain(generation);
  });
}
async function drain(g){
  running=true;
  while(queued && generation===g){
    const action=queued;
    queued=null;
    try { action.resolve(await perform(action,g)); }
    catch (error) {action.resolve(false);console.error(error);}
    finally {
      if(g===generation) {
        boxBusy=moveBusy=climbBusy=false;
        busyAnimal=null;
      }
    }
  }
  if(g===generation) running=false;
}
function walkSelectedTo(x,z){return schedule({type:'walk',x,z});}
function toggleBoxAction(id=occupiedId||'box'){return schedule({type:'box',id});}

const jumpHeight=(p,floor,top)=>floor+(top-floor)*(1-(1-p)**5)+Math.sin(p*Math.PI)*0.63;
const jumpTravel=p=>easeInOut(Math.max(0,(p-0.24)/0.76));

async function arc(from,to,up) {
  animals.freeze('cat',true);
  const ground=up?from:to, top=up?to:from;
  return tween(495,p=>{
    const t=up?p:1-p, e=jumpTravel(t);
    animals.place('cat',ground.x+(top.x-ground.x)*e,ground.z+(top.z-ground.z)*e,{
      y:jumpHeight(t,ground.y,top.y),frozen:true,visible:true
    });
    dirty=true;
  });
}

async function lids(id,open,emit=true){
  const start=furniture.getBoxOpen(id);
  if(start===open) return true;
  if(emit) studyApi?.reportInteract({kind:'box',id,value:open?1:0});
  return tween(620,p=>{
    furniture.setBoxOpen(start+(open-start)*p,id);
    dirty=true;
  });
}

function applyInteract(evt, fromSelf=false) {
  if(!evt || !furniture) return;
  if(!fromSelf && roomState && evt.pid===selfId) return;
  if(evt.kind==='lamp') {
    furniture.setLampOn(!!evt.value,evt.id);
    dirty=true;
  } else if(evt.kind==='box') {
    lids(evt.id,Number(evt.value)>0.5,false);
  } else if(evt.kind==='hop') {
    peers?.hop(evt.pid);
  }
}

function syncRoomMusic(music) {
  musicCtl?.apply(music);
  furniture?.setPlayerPlaying?.(!!music?.playing);
  dirty = true;
}

function syncRoomVideo(video) {
  videoCtl?.apply(video);
  dirty = true;
}

function toggleVideoByTv() {
  if (!videoCtl || !studyApi) return;
  const st = videoCtl.state;
  if (!st.listLength) {
    showHint('放映单还是空的，先加个 B 站视频吧');
    studyApi.openSheet('video');
    return;
  }
  const done = (msg) => () => showHint(msg);
  const fail = (e) => showHint((e && e.message) || '操作失败');
  if (st.playing) studyApi.actVideo('pause', {}).then(done('已暂停')).catch(fail);
  else studyApi.actVideo('play', {}).then(done('开始播放')).catch(fail);
}

/* Screen-space rectangle of the diorama: fireworks stay in the sky outside it. */
const SKY_ROOM_CORNERS = [
  [-6.32, -0.3, -5.35], [6.02, -0.3, -5.35], [6.02, -0.3, 5.02], [-6.32, -0.3, 5.02],
  [-6.32, 7.02, -5.35], [6.02, 7.02, -5.35], [-6.32, 7.02, 5.02],
];
const skyProj = new THREE.Vector3();
function convexHull(points) {
  const pts = points.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  if (pts.length <= 2) return pts;
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower = [];
  for (const pt of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pt) <= 0) lower.pop();
    lower.push(pt);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const pt = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pt) <= 0) upper.pop();
    upper.push(pt);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}
/* Screen-space silhouette of the diorama: fireworks stay in the sky outside it. */
function roomScreenHull() {
  if (!camera) return null;
  camera.updateMatrixWorld();
  const rect = canvas.getBoundingClientRect();
  const pts = [];
  for (const [x, y, z] of SKY_ROOM_CORNERS) {
    skyProj.set(x, y, z).project(camera);
    pts.push({
      x: rect.left + ((skyProj.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - skyProj.y) / 2) * rect.height,
    });
  }
  return convexHull(pts);
}
function roomScreenBounds() {
  const hull = roomScreenHull();
  if (!hull || !hull.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const pt of hull) {
    if (pt.x < x0) x0 = pt.x;
    if (pt.x > x1) x1 = pt.x;
    if (pt.y < y0) y0 = pt.y;
    if (pt.y > y1) y1 = pt.y;
  }
  return { x0, y0, x1, y1 };
}

function launchSkyFireworkAt(cx, cy) {
  return fireworks ? fireworks.launchAt(cx, cy, { sync: true }) : null;
}

const tvCorner = new THREE.Vector3();
const tvCamPos = new THREE.Vector3();
const tvNormal = new THREE.Vector3();
const tvCenter = new THREE.Vector3();

function hideTvOverlay() {
  fgActive = false;
  videoCtl?.placeScreen(null, false);
}

/* Project the TV quad for the DOM overlay and set a world-space clipping
   plane at the glass. The transparent #fg WebGL layer above the iframe
   redraws only geometry on the camera side of that plane, so walls, trim,
   curtains, furniture and pets occlude the video pixel-by-pixel instead of
   disappearing behind a foreign DOM compositor layer. */
function updateTvScreen() {
  if (!videoCtl || !furniture) { fgActive = false; return; }
  const corners = furniture.getScreenCorners?.('tv');
  if (!corners) { hideTvOverlay(); return; }
  const [c0, c1, c2, c3] = corners;
  // normal = (BL - TL) x (TR - TL), pointing out of the glass into the room.
  const ax = c3.x - c0.x, ay = c3.y - c0.y, az = c3.z - c0.z;
  const bx = c1.x - c0.x, by = c1.y - c0.y, bz = c1.z - c0.z;
  tvNormal.set(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
  if (tvNormal.lengthSq() < 1e-8) { hideTvOverlay(); return; }
  tvNormal.normalize();
  tvCenter.set((c0.x + c2.x) / 2, (c0.y + c2.y) / 2, (c0.z + c2.z) / 2);
  camera.getWorldPosition(tvCamPos);
  if (tvNormal.dot(tvCamPos.sub(tvCenter)) <= 0.02) { hideTvOverlay(); return; }
  const rect = canvas.getBoundingClientRect();
  const pts = [];
  for (const c of corners) {
    tvCorner.copy(c).project(camera);
    // Off-screen or wildly out-of-range corners mean a pathological angle;
    // hide the overlay rather than stretch a huge rectangle across the room.
    if (tvCorner.z < -1 || tvCorner.z > 1
      || Math.abs(tvCorner.x) > 1.35 || Math.abs(tvCorner.y) > 1.35) {
      hideTvOverlay();
      return;
    }
    pts.push({
      x: rect.left + ((tvCorner.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - tvCorner.y) / 2) * rect.height,
    });
  }
  fgClipPlane?.setFromNormalAndCoplanarPoint(tvNormal, tvCenter);
  fgActive = !!fgClipPlane;
  videoCtl.placeScreen(pts, true, pts);
}

/* Each WebGL context owns its own shadow render target. Swap the light's
   shadow.map pointer before rendering on the foreground context so neither
   renderer ever binds a texture from the other context. */
const shadowMaps = new WeakMap();
function swapShadowMaps(foreground) {
  for (const light of shadowLights) {
    let pair = shadowMaps.get(light);
    if (!pair) { pair = { bg: light.shadow.map, fg: null }; shadowMaps.set(light, pair); }
    if (foreground) { pair.bg = light.shadow.map; light.shadow.map = pair.fg; }
    else { pair.fg = light.shadow.map; light.shadow.map = pair.bg; }
  }
}
function collectShadowLights() {
  shadowLights = [];
  scene?.traverse((o) => { if (o.isLight && o.castShadow && o.shadow) shadowLights.push(o); });
}

function toggleMusicByPlayer() {
  if (!musicCtl || !studyApi) return;
  const st = musicCtl.state;
  if (!st.listLength) {
    showHint('播放列表还是空的，先加几首歌吧');
    studyApi.openSheet('music');
    return;
  }
  if (st.blocked) { musicCtl.resumeFromGesture(); return; }
  const done = (msg) => () => showHint(msg);
  const fail = (e) => showHint((e && e.message) || '操作失败');
  if (st.playing) studyApi.actMusic('pause', {}).then(done('已暂停')).catch(fail);
  else studyApi.actMusic('play', {}).then(done('开始播放')).catch(fail);
}

function applySharedInteractions(map) {
  for(const [key,value] of Object.entries(map||{})) {
    const [kind,...rest]=key.split(':');
    applyInteract({kind,id:rest.join(':'),value});
  }
}
function boxTop(id) {
  const p=furniture.getItem(id).position;
  return {x:p.x,z:p.z,y:1.63};
}
async function dip(id,enter) {
  const top=boxTop(id);
  return tween(385,p=>{
    const depth=easeInOut(enter?p:1-p);
    animals.place('cat',top.x,top.z,{y:top.y-1.5*depth,visible:true,frozen:true});
    dirty=true;
  });
}
async function exitBox(id,g) {
  let landing=landings.get(id);
  if(!landing) {
    landing=furniture.getApproach(id);
    if(!landing) {
      const item=furniture.getItem(id);
      landing=navigation.nearest({x:item.position.x,z:item.position.z});
    }
  }
  if(!landing) return false;
  if(!await lids(id,1) || g!==generation) return false;
  if(!await dip(id,false) || g!==generation) return false;
  if(!await arc(boxTop(id),landing,false) || g!==generation) return false;
  animals.place('cat',landing.x,landing.z,{frozen:false,visible:true});
  boxOccupant=occupiedId=null;
  return true;
}

/* ---- direct control: WASD walking with real collision, Space to jump ---- */

let driving = false;
/* Exact oriented-volume test shared with the click-to-walk navigator.
   `footY` lets a cat fly *over* a low piece while still blocking its side
   below that piece's top height. */
function blockedAt(x, z, footY = 0.032) {
  return blockedBy(x, z, navObstacles, CAT_RADIUS, footY);
}
/* Recover if a cat ever ends up embedded (e.g. furniture moved under it). */
function resolveCatPosition(st) {
  if (!st || !animals || !navObstacles.length) return false;
  const r = resolvePosition(st.x, st.z, navObstacles, CAT_RADIUS, ROOM_BOUNDS, st.y);
  if (!r.moved) return false;
  animals.place('cat', r.x, r.z, {
    y: st.y, seat: st.seat, frozen: st.frozen,
    visible: st.visible, facing: st.facingLeft,
  });
  dirty = true;
  return true;
}
function interruptForMove() {
  if (!animals || editor?.active || !furniture || occupiedId) return;
  // A click-to-walk in progress is taken over immediately.
  queued?.resolve(false); queued = null;
  animals.stop('cat');
}
function jumpByKey() {
  if (!animals || !furniture || editor?.active || occupiedId) return;
  // Real physics: gravity arc, full air control, land on the floor or on any
  // furniture top underneath (so a chair can hop onto the desk).
  if (running || tweens.length || climbBusy || queued || transition) return;
  const st = animals.getState('cat');
  if (!st || !st.visible || catPhys.air) return;
  finishMotion();
  perched.delete('cat');
  catPhys.air = true;
  catPhys.vy = JUMP_V;
  animals.drive('cat', st.x, st.z, st.facingLeft, { y: st.y, air: true });
  dirty = true;
}

/* Physics for the cat's jump: JUMP_V gives ~1.55m of apex with GRAVITY, enough
   to reach every seat from the floor except the desk — hop up via a chair. */
const GRAVITY = 15, JUMP_V = 6.8, GROUND_Y = 0.032;
const catPhys = { air: false, vy: 0 };

/* Highest walkable surface under (x, z) at or below `fromY`; the floor always exists. */
function supportAt(x, z, fromY) {
  let best = { y: GROUND_Y, id: null, seat: null };
  for (const id of furniture.list()) {
    const surf = furniture.getSurface(id);
    if (!surf) continue;
    const spot = furniture.clampToTop(id, x, z);
    if (!spot?.inside) continue;
    if (surf.y <= fromY + 0.02 && surf.y > best.y) best = { y: surf.y, id, seat: surf.type };
  }
  return best;
}

function updateJumpPhysics(dt) {
  if (!catPhys.air || !animals || !furniture || editor?.active) return;
  const st = animals.getState('cat');
  if (!st) { catPhys.air = false; return; }
  catPhys.vy -= GRAVITY * dt;
  const ny = st.y + catPhys.vy * dt;
  const support = supportAt(st.x, st.z, st.y);
  if (catPhys.vy <= 0 && ny <= support.y) {
    // Touchdown on the floor or on whatever furniture top is underneath.
    // Resolve against solid volumes first so a landing can never embed the
    // cat inside a chair arm, coffee table or cabinet side.
    catPhys.air = false;
    catPhys.vy = 0;
    const topSpot = support.id
      ? resolvePosition(st.x, st.z, navObstacles, CAT_RADIUS, ROOM_BOUNDS, support.y)
      : null;
    const canPerch = topSpot && furniture.clampToTop(support.id, topSpot.x, topSpot.z)?.inside;
    if (canPerch) {
      perched.set('cat', support.id);
      landings.set(support.id, { x: topSpot.x, y: GROUND_Y, z: topSpot.z });
      animals.place('cat', topSpot.x, topSpot.z, { y: support.y, seat: support.seat, frozen: false });
    } else {
      const floorSpot = resolvePosition(st.x, st.z, navObstacles, CAT_RADIUS, ROOM_BOUNDS, GROUND_Y);
      perched.delete('cat');
      animals.place('cat', floorSpot.x, floorSpot.z, { y: GROUND_Y, frozen: false });
    }
    dirty = true;
    return;
  }
  animals.drive('cat', st.x, st.z, st.facingLeft, { y: ny, air: true });
  dirty = true;
}
function releaseDrive() {
  if (!driving) return;
  driving = false;
  animals?.rest?.('cat');
  dirty = true;
}
function edgeLanding(edge, mx, mz) {
  const qx = clamp(edge.x + mx * 1.25, ROOM_BOUNDS.left, ROOM_BOUNDS.right);
  const qz = clamp(edge.z + mz * 1.25, ROOM_BOUNDS.back, ROOM_BOUNDS.front);
  const near = navigation.nearest({ x: qx, z: qz });
  if (!near || Math.hypot(near.x - qx, near.z - qz) > 1.15) return null;
  return near;
}
function updateDirectMove(now, dt) {
  if (!animals || !furniture || editor?.active) { releaseDrive(); return; }
  if (!occupiedId && !catPhys.air && !running && !tweens.length) {
    const cur = animals.getState('cat');
    if (cur?.visible && resolveCatPosition(cur)) {
      const after = animals.getState('cat');
      const perchId = perched.get('cat');
      if (perchId && !furniture.clampToTop(perchId, after.x, after.z)?.inside) {
        perched.delete('cat');
        catPhys.air = true;
        catPhys.vy = 0;
        animals.drive('cat', after.x, after.z, after.facingLeft, { y: after.y, air: true });
      }
    }
  }
  const fwd = (moveKeys.has('w') ? 1 : 0) - (moveKeys.has('s') ? 1 : 0);
  const strafe = (moveKeys.has('d') ? 1 : 0) - (moveKeys.has('a') ? 1 : 0);
  if (!fwd && !strafe) { releaseDrive(); return; }
  if (occupiedId) return;
  const st0 = animals.getState('cat');
  if (catPhys.air) {
    // Full air control above furniture tops; the sides of taller solids still
    // block horizontal travel at lower altitudes.
    const theta = orbit.theta;
    const sin = Math.sin(theta), cos = Math.cos(theta);
    let mx = -sin * fwd + cos * strafe;
    let mz = -cos * fwd - sin * strafe;
    const len = Math.hypot(mx, mz) || 1;
    mx /= len; mz /= len;
    const step = 2.35 * Math.min(0.05, Math.max(0.001, dt));
    let nx = clamp(st0.x + mx * step, ROOM_BOUNDS.left, ROOM_BOUNDS.right);
    let nz = clamp(st0.z + mz * step, ROOM_BOUNDS.back, ROOM_BOUNDS.front);
    if (blockedAt(nx, nz, st0.y)) {
      if (!blockedAt(nx, st0.z, st0.y)) nz = st0.z;
      else if (!blockedAt(st0.x, nz, st0.y)) nx = st0.x;
      else { nx = st0.x; nz = st0.z; }
    }
    const screenDx = mx * cos - mz * sin;
    const facingLeft = Math.abs(screenDx) > 0.08 ? screenDx < 0 : st0.facingLeft;
    animals.drive('cat', nx, nz, facingLeft, { y: st0.y, air: true });
    driving = true;
    dirty = true;
    return;
  }
  if (running || tweens.length) {
    if (!driving) {
      queued?.resolve(false); queued = null;
      animals.stop('cat');
    }
    return;
  }
  const theta = orbit.theta;
  const sin = Math.sin(theta), cos = Math.cos(theta);
  let mx = -sin * fwd + cos * strafe;
  let mz = -cos * fwd - sin * strafe;
  const len = Math.hypot(mx, mz) || 1;
  mx /= len; mz /= len;
  const st = animals.getState('cat');
  if (!st || !st.visible) return;
  const step = 2.35 * Math.min(0.05, Math.max(0.001, dt));
  const screenDx = mx * cos - mz * sin;
  const facingLeft = Math.abs(screenDx) > 0.08 ? screenDx < 0 : st.facingLeft;

  const perchId = perched.get('cat');
  if (perchId) {
    // Roam freely on top of the furniture. Walking off an edge with reachable
    // floor nearby hops down there; walls/headboards just stop the cat at the edge.
    const surface = furniture.getSurface(perchId);
    const area = furniture.getTopArea(perchId);
    if (surface && area) {
      const spot = furniture.clampToTop(perchId, st.x + mx * step, st.z + mz * step);
      if (spot && spot.inside) {
        animals.drive('cat', spot.x, spot.z, facingLeft, { y: surface.y, seat: surface.type });
        driving = true;
        dirty = true;
        return;
      }
      if (spot) {
        const landing = edgeLanding(spot, mx, mz);
        if (landing) {
          // Walk off the edge: a real fall with gravity, steered by the keys.
          perched.delete('cat');
          catPhys.air = true;
          catPhys.vy = 0;
          animals.drive('cat', spot.x + mx * 0.2, spot.z + mz * 0.2, facingLeft, { y: surface.y, air: true });
          driving = true;
          dirty = true;
          return;
        }
        animals.drive('cat', spot.x, spot.z, facingLeft, { y: surface.y, seat: surface.type });
        driving = true;
        dirty = true;
        return;
      }
    }
    // No walkable area left (blocked by a wall/headboard): just a tiny hop.
    catPhys.air = true;
    catPhys.vy = JUMP_V * 0.55;
    animals.drive('cat', st.x, st.z, facingLeft, { y: st.y, air: true });
    return;
  }

  let nx = clamp(st.x + mx * step, ROOM_BOUNDS.left, ROOM_BOUNDS.right);
  let nz = clamp(st.z + mz * step, ROOM_BOUNDS.back, ROOM_BOUNDS.front);
  // Furniture has a real collision volume: slide along it instead of walking through.
  if (blockedAt(nx, nz, st.y)) {
    if (!blockedAt(nx, st.z, st.y)) nz = st.z;
    else if (!blockedAt(st.x, nz, st.y)) nx = st.x;
    else { nx = st.x; nz = st.z; }
  }
  animals.drive('cat', nx, nz, facingLeft, null);
  driving = true;
  dirty = true;
}

const JUMP_EDGE = 0.92;
function jumpTarget(skipId) {
  const ground = animals.getState('cat');
  if (!ground) return null;
  let best = null;
  for (const id of furniture.list()) {
    if (id === skipId) continue;
    const item = furniture.getItem(id);
    const surface = furniture.getSurface(id);
    const def = furniture.layout.find((i) => i.id === id);
    const fp = def && (def.fp || FURNITURE_FOOTPRINTS[def.type]);
    if (!item || !surface || !def || !fp) continue;
    const c = Math.cos(item.rotation.y), s = Math.sin(item.rotation.y);
    const dx = ground.x - item.position.x, dz = ground.z - item.position.z;
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    const edge = fp.shape === 'circle'
      ? Math.max(0, Math.hypot(lx, lz) - fp.r)
      : Math.hypot(Math.max(0, Math.abs(lx) - fp.hx), Math.max(0, Math.abs(lz) - fp.hz));
    if (edge > JUMP_EDGE) continue;
    if (!best || edge < best.edge) best = { id, edge, surface };
  }
  return best;
}

function approachPath(start,id) {
  const target=furniture.getSurfaceApproach(id)||furniture.getApproach(id);
  if(!target) return null;
  const path=navigation.route(start,target), end=path.at(-1);
  if(end && Math.hypot(end.x-target.x,end.z-target.z)<=1) return path;
  // A chair or a wall may block the original takeoff spot after decorating.
  const obj=furniture.getItem(id);
  const type=obj.userData.type;
  const [w,h]=({bed:[2.4,2.77],desk:[2.65,1.68],armchair:[2,2],box:[1.86,1.68]})[type]||[1.65,1.65];
  const candidates=[[0,h],[-w,0],[w,0],[0,-h]].map(([x,z])=>obj.localToWorld(new THREE.Vector3(x,0,z)));
  for(const p of candidates.sort((a,b)=>a.distanceToSquared(start)-b.distanceToSquared(start))){
    const route=navigation.route(start,p), last=route.at(-1);
    if(last && Math.hypot(last.x-p.x,last.z-p.z)<0.6) return route;
  }
  return null;
}
async function perform(action,g){
  const {type,id}=action;
  if(id && !furniture.getItem(id)) return false;
  boxBusy=!!occupiedId || type==='box' || type==='lid';
  busyAnimal=boxBusy?'cat':null;
  if(type==='lid' && id!==occupiedId) return lids(id,1-furniture.getBoxOpen(id));
  if(occupiedId) {
    const outOnly=id===occupiedId;
    if(!await exitBox(occupiedId,g) || g!==generation || queued) return false;
    if(outOnly) {showHint('从纸箱里出来啦');return true;}
  }
  const cur=perched.get('cat');
  climbBusy=type==='seat' || type==='jump';
  if(cur && id===cur) return animals.hop('cat',0.14);
  if(cur) {
    moveBusy=true;
    let land=action.landing || landings.get(cur);
    if(!land) {
      const surf=furniture.getSurface(cur);
      land=furniture.getSurfaceApproach(cur) || (surf && navigation.nearest({x:surf.x,z:surf.z})) || null;
    }
    if(!land || !await arc(animals.getState('cat'),land,false) || g!==generation) { moveBusy=false; return false; }
    perched.delete('cat');
    animals.place('cat',land.x,land.z,{frozen:false});
    moveBusy=false;
    if(queued) return false;
  }
  if(type==='jump') {
    // Space: hop up onto the nearest piece of furniture within reach, or a little
    // hop in place when there is nothing to climb.
    const ground=animals.getState('cat');
    const target=action.off ? null : jumpTarget(cur);
    if(target) {
      const spot=furniture.clampToTop(target.id,ground.x,ground.z);
      const dest=spot ? { ...target.surface, x: spot.x, z: spot.z } : target.surface;
      landings.set(target.id,ground);
      if(!await arc(ground,dest,true) || g!==generation) return false;
      perched.set('cat',target.id);
      animals.place('cat',dest.x,dest.z,{y:dest.y,frozen:false,seat:dest.type});
      showHint('青柠猫跳上'+(SEAT_NAMES[target.surface.type]||'家具')+'啦');
      return true;
    }
    animals.hop('cat',0.24,460);
    return true;
  }
  const start=animals.getState('cat');
  const path=type==='walk'?navigation.route(start,action):approachPath(start,id);
  if(!path?.length) {showHint('这里走不过去，换个位置试试');return false;}
  for(const p of path) {
    if(g!==generation || queued || !await animals.moveTo('cat',p.x,p.z)) return false;
  }
  if(g!==generation || queued) return false;
  if(type==='walk') return true;
  const ground=animals.getState('cat');
  landings.set(id,ground);
  if(type==='box'){
    if(!await lids(id,1) || g!==generation || queued) return false;
    if(!await arc(ground,boxTop(id),true) || g!==generation) return false;
    if(!await dip(id,true) || g!==generation) return false;
    animals.hide('cat',true);
    if(!await lids(id,0) || g!==generation) return false;
    boxOccupant='cat';
    occupiedId=id;
    showHint('钻进纸箱里啦');
    return true;
  }
  const seat=furniture.getSurface(id);
  const spot=seat ? furniture.clampToTop(id, ground.x, ground.z) : null;
  const dest=spot ? { ...seat, x: spot.x, z: spot.z } : seat;
  if(!dest || !await arc(ground,dest,true) || g!==generation) return false;
  perched.set('cat',id);
  animals.place('cat',dest.x,dest.z,{y:dest.y,frozen:false,seat:dest.type});
  showHint('青柠猫跳上'+(SEAT_NAMES[dest.type]||'家具')+'啦');
  return true;
}

function handleTapAt(cx,cy) {
  if(!animals || !furniture) return;
  if(editor.active) {
    setRay(cx,cy);
    editor.tap(furnitureIdAt()?.id,raycaster.ray.intersectPlane(floorPlane,floorHit));
    return;
  }
  const hit=tapPick(cx,cy);
  const now=performance.now();
  const double=lastTap && lastTap.id===hit.id && lastTap.type===hit.type &&
    now-lastTap.t<360 && Math.hypot(cx-lastTap.x,cy-lastTap.y)<28;
  const tap={t:now,x:cx,y:cy,type:hit.type,id:hit.id??hit.pid};
  lastTap=double?null:tap;
  if(hit.type==='peer') {
    const player=roomState?.players?.find(p=>p.id===hit.pid);
    peers?.showCard(hit.pid,player);
    if(double) { peers?.hop(hit.pid); studyApi?.reportInteract({kind:'hop'}); }
    return;
  }
  if(hit.type==='animal'){
    showName();
    if(double) animals.hop('cat',0.22);
    return;
  }
  if(hit.type==='floor'||hit.type==='rug'){
    if(Math.abs(hit.x)<=5.9 && Math.abs(hit.z)<=4.95) walkSelectedTo(hit.x,hit.z);
    else launchSkyFireworkAt(cx, cy);
    return;
  }
  if(hit.type==='none'){ launchSkyFireworkAt(cx, cy); return; }
  if(hit.type!=='furniture')return;
  const part=furniture.getItem(hit.id).userData;
  const id=part.type==='deskDecor'?part.owner:hit.id;
  const type=furniture.getItem(id).userData.type;
  if(type==='box') {
    if(double) toggleBoxAction(id);
    else setTimeout(()=>{if(lastTap===tap) schedule({type:'lid',id});},365);
    return;
  }
  if(type==='lamp' || type==='floorLamp') {
    if(double) {
      const on=furniture.toggleLamp(id);
      studyApi?.reportInteract({kind:'lamp',id,value:on});
      showHint(on?'灯亮了':'灯关了');
    }
    return;
  }
  if(type==='recordPlayer') {
    if(double) toggleMusicByPlayer();
    else setTimeout(()=>{ if(lastTap===tap) studyApi?.openSheet('music'); }, 280);
    return;
  }
  if(type==='tv') {
    if(double) toggleVideoByTv();
    else setTimeout(()=>{ if(lastTap===tap) studyApi?.openSheet('video'); }, 280);
    return;
  }
  if(furniture.getSurface(id)) {
    if(!double) schedule({type:'seat',id});
    return;
  }
  if(double) {
    const message=models[furniture.layout.find(i=>i.id===id)?.file]?.message;
    if(message)showHint(message,3500);
    animals.hop('cat',0.16);
    return;
  }
  const ap=furniture.getApproach(id);
  if(ap)walkSelectedTo(ap.x,ap.z);
}
/* ---- pixel action bar for the cat ---- */
const PIXEL_ICONS = {
  pose_idle: [
    "..#....#..",
    "..##..##..",
    "..######..",
    "..#o##o#..",
    "..######..",
    "...####...",
    "..######..",
    "..##..##..",
    "..##..##..",
    "..##..##..",
  ],
  pose_sit: [
    "..#....#..",
    "..##..##..",
    "..######..",
    "..#o##o#..",
    "..######..",
    "...####...",
    "...####...",
    "..######..",
    ".########.",
    ".##.##.##.",
  ],
  pose_loaf: [
    "..........",
    "..#....#..",
    "..##..##..",
    "..######..",
    ".########.",
    ".#o####o#.",
    ".########.",
    ".########.",
    "..######..",
    "..........",
  ],
  pose_sleep: [
    "........Z.",
    ".......Z..",
    "..#....#..",
    "..##..##..",
    "..######..",
    ".########.",
    ".#------#.",
    ".########.",
    ".########.",
    "..######..",
  ],
  pose_jump: [
    "....##....",
    "...####...",
    "..######..",
    ".########.",
    "...####...",
    "...####...",
    "...####...",
    "...####...",
    "..........",
    "..........",
  ],
};
function pixelIconSvg(rows) {
  const w = rows[0].length, h = rows.length;
  let rects = '';
  rows.forEach((row, y) => {
    for (let x = 0; x < w; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      const fill = ch === 'o' || ch === '-' ? 'var(--ink)' : 'currentColor';
      rects += `<rect x="${x}" y="${y}" width="1" height="1" fill="${fill}"/>`;
    }
  });
  return `<svg viewBox="0 0 ${w} ${h}" width="22" height="22" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
}
const PET_ACTIONS = [
  { action: 'idle', label: '站立', icon: 'pose_idle' },
  { action: 'sit', label: '坐下', icon: 'pose_sit' },
  { action: 'loaf', label: '趴着', icon: 'pose_loaf' },
  { action: 'sleep', label: '睡觉', icon: 'pose_sleep' },
  { action: 'jump', label: '跳上去', icon: 'pose_jump' },
];
function buildPetBar() {
  const bar = document.getElementById('pet-bar');
  if (!bar) return;
  bar.replaceChildren(...PET_ACTIONS.map(({ action, label, icon }) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pet-btn';
    b.dataset.pose = action;
    b.title = label;
    b.setAttribute('aria-label', label);
    b.innerHTML = pixelIconSvg(PIXEL_ICONS[icon]);
    b.addEventListener('click', () => onPetAction(action));
    return b;
  }));
}
function onPetAction(action) {
  if (!animals || editor?.active) return;
  if (action === 'jump') { jumpByKey(); return; }
  if (occupiedId) return;
  queued?.resolve(false); queued = null;
  animals.stop('cat');
  const cur = animals.getState('cat')?.manualPose;
  animals.setPose('cat', cur === action ? null : action);
  dirty = true;
  updatePetBar();
}
function updatePetBar() {
  const bar = document.getElementById('pet-bar');
  if (!bar || !animals) return;
  const s = animals.getState('cat');
  if (!s) return;
  for (const btn of bar.querySelectorAll('.pet-btn')) {
    const want = btn.dataset.pose;
    const active = want !== 'jump' && s.manualPose === want;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
}

function init() {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, Math.max(1, window.devicePixelRatio || 1)));
  renderer.autoClear = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);

  // Transparent foreground layer above the DOM video iframe: same lighting and
  // shadows as the main pass, clipped to everything in front of the TV glass.
  fgRenderer = new THREE.WebGLRenderer({ canvas: fgCanvas, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  fgRenderer.setPixelRatio(Math.min(2, Math.max(1, window.devicePixelRatio || 1)));
  fgRenderer.autoClear = false;
  fgRenderer.shadowMap.enabled = true;
  fgRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
  fgRenderer.toneMapping = THREE.NoToneMapping;
  fgRenderer.outputColorSpace = THREE.SRGBColorSpace;
  fgRenderer.setClearColor(0x000000, 0);
  fgClipPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  fgRenderer.clippingPlanes = [fgClipPlane];

  scene = new THREE.Scene();
  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 140);

  buildPaletteUI();
  buildPetBar();
  setupInput();
  window.addEventListener('resize', resize);
  // Mobile browsers fold the URL bar away without always firing window resize;
  // the visual viewport always notices, keeping canvas and overlay in lockstep.
  window.visualViewport?.addEventListener('resize', resize);

  const wanted = new URLSearchParams(window.location.search).get('theme');
  const idx = THEMES.findIndex((t) => t.id === wanted);
  applyTheme(idx >= 0 ? idx : 0);

  // 底部不再常驻操作提示：hint 元素留作临时提示条（showHint），
  // 想恢复文案就在 scene.html 的 #hint 里写上文字即可。
  hintBase = hintEl.textContent;
  function mark(id) {
    if (outline) {
      scene.remove(outline);
      outline.dispose();
      outline=null;
    }
    const item = id && furniture.getItem(id);
    if (item) {
      outline = new THREE.BoxHelper(item,0xffc04b);
      outline.material.depthTest=false;
      outline.material.transparent=true;
      outline.renderOrder=10;
      scene.add(outline);
    }
    dirty=true;
  }
  editor = setupEditor({
    getTheme:()=>activeTheme, hint:showHint, mark,
    owner:id=>furniture.getItem(id)?.userData.owner||id,
    decorate:applyDecor,
    // Inside a room the host pushes the layout to everyone; solo just stores it.
    saveShared: (plan, decor) => roomState ? studyApi.actPlan(plan, decor) : Promise.resolve(),
    ghost:{
      show(entries,bad){ghost?.show(entries,bad);dirty=true;},
      clear(){ghost?.clear();dirty=true;},
    },
    grid(on){
      dismissGrid?.();
      ghost?.clear();
      ghost=on?makePreview(scene,activeTheme):null;
      dismissGrid=on?showGrid(scene):null;
      dirty=true;
    },
    preview(entries,id,bad) {
      updatePositions(furniture,entries,id);
      outline?.material.color.setHex(bad?0xe05346:0xffc04b);
      dirty=true;
    },
    draw(entries) {
      mark(null);
      cancelInteraction();
      finishMotion();
      if(entries.length===furniture.layout.length && entries.every(t=>furniture.getItem(t.id))) {
        if(editor.active) transition=moveItems(furniture,entries);
        else updatePositions(furniture,entries);
      } else {
        const old=furniture;
        furniture=buildFurniture(scene,activeTheme,entries,lighting?.windowTex);
        transition=transitionItems(old,furniture);
        if(!transition(performance.now()))transition=null;
      }
      lighting.furniture=furniture;
      furniture.setNight(1-lighting.state.daylight);
      rebuildNavigation();
      const spawn=navigation.nearest({x:-1.9,z:0.8});
      animals.place('cat',spawn?.x||0,spawn?.z||0,{visible:!!spawn&&!editor.active,frozen:false});
      dirty=true;
    },
    validPaths() {
      finishMotion();
      const start = navigation.nearest({x:-1.9,z:0.8});
      if (!start) return '请给猫留些空地';
      for (const id of furniture.list()) {
        if(furniture.getItem(id).userData.type!=='box' && !furniture.getSurface(id))continue;
        if(!approachPath(start,id)){
          const label=furniture.layout.find(i=>i.id===id)?.label;
          return '请给'+label+'留出起跳位置';
        }
      }
      return '';
    },
  });
  let selfRestoreDone = false, selfRestoreUntil = 0;
  // Coming back after a reload / hot update: the server kept our last reported
  // presence, so put our cat back where it was standing (or sitting).
  function tryRestoreSelf() {
    if (selfRestoreDone || !selfId || !roomState || !animals || !navigation || !furniture) return;
    if (performance.now() > selfRestoreUntil) { selfRestoreDone = true; return; }
    const me = roomState.players?.find((p) => p.id === selfId);
    const pr = me && me.presence;
    if (!pr) return;
    selfRestoreDone = true;
    const surface = pr.seat ? furniture.getSurface(pr.seat) : null;
    const spot = surface ? furniture.clampToTop(pr.seat, pr.x, pr.z) : null;
    if (surface && spot) {
      const safe = resolvePosition(spot.x, spot.z, navObstacles, CAT_RADIUS, ROOM_BOUNDS, surface.y);
      if (furniture.clampToTop(pr.seat, safe.x, safe.z)?.inside) {
        perched.set('cat', pr.seat);
        animals.place('cat', safe.x, safe.z, { y: surface.y, visible: true, frozen: false, seat: surface.type, facing: !!pr.facingLeft });
      } else {
        const ground = resolvePosition(pr.x, pr.z, navObstacles, CAT_RADIUS, ROOM_BOUNDS, GROUND_Y);
        animals.place('cat', ground.x, ground.z, { y: GROUND_Y, visible: true, frozen: false, facing: !!pr.facingLeft });
      }
    } else {
      const ground = resolvePosition(pr.x, pr.z, navObstacles, CAT_RADIUS, ROOM_BOUNDS, pr.y ?? GROUND_Y);
      animals.place('cat', ground.x, ground.z, { y: pr.y ?? GROUND_Y, visible: true, frozen: false, facing: !!pr.facingLeft });
    }
    if (['sit', 'loaf', 'sleep'].includes(pr.pose)) animals.setPose('cat', pr.pose);
    dirty = true;
  }
  setInterval(tryRestoreSelf, 150);

  studyApi = setupStudy({
    themes: THEMES, getTheme: () => activeTheme, hint: showHint,
    onSelf(pid) { selfId = pid; selfRestoreDone = false; selfRestoreUntil = performance.now() + 5000; },
    onRoom(room) {
      roomState = room;
      peers?.sync(room?.players || [], selfId);
      if (room?.interactions) applySharedInteractions(room.interactions);
      syncRoomMusic(room?.music ?? null);
      syncRoomVideo(room?.video ?? null);
      tryRestoreSelf();
    },
    onMusic(music) { syncRoomMusic(music); },
    onVideo(video) { syncRoomVideo(video); },
    onPlan(plan, decor) { applySharedPlan(plan, decor); },
    onFirework(data) { fireworks?.launchRemote(data); },
    onChat(m) { peers?.showBubble(m.pid, m.text, m.pid === selfId); },
    onPresence(pid, presence) { if (peers?.updatePresence(pid, presence)) dirty = true; },
    onInteract(evt) { applyInteract(evt); },
    joinTheme(id, plan, decor) {
      sharedDecor=id?finish(decor):null;
      if (id && !sharedTheme) personalTheme=activeTheme.id;
      if (!id && !sharedTheme) return;
      sharedTheme = id;
      sharedPlan = id ? (plan ?? originalPlan(id)) : null;
      // Decorating stays available inside a room: the host can rearrange
      // (including the wall TV) and everyone gets the new layout live.
      palettesEl.hidden = !!id;
      document.getElementById('decorate').hidden = false;
      applyTheme(THEMES.findIndex(t => t.id === (id || personalTheme)));
    },
  });
  musicCtl = setupMusic({
    act: (action, data) => studyApi.actMusic(action, data),
  });
  musicCtl.apply(roomState?.music ?? null);
  videoCtl = setupVideo({
    act: (action, data) => studyApi.actVideo(action, data),
  });
  videoCtl.apply(roomState?.video ?? null);
  fireworks = setupFireworks({
    getRoomHull: roomScreenHull,
    broadcast: (evt) => {
      if (!roomState) return; // solo room: local fireworks only
      try { studyApi?.actFirework?.(evt)?.catch?.(() => {}); } catch (_) { /* noop */ }
    },
  });
  const fireworkBtn = document.getElementById('fireworks');
  if (fireworkBtn) fireworkBtn.onclick = () => fireworks?.trigger();

  let lastPresence = null, lastPresenceAt = 0;
  function reportSelf(now) {
    if (!studyApi || !roomState || !animals) return;
    const s = animals.getState('cat');
    if (!s) return;
    const info = studyApi.focusInfo();
    const p = {
      x: +s.x.toFixed(3), y: +s.y.toFixed(3), z: +s.z.toFixed(3),
      facingLeft: !!s.facingLeft, moving: !!s.moving, visible: !!s.visible,
      pose: s.pose, frame: s.frame,
      seat: perched.get('cat') || '',
      covered: !!occupiedId,
      rest: info.rest, focusLeft: Math.ceil(info.focusLeft / 1000) * 1000,
    };
    const key = JSON.stringify(p);
    if (now - lastPresenceAt > 1200 || key !== lastPresence) {
      lastPresence = key;
      lastPresenceAt = now;
      studyApi.reportPresence(p);
    }
  }

  // Keep presence and remote interpolation alive in background tabs, where
  // the browser may pause requestAnimationFrame.
  setInterval(() => reportSelf(performance.now()), 100);
  setInterval(() => {
    if (peers?.update(performance.now() / 1000, 0.05, orbit.theta, orbit.phi, camera)) dirty = true;
  }, 50);

  let last = performance.now(), lastDraw = 0, lastPetKey = '';
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const k = 1 - Math.exp(-dt * 14);
    let changed = false;
    ['theta', 'phi', 'zoom'].forEach((key) => {
      const diff = orbit['t' + key[0].toUpperCase() + key.slice(1)] - orbit[key];
      if (Math.abs(diff) > 0.0002) {
        orbit[key] += diff * k;
        changed = true;
      } else if (orbit[key] !== orbit['t' + key[0].toUpperCase() + key.slice(1)]) {
        orbit[key] = orbit['t' + key[0].toUpperCase() + key.slice(1)];
        changed = true;
      }
    });
    if (changed) updateCamera();
    updateTweens(now);
    if(transition){
      if(!transition(now))transition=null;
      dirty=true;
    }
    updateName(now);
    updateDirectMove(now, dt);
    updateJumpPhysics(dt);
    if (animals) {
      const moving = animals.update(now / 1000, dt, orbit.theta, orbit.phi);
      // The idle cat only changes pose three times per second.
      if (moving || now - lastDraw >= 100) dirty = true;
      const cs = animals.getState('cat');
      const petKey = cs ? cs.pose + '|' + (cs.manualPose || '') : '';
      if (petKey !== lastPetKey) { lastPetKey = petKey; updatePetBar(); }
    }
    if (furniture.updateLamp(dt)) dirty = true;
    if (furniture.updatePlayer(dt)) dirty = true;
    if (effects) {
      const rec = furniture.getItemByType('recordPlayer');
      const mst = musicCtl?.state;
      const cs = animals?.getState('cat');
      const notes = rec ? {
        x: rec.position.x, y: 1.42, z: rec.position.z,
        active: !!(mst && mst.playing && !mst.blocked && !mst.error),
      } : null;
      const catCtx = cs ? {
        x: cs.x, y: cs.y, z: cs.z, scale: cs.scale,
        visible: cs.visible && !cs.frozen, pose: cs.pose, facingLeft: cs.facingLeft,
      } : null;
      if (effects.update(now / 1000, dt, { notes, cat: catCtx })) dirty = true;
    }
    if (changed || dirty) {
      lastDraw = now;
      sky.sync(new Date(), activeTheme, lighting);
      sky.draw(renderer, now, lighting.state);
      ghost?.update();
      outline?.update();
      renderer.render(scene, camera);
      updateTvScreen();
      if (fgRenderer) {
        const drawFg = fgActive && !document.body.classList.contains('tv-expanded');
        if (drawFg) {
          swapShadowMaps(true);
          fgRenderer.clear();
          fgRenderer.render(scene, camera);
          swapShadowMaps(false);
          fgWasActive = true;
        } else if (fgWasActive) {
          fgRenderer.clear();
          fgWasActive = false;
        }
      }
      dirty = false;
    }
  });
}

// Expose a tiny debug surface for the headless visual check.
window.__scene = {
  getDaylight() { return lighting.state; },
  getView() {
    return {
      theta: orbit.theta,
      phi: orbit.phi,
      zoom: orbit.zoom,
      theme: activeTheme.id,
      canvas: [renderer.domElement.width, renderer.domElement.height],
    };
  },
  setView(thetaDeg, phiDeg, zoom) {
    orbit.tTheta = orbit.theta = clamp(rad(thetaDeg), THETA_MIN, THETA_MAX);
    orbit.tPhi = orbit.phi = clamp(rad(phiDeg), rad(16), rad(84));
    orbit.tZoom = orbit.zoom = zoom ?? orbit.zoom;
    updateCamera();
    // keep debug projections (screenPoint / floorScreenPoint) in sync before the next frame
    camera.updateMatrixWorld();
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    dirty = true;
  },
  setTheme(id) {
    const i = THEMES.findIndex((t) => t.id === id);
    if (i >= 0) applyTheme(i);
  },
  resetView() {
    resetView();
    updateCamera();
    dirty = true;
  },
  focusAnimal(kind, zoom = 2.6) {
    const found = animals && animals.positions().find((a) => a.kind === kind);
    if (!found) return false;
    TARGET.set(found.pos[0], found.pos[1] + 0.62, found.pos[2]);
    orbit.tTheta = orbit.theta = rad(30);
    orbit.tPhi = orbit.phi = rad(58);
    orbit.tZoom = orbit.zoom = zoom;
    updateCamera();
    dirty = true;
    return true;
  },
  getAnimals() {
    return animals ? {
      kinds: animals.kinds,
      positions: animals.positions(),
      selected: animals.selected,
      states: animals.getStates().map((s) => ({ ...s, surface: perched.get(s.kind) || null })),
    } : null;
  },
  getPeers() {
    return { selfId, states: peers ? peers.states() : [], selfBubble: peers ? peers.selfBubble : '' };
  },
  getMusic() {
    return musicCtl ? musicCtl.state : null;
  },
  getVideo() {
    return videoCtl ? videoCtl.state : null;
  },
  getFireworks() {
    return fireworks ? fireworks.state : null;
  },
  setFireworkAuto(on) {
    fireworks?.setAuto(on);
    return !!fireworks;
  },
  launchFirework(kind) {
    return fireworks ? fireworks.launchLocal(kind) : null;
  },
  skyRoomBounds() {
    return roomScreenBounds();
  },
  skyRoomHull() {
    return roomScreenHull();
  },
  getEffects() {
    return effects ? effects.debug() : null;
  },
  getCamera() { return camera; },
  getScreenCorners(id) { return furniture ? furniture.getScreenCorners(id) : null; },
  getFurnitureItem(id) { return furniture ? furniture.getItem(id) : null; },
  getOccluderCount() { return furniture ? furniture.occluders().length : 0; },
  getVisualBounds() {
    const out = {};
    if (!furniture) return out;
    for (const id of furniture.list()) {
      const item = furniture.getItem(id);
      if (!item) continue;
      const box = new THREE.Box3().setFromObject(item);
      if (box.isEmpty()) continue;
      out[id] = {
        x: +item.position.x.toFixed(3), z: +item.position.z.toFixed(3), ry: +item.rotation.y.toFixed(3),
        cx: +((box.max.x + box.min.x) / 2).toFixed(3), cz: +((box.max.z + box.min.z) / 2).toFixed(3),
        hx: +((box.max.x - box.min.x) / 2).toFixed(3), hz: +((box.max.z - box.min.z) / 2).toFixed(3),
        yMin: +box.min.y.toFixed(3), yMax: +box.max.y.toFixed(3),
      };
    }
    return out;
  },
  jumpCat() {
    jumpByKey();
    return true;
  },
  setCatPose(pose) {
    return animals ? animals.setPose('cat', pose) : null;
  },
  advanceCatIdle(seconds) {
    if (animals) animals.advanceIdle('cat', seconds);
    dirty = true;
  },
  isBlocked(x, z, footY = 0.032) {
    return blockedAt(x, z, footY);
  },
  getObstacles() {
    return navObstacles.map(o => ({ ...o }));
  },
  getCatState() {
    return animals ? animals.getState('cat') : null;
  },
  setCatForTest(x, z, y = GROUND_Y) {
    if (!animals) return false;
    animals.place('cat', x, z, { y });
    dirty = true;
    return true;
  },
  peerScreenPoint(pid) {
    const it = peers?.states().find((s) => s.pid === pid);
    if (!it) return null;
    const v = new THREE.Vector3(it.x, it.y + 0.36, it.z).project(camera);
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.left + ((v.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - v.y) / 2) * rect.height,
    };
  },
  selectAnimal(kind) {
    const picked = animals ? animals.select(kind) : null;
    dirty = true;
    return picked;
  },
  moveAnimal(kind, x, z) {
    if (!animals?.getState(kind)) return Promise.resolve(false);
    animals.select(kind);
    return walkSelectedTo(x, z);
  },
  toggleBox() {
    return toggleBoxAction();
  },
  toggleLamp() {
    if (!furniture) return false;
    const on = furniture.toggleLamp();
    dirty = true;
    return on;
  },
  getInteraction() {
    return {
      selected: animals ? animals.selected : null,
      boxOccupant, occupiedId,
      boxBusy,
      busyAnimal,
      boxOpen: furniture ? furniture.getBoxOpen() : null,
      lampOn: furniture ? furniture.getLampOn() : null,
      perched: Object.fromEntries(perched),
      climbBusy,
      moveBusy,
      tweens: tweens.length,
    };
  },
  screenPoint(kind) {
    if (!animals) return null;
    const st = animals.getState(kind);
    if (!st) return null;
    const v = new THREE.Vector3(st.x, st.y + 0.36 * st.scale, st.z).project(camera);
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.left + ((v.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - v.y) / 2) * rect.height,
    };
  },
  furnitureScreenPoint(id, local) {
    if (!furniture) return null;
    const item = furniture.getItem(id);
    if (!item) return null;
    let world;
    if (Array.isArray(local) && local.length === 3) {
      world = item.localToWorld(new THREE.Vector3(local[0], local[1], local[2]));
    } else {
      const box = new THREE.Box3().setFromObject(item);
      if (box.isEmpty()) return null;
      world = box.getCenter(new THREE.Vector3());
    }
    const center = world.project(camera);
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.left + ((center.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - center.y) / 2) * rect.height,
    };
  },
  surfaceScreenPoint(id) {
    if (!furniture) return null;
    const s = furniture.getSurface(id);
    if (!s) return null;
    const v = new THREE.Vector3(s.x, s.y + 0.04, s.z).project(camera);
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.left + ((v.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - v.y) / 2) * rect.height,
    };
  },
  floorScreenPoint(x, z) {
    const v = new THREE.Vector3(x, 0.03, z).project(camera);
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.left + ((v.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - v.y) / 2) * rect.height,
    };
  },
  setAnimalsVisible(visible) {
    if (animals) animals.setVisible(visible);
    dirty = true;
  },
  getFurniture() {
    return furniture ? {
      ids: furniture.list(),
      loaded: furniture.list().filter(id=>furniture.getItem(id)?.userData.loaded),
      decor:surfaces.style,
      boxes:Object.fromEntries(furniture.layout.filter(i=>i.type==='box').map(i=>[i.id,furniture.getBoxOpen(i.id)])),
      layout: furniture.layout,
      obstacles: furniture.obstacles(),
      approaches: furniture.list().map(id => ({
        id, point: furniture.getSurfaceApproach(id) || furniture.getApproach(id),
      })).filter(a => a.point),
      items: furniture.snapshot(),
      surfaces: furniture.list().map((id) => furniture.getSurface(id)).filter(Boolean),
      tops: furniture.list().map((id) => ({ id, area: furniture.getTopArea(id) })).filter((t) => t.area),
      boxOpen: furniture.getBoxOpen(),
      lampOn: furniture.getLampOn(),
    } : null;
  },
  setBoxOpen(open) {
    if (furniture) furniture.setBoxOpen(open);
    dirty = true;
  },
  setFurnitureVisible(id, visible) {
    if (furniture?.setVisible(id, visible)) rebuildNavigation();
    dirty = true;
  },
  setFurniturePosition(id, x, z, ry = 0) {
    if (furniture?.setPosition(id, x, z, ry)) rebuildNavigation();
    dirty = true;
  },
  getFgLayer() {
    return {
      active: fgActive,
      drawn: fgWasActive,
      canvas: fgCanvas ? [fgCanvas.width, fgCanvas.height] : null,
      planeNormal: fgClipPlane ? fgClipPlane.normal.toArray() : null,
      planeConstant: fgClipPlane ? fgClipPlane.constant : null,
      shadowLights: shadowLights.length,
    };
  },
  get renderer() { return renderer; },
};

await loadModels();
init();