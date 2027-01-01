import { catAtlas, frameCount, poses } from './catFrames.js';
import * as THREE from './vendor/three.module.js';

/* ------------------------------------------------------------------ */
/*  Other members' lime cats in the same room.                          */
/*  Presence is authoritative for position / pose / facing; local      */
/*  interpolation keeps remote movement smooth between 60ms updates.    */
/* ------------------------------------------------------------------ */

const PX = 0.028;
const W = 46 * PX;
const H = 41 * PX;
const BUBBLE_MS = 3800;
const CARD_MS = 3600;

function paperTexture(atlas, flip) {
  const tex = new THREE.CanvasTexture(atlas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.x = (flip ? -1 : 1) / frameCount;
  if (flip) tex.offset.x = 1;
  tex.needsUpdate = true;
  return tex;
}

function createSprite(atlas) {
  const texNormal = paperTexture(atlas, false);
  const texFlipped = paperTexture(atlas, true);
  const material = new THREE.MeshLambertMaterial({
    emissive: 0xffffff, emissiveIntensity: 0.24,
    // map and emissiveMap must start on the same atlas, or the emissive layer
    // ghosts a mirrored frame on top of the visible one for right-facing cats.
    map: texFlipped,
    emissiveMap: texFlipped,
    transparent: true, alphaTest: 0.25,
    depthWrite: true, depthTest: true, toneMapped: false,
  });
  const sprite = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), material);
  const { normal, position } = sprite.geometry.attributes;
  for (let v = 0; v < position.count; v++) {
    const n = new THREE.Vector3(position.getX(v) * 1.75, 0.18 + position.getY(v) * 1.4, 0.58).normalize();
    normal.setXYZ(v, n.x, n.y, n.z);
  }
  sprite.castShadow = sprite.receiveShadow = true;
  sprite.renderOrder = 3;
  return { sprite, material, texNormal, texFlipped };
}

function paperShadow() {
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.62, 18),
    new THREE.MeshBasicMaterial({ color: 0x4a3528, transparent: true, opacity: 0.16, depthWrite: false, toneMapped: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 1;
  return mesh;
}

const clockText = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
};

function statusText(p) {
  if (!p) return '在线';
  if (p.focusing) {
    const left = p.presence?.focusLeft;
    return '专注中' + (left > 0 ? ' · ' + clockText(left) : '');
  }
  return p.presence?.rest ? '休息中' : '在线';
}

export function createPeerCats(scene, getSelfState, resolveRemote = null) {
  const atlas = catAtlas();
  const layer = document.getElementById('peer-layer') || document.body.appendChild(
    Object.assign(document.createElement('div'), { id: 'peer-layer' }),
  );
  const selfBubble = document.createElement('div');
  selfBubble.className = 'peer-bubble mine-bubble';
  selfBubble.hidden = true;
  layer.append(selfBubble);
  let selfBubbleUntil = 0;
  const peers = new Map();

  function applyFrame(it, pose, frame) {
    const index = Math.max(0, poses.indexOf(pose)) * 4 + Math.max(0, Math.min(3, frame));
    it.pose = pose;
    it.frame = Math.max(0, Math.min(3, frame));
    it.texNormal.offset.x = index / frameCount;
    it.texFlipped.offset.x = (index + 1) / frameCount;
    // The normal atlas faces left (same as paperAnimals.js), flipped faces right.
    const map = it.facingLeft ? it.texNormal : it.texFlipped;
    if (it.material.map !== map || it.material.emissiveMap !== map) {
      it.material.map = map;
      it.material.emissiveMap = map;
    }
  }

  function create(pid, player) {
    const { sprite, material, texNormal, texFlipped } = createSprite(atlas);
    sprite.userData = { peer: pid };
    const shadow = paperShadow();
    scene.add(sprite, shadow);

    const bubble = document.createElement('div');
    bubble.className = 'peer-bubble';
    bubble.hidden = true;
    const card = document.createElement('div');
    card.className = 'peer-card';
    card.hidden = true;
    layer.append(bubble, card);

    const p = player?.presence;
    const it = {
      pid, name: player?.name || '伙伴', player: player || null,
      sprite, shadow, material, texNormal, texFlipped, bubble, card,
      pos: { x: p?.x ?? 0, y: p?.y ?? 0.032, z: p?.z ?? 0 },
      target: { x: p?.x ?? 0, y: p?.y ?? 0.032, z: p?.z ?? 0 },
      facingLeft: p ? !!p.facingLeft : false,
      visible: p ? p.visible !== false : true,
      pose: 'idle', frame: 0,
      moving: false, hopUntil: 0,
      bubbleUntil: 0, cardUntil: 0,
    };
    applyFrame(it, p?.pose || 'idle', p?.frame || 0);
    peers.set(pid, it);
    return it;
  }

  function remove(it) {
    scene.remove(it.sprite, it.shadow);
    it.sprite.geometry.dispose();
    it.material.dispose();
    it.texNormal.dispose();
    it.texFlipped.dispose();
    it.shadow.geometry.dispose();
    it.shadow.material.dispose();
    it.bubble.remove();
    it.card.remove();
    peers.delete(it.pid);
  }

  function sync(players, selfId) {
    const seen = new Set();
    for (const p of players || []) {
      if (p.id === selfId) continue;
      seen.add(p.id);
      let it = peers.get(p.id);
      if (!it) it = create(p.id, p);
      it.name = p.name;
      it.player = p;
      if (p.presence) updatePresence(p.id, p.presence);
      if (!it.card.hidden) renderCard(it);
    }
    for (const it of [...peers.values()]) {
      if (!seen.has(it.pid)) remove(it);
    }
  }

  /* Entity interpolation: keep a short buffer of presence snapshots and draw
     the cat DELAY_MS behind real time, between two snapshots. Network jitter
     no longer shows up as stutter, and a post-background-tab gap snaps
     forward instead of sliding across the room. */
  const DELAY_MS = 130;

  function updatePresence(pid, presence) {
    const it = peers.get(pid);
    if (!it || !presence) return false;
    const now = performance.now();
    it.buf = it.buf || [];
    it.buf.push({
      x: presence.x, y: presence.y, z: presence.z, t: now,
      moving: !!presence.moving, facingLeft: !!presence.facingLeft,
      pose: presence.pose || 'idle', frame: presence.frame || 0,
    });
    if (it.buf.length > 5) it.buf.shift();
    it.visible = presence.visible !== false;
    it.player = it.player ? { ...it.player, presence } : { id: pid, name: it.name, presence };
    if (!it.card.hidden) renderCard(it);
    return false;
  }

  function sample(it, now) {
    const buf = it.buf;
    if (!buf || !buf.length) return null;
    const latest = buf[buf.length - 1];
    const t = now - DELAY_MS;
    if (t >= latest.t) {
      // Beyond the buffer: extrapolate briefly from the last two snapshots so
      // steady walking keeps flowing through small network gaps.
      if (buf.length >= 2 && latest.moving) {
        const a = buf[buf.length - 2], b = latest;
        const span = Math.max(20, b.t - a.t);
        const k = Math.min(1.6, 1 + (t - b.t) / span);
        return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, snap: b };
      }
      return { x: latest.x, y: latest.y, z: latest.z, snap: latest };
    }
    for (let i = buf.length - 2; i >= 0; i--) {
      const a = buf[i], b = buf[i + 1];
      if (a.t <= t) {
        const k = (t - a.t) / Math.max(1, b.t - a.t);
        return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, snap: b };
      }
    }
    return { x: buf[0].x, y: buf[0].y, z: buf[0].z, snap: buf[0] };
  }

  function stepPeer(it, now) {
    const s = sample(it, now);
    if (!s) return false;
    const snap = s.snap;
    const px = it.pos.x, pz = it.pos.z;
    it.pos.x = s.x; it.pos.y = s.y; it.pos.z = s.z;
    resolveRemote?.(it.pos);
    it.facingLeft = snap.facingLeft;
    it.remotePose = snap.pose;
    it.remoteFrame = snap.frame;
    it.moving = snap.moving;
    // Walking means the interpolated position is still travelling, or the peer
    // reports movement. A long stall (background tab) snaps without sliding.
    const travelled = Math.hypot(it.pos.x - px, it.pos.z - pz);
    return it.moving && (travelled > 0.001 || (now - snap.t) < DELAY_MS + 60) || travelled > 0.02;
  }

  function showBubble(pid, text, isSelf = false) {
    if (isSelf) return showSelfBubble(text);
    const it = peers.get(pid);
    if (!it) return;
    it.bubble.textContent = text;
    it.bubble.hidden = false;
    it.bubbleUntil = performance.now() + BUBBLE_MS;
  }

  function showSelfBubble(text) {
    selfBubble.textContent = text;
    selfBubble.hidden = false;
    selfBubbleUntil = performance.now() + BUBBLE_MS;
  }

  function showCard(pid, player) {
    const it = peers.get(pid);
    if (!it) return false;
    if (player) it.player = player;
    renderCard(it);
    it.card.hidden = false;
    it.cardUntil = performance.now() + CARD_MS;
    return true;
  }

  function renderCard(it) {
    it.card.replaceChildren();
    const name = document.createElement('b');
    name.textContent = it.name;
    const status = document.createElement('span');
    status.textContent = statusText(it.player);
    it.card.append(name, status);
  }

  function hop(pid) {
    const it = peers.get(pid);
    if (it) it.hopUntil = performance.now() / 1000 + 0.4;
  }

  function project(x, y, z, theta, phi, camera) {
    const v = new THREE.Vector3(x, y / Math.sin(phi), z).project(camera);
    return {
      x: (v.x + 1) * innerWidth / 2,
      y: (1 - v.y) * innerHeight / 2,
    };
  }

  function update(time, dt, theta, phi, camera) {
    const now = performance.now();
    let active = false;
    for (const it of peers.values()) {
      const walking = stepPeer(it, now);
      if (walking || time < it.hopUntil) active = true;

      const pose = walking ? 'walk' : (it.remotePose || 'idle');
      const frame = walking ? Math.floor(time * 9) % 4 : (it.remoteFrame || 0);
      applyFrame(it, pose, frame);

      const hop = time < it.hopUntil ? Math.sin((1 - (it.hopUntil - time) / 0.4) * Math.PI) * 0.18 : 0;
      const bounce = walking ? Math.abs(Math.sin(time * 13)) * 0.035 : 0;
      it.sprite.visible = it.visible;
      it.sprite.position.set(it.pos.x, it.pos.y + hop + bounce, it.pos.z);
      it.sprite.rotation.y = theta;
      it.sprite.scale.set(W, H / Math.sin(phi), 1);
      it.sprite.updateMatrixWorld();
      // The shadow stays under a walking cat (it shrinks with hop height) —
      // hiding it made walkers look like they floated above the floor.
      it.shadow.visible = it.visible && hop < 0.12;
      it.shadow.position.set(it.pos.x, it.pos.y + 0.004, it.pos.z);
      const sh = 1.05 * Math.max(0.5, 1 - hop / 0.3);
      it.shadow.scale.set(sh, sh, 1);

      if (!it.bubble.hidden && now >= it.bubbleUntil) it.bubble.hidden = true;
      if (!it.card.hidden && now >= it.cardUntil) it.card.hidden = true;
      const anchorH = ['loaf', 'sleep'].includes(it.pose) ? 0.78 : 1.05;
      if (!it.bubble.hidden || !it.card.hidden) {
        const pt = project(it.pos.x, it.pos.y + anchorH, it.pos.z, theta, phi, camera);
        if (!it.bubble.hidden) {
          it.bubble.style.left = pt.x + 'px';
          it.bubble.style.top = pt.y + 'px';
        }
        if (!it.card.hidden) {
          it.card.style.left = pt.x + 'px';
          it.card.style.top = (pt.y - (it.bubble.hidden ? 0 : 34)) + 'px';
        }
      }
    }
    if (!selfBubble.hidden) {
      if (now >= selfBubbleUntil) selfBubble.hidden = true;
      else {
        const s = getSelfState?.();
        if (s && s.visible) {
          const h = ['loaf', 'sleep'].includes(s.pose) ? 0.78 : 1.05;
          const pt = project(s.x, s.y + h, s.z, theta, phi, camera);
          selfBubble.style.left = pt.x + 'px';
          selfBubble.style.top = pt.y + 'px';
        } else selfBubble.hidden = true;
      }
    }
    return active;
  }

  return {
    sync,
    update,
    updatePresence,
    showBubble,
    showCard,
    hop,
    pick(raycaster) {
      const hits = raycaster.intersectObjects(
        [...peers.values()].filter((it) => it.visible).map((it) => it.sprite), false,
      );
      if (!hits.length) return null;
      const obj = hits[0].object;
      return { pid: obj.userData?.peer || null, dist: hits[0].distance };
    },
    sprites() {
      return [...peers.values()].filter((it) => it.visible).map((it) => it.sprite);
    },
    states() {
      return [...peers.values()].map((it) => ({
        pid: it.pid, name: it.name, x: it.pos.x, y: it.pos.y, z: it.pos.z,
        pose: it.pose, frame: it.frame, visible: it.visible,
        bubble: it.bubble.hidden ? '' : it.bubble.textContent,
        card: it.card.hidden ? '' : it.card.textContent,
      }));
    },
    get selfBubble() { return selfBubble.hidden ? '' : selfBubble.textContent; },
    dispose() {
      for (const it of [...peers.values()]) remove(it);
      selfBubble.remove();
    },
  };
}
