import { catAtlas, catPose, poses, frameCount } from './catFrames.js';
import * as THREE from './vendor/three.module.js';

/* ------------------------------------------------------------------ */
/*  paper-cutout pets for the 3D room                                  */
/*  2D pixel sprites standing in a 3D diorama, always facing the camera */
/*  Each pet can be selected, picked, walked to a floor tile, hidden    */
/*  inside the box, and placed on arcs by the scene's interaction code. */
/* ------------------------------------------------------------------ */

const PX = 0.028; // world units per sprite pixel

const SPECS = [
  { kind: 'cat', w: 46, h: 41, frames: 4, walkFps: 9, pos: [-1.9, 0.032, 0.8], flip: true, normalFacesLeft: true, phase: 0.2, hop: 0.03, speed: 2.1 },
];

const atlas = catAtlas();
function paperTexture(flip) {
  const frames = frameCount;
  const tex = new THREE.CanvasTexture(atlas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.x = 1 / frames;
  if (flip) {
    tex.repeat.x = -1 / frames;
    tex.offset.x = 1;
  }
  tex.needsUpdate = true;
  return tex;
}

function paperShadow() {
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.62, 18),
    new THREE.MeshBasicMaterial({ color: 0x4a3528, transparent: true, opacity: 0.16, depthWrite: false, toneMapped: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  // Keep ground rings/shadows perfectly round: perspective already flattens
  // them correctly at any camera pitch, a pre-squashed ellipse stays wrong
  // once the camera orbits.
  mesh.renderOrder = 1;
  return mesh;
}

export function createPaperAnimals(scene) {
  let selectedKind = null;

  const ringGeo = new THREE.RingGeometry(0.46, 0.58, 32);
  const list = [];

  for (const spec of SPECS) {
    const texNormal = paperTexture(false);
    const texFlipped = paperTexture(true);
    const material = new THREE.MeshLambertMaterial({
      emissive: 0xffffff, emissiveIntensity: 0.24, emissiveMap: texNormal,
      map: spec.flip ? texFlipped : texNormal,
      transparent: true,
      alphaTest: 0.25,
      depthWrite: true,
      depthTest: true,
      toneMapped: false,
    });
    // Keep the card upright. Tilting it with the camera would push the
    // upper pixels backwards into the bed and the chair back.
    const sprite = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), material);
    // Curve only the lighting normals. Keep the original pixel silhouette flat
    // and vertical while picking up side light from lamps and light from above.
    const {normal,position}=sprite.geometry.attributes;
    for(let v=0;v<position.count;v++){
      const n=new THREE.Vector3(position.getX(v)*1.75,0.18+position.getY(v)*1.4,0.58).normalize();
      normal.setXYZ(v,n.x,n.y,n.z);
    }
    sprite.castShadow = sprite.receiveShadow = true;
    sprite.userData = { animal: spec.kind };
    sprite.renderOrder = 3;
    scene.add(sprite);

    const shadow = paperShadow();
    scene.add(shadow);

    const ring = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0xe8865a, transparent: true, opacity: 0.7, depthWrite: false, toneMapped: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.renderOrder = 2;
    ring.visible = false;
    scene.add(ring);

    const item = {
      spec,
      baseW: spec.w * PX,
      baseH: spec.h * PX,
      floorY: spec.pos[1],
      pos: { x: spec.pos[0], y: spec.pos[1], z: spec.pos[2] },
      scale: 1,
      visible: true,
      frozen: false,
      facingLeft: spec.flip,
      selected: false,
      moving: false,
      target: null,
      pendingResolve: null,
      boostUntil: 0,
      boostAmp: 0,
      sprite,
      shadow,
      ring,
      material,
      texNormal,
      texFlipped,
      frame: 0, pose: 'idle', seat: null, resting: performance.now()/1000,
      manualPose: null, driven: false,
      walkFps: spec.walkFps || 9,
    };
    list.push(item);
  }

  const byKind = (kind) => list.find((it) => it.spec.kind === kind) || null;

  function cancelMove(it, value = false) {
    it.moving = false;
    it.target = null;
    if (it.pendingResolve) {
      const resolve = it.pendingResolve;
      it.pendingResolve = null;
      resolve(value);
    }
  }

  function applyFrame(it, frame) {
    const frames = frameCount;
    const f = Math.max(0, Math.min(frames - 1, frame));
    it.frame = f;
    const index = poses.indexOf(it.pose)*4+f;
    it.texNormal.offset.x = index / frames;
    it.texFlipped.offset.x = (index + 1) / frames;
  }

  function applyFacing(it) {
    const useNormal = it.facingLeft === !!it.spec.normalFacesLeft;
    it.material.map = useNormal ? it.texNormal : it.texFlipped;
    it.material.emissiveMap = it.material.map;
    applyFrame(it, it.frame || 0);
  }

  list.forEach((it) => applyFacing(it));

  function select(kind) {
    if (kind === null) {
      selectedKind = null;
      return null;
    }
    const it = byKind(kind);
    if (!it || !it.visible) return selectedKind;
    selectedKind = kind;
    return selectedKind;
  }

  function place(kind, x, z, opts = {}) {
    const it = byKind(kind);
    if (!it) return false;
    cancelMove(it, false);
    it.seat = opts.seat || null;
    it.manualPose = opts.manualPose || null;
    it.driven = false;
    it.airborne = false;
    it.resting = performance.now()/1000;
    it.pos.x = x;
    it.pos.z = z;
    it.pos.y = opts.y ?? it.floorY;
    it.scale = opts.scale ?? 1;
    if (opts.facing !== undefined) {
      const left = !!opts.facing;
      if (left !== it.facingLeft) {
        it.facingLeft = left;
        applyFacing(it);
      }
    }
    if (opts.frozen !== undefined) it.frozen = !!opts.frozen;
    if (opts.visible !== undefined) it.visible = !!opts.visible;
    return true;
  }

  function freeze(kind, on) {
    const it = byKind(kind);
    if (!it) return false;
    it.frozen = !!on;
    if (on) cancelMove(it, false);
    return true;
  }

  function hide(kind, on) {
    const it = byKind(kind);
    if (!it) return false;
    it.visible = !on;
    if (on) cancelMove(it, false);
    return true;
  }

  function moveTo(kind, x, z) {
    const it = byKind(kind);
    if (!it) return Promise.resolve(false);
    cancelMove(it, false);
    if (it.frozen || !it.visible) return Promise.resolve(false);
    const dx = x - it.pos.x;
    const dz = z - it.pos.z;
    if (Math.hypot(dx, dz) < 0.02) {
      it.pos.x = x;
      it.pos.z = z;
      it.pos.y = it.floorY;
      return Promise.resolve(true);
    }
    it.seat=null;
    it.manualPose=null;
    it.driven=false;
    it.airborne=false;
    it.target = { x, z };
    it.moving = true;
    return new Promise((resolve) => {
      it.pendingResolve = resolve;
    });
  }

  function update(time, dt, theta, phi) {
    let moving = false;
    for (const it of list) {
      if (it.moving || time < it.boostUntil) moving = true;
      if (it.moving && !it.frozen && it.visible && it.target) {
        const dx = it.target.x - it.pos.x;
        const dz = it.target.z - it.pos.z;
        const dist = Math.hypot(dx, dz);
        const step = it.spec.speed * dt;
        if (dist <= Math.max(step, 0.03)) {
          it.pos.x = it.target.x;
          it.pos.z = it.target.z;
          it.pos.y = it.floorY;
          it.moving = false;
          it.target = null;
          if (it.pendingResolve) {
            const resolve = it.pendingResolve;
            it.pendingResolve = null;
            resolve(true);
          }
        } else {
          it.pos.x += (dx / dist) * step;
          it.pos.z += (dz / dist) * step;
          const screenDx = dx * Math.cos(theta) - dz * Math.sin(theta);
          if (Math.abs(screenDx) > 0.015) {
            const left = screenDx < 0;
            if (left !== it.facingLeft) {
              it.facingLeft = left;
              applyFacing(it);
            }
          }
        }
      }

      if (it.moving || it.frozen || time < it.boostUntil) it.resting=time;
      const idle = Math.max(0,time-it.resting);
      const pose = it.airborne ? 'jump' :
        it.frozen || time < it.boostUntil ? 'jump' :
        it.moving ? 'walk' : catPose(idle,it.seat,it.manualPose);
      let frame = Math.floor(idle*1.65)%4;
      if (it.airborne) frame = 1;
      else if (it.moving) frame=Math.floor(time*it.walkFps)%4;
      else if (pose==='idle' || pose==='sit') frame = idle%3.35>3.19?3:[0,1,2,1][Math.floor(idle*3)%4];
      if (pose!==it.pose || frame!==it.frame) {
        it.pose=pose;
        applyFrame(it,frame);
      }
      let hop = 0;
      if (it.visible) {
        if(it.moving && !it.airborne) hop = Math.abs(Math.sin(time*13))*0.035;
        if (time < it.boostUntil) {
          const p = 1 - (it.boostUntil - time) / 0.38;
          hop += Math.sin(Math.min(1, Math.max(0, p)) * Math.PI) * it.boostAmp;
        }
      }

      it.sprite.visible = it.visible;
      it.sprite.position.set(it.pos.x, it.pos.y + hop, it.pos.z);
      it.sprite.rotation.y = theta;
      it.sprite.scale.set(it.baseW * it.scale, it.baseH * it.scale / Math.sin(phi), 1);
      it.shadow.visible = it.visible && !it.frozen;
      it.shadow.position.set(it.pos.x, it.pos.y + 0.004, it.pos.z);
      const shrink = it.airborne ? Math.max(0.55, 1 - Math.max(0, it.pos.y - it.floorY) / 2.2) : 1;
      it.shadow.scale.set(Math.min(1, (it.baseW * it.scale) / 1.9) * 1.05 * shrink, 1, 1);
      it.selected = selectedKind === it.spec.kind;
      it.ring.visible = it.visible && !it.frozen && it.selected && it.moving;
      if (it.ring.visible) {
        it.ring.position.set(it.pos.x, it.pos.y + 0.012, it.pos.z);
        const s = it.baseW * it.scale * 0.88;
        it.ring.scale.set(s, s, 1);
        it.ring.material.opacity = 0.6 + 0.24 * Math.sin(time * 4.5);
      }
    }
    return moving;
  }

  return {
    kinds: SPECS.map((s) => s.kind),
    get selected() { return selectedKind; },
    positions() {
      return list.map((it) => ({ kind: it.spec.kind, pos: [it.pos.x, it.pos.y, it.pos.z] }));
    },
    sprites() {
      return list.filter((it) => it.visible && !it.frozen).map((it) => it.sprite);
    },
    pick(raycaster) {
      const hits = raycaster.intersectObjects(list.filter((it) => it.visible && !it.frozen).map((it) => it.sprite), false);
      if (!hits.length) return null;
      let obj = hits[0].object;
      return obj.userData && obj.userData.animal ? obj.userData.animal : null;
    },
    select,
    place,
    freeze,
    hide,
    moveTo,
    stop(kind) { const it=byKind(kind); if(it) cancelMove(it); },
    // Direct keyboard driving: move without a target and keep the walk cycle alive.
    // `surface` ({ y, seat, air }) lets the cat roam on top of furniture, or fly
    // through a real physics jump (air: true → jump pose, no walk bounce).
    drive(kind, x, z, facingLeft, surface = null) {
      const it = byKind(kind);
      if (!it || it.frozen || !it.visible) return false;
      cancelMove(it, false);
      it.seat = surface?.seat ?? null;
      it.manualPose = null;
      it.driven = true;
      it.airborne = !!surface?.air;
      it.pos.x = x;
      it.pos.z = z;
      it.pos.y = surface?.y ?? it.floorY;
      it.moving = true;
      it.target = null;
      if (facingLeft !== undefined && !!facingLeft !== it.facingLeft) {
        it.facingLeft = !!facingLeft;
        applyFacing(it);
      }
      return true;
    },
    rest(kind) {
      const it = byKind(kind);
      if (!it) return;
      if (it.driven) {
        it.driven = false;
        it.moving = false;
        it.resting = performance.now()/1000;
      }
    },
    setPose(kind, pose) {
      const it = byKind(kind);
      if (!it) return false;
      it.manualPose = pose && poses.includes(pose) && pose !== 'walk' && pose !== 'jump' ? pose : null;
      it.resting = performance.now()/1000;
      return it.manualPose;
    },
    // Test/debug helper: pretend the cat has been idle for a while.
    advanceIdle(kind, seconds) {
      const it = byKind(kind);
      if (it) it.resting -= Math.max(0, Number(seconds) || 0);
    },
    hop(kind, amp = 0.17, ms = 380) {
      const it = byKind(kind);
      if (!it || !it.visible) return false;
      it.boostAmp = amp;
      it.boostUntil = performance.now() / 1000 + ms / 1000 + 0.01;
      return true;
    },
    getState(kind) {
      const it = byKind(kind);
      if (!it) return null;
      return {
        kind: it.spec.kind,
        x: it.pos.x, y: it.pos.y, z: it.pos.z, floorY: it.floorY,
        scale: it.scale, visible: it.visible, selected: selectedKind === it.spec.kind,
        frozen: it.frozen, moving: it.moving, facingLeft: it.facingLeft,
        normalFacesLeft: !!it.spec.normalFacesLeft,
        mirror: it.material.map === it.texFlipped,
        pose: it.pose, frame: it.frame, frames: it.spec.frames || 1,
        manualPose: it.manualPose, driven: it.driven, airborne: !!it.airborne,
      };
    },
    getStates() {
      return list.map((it) => this.getState(it.spec.kind));
    },
    update,
    setVisible(visible) {
      for (const it of list) {
        it.visible = !!visible;
        if (!visible) cancelMove(it, false);
      }
    },
    dispose() {
      for (const it of list) {
        cancelMove(it, false);
        scene.remove(it.sprite);
        scene.remove(it.shadow);
        scene.remove(it.ring);
        it.material.dispose();
        it.texNormal.dispose();
        it.texFlipped.dispose();
        it.sprite.geometry && it.sprite.geometry.dispose();
        it.shadow.geometry.dispose();
        it.shadow.material.dispose();
        it.ring.material.dispose();
      }
      ringGeo.dispose();
      list.length = 0;
    },
  };
}
