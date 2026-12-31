import * as T from './vendor/three.module.js';
import { sunrise, sunset } from './settings.mjs';

const smooth = T.MathUtils.smoothstep;
const color = (a, b, t) => new T.Color(a).lerp(new T.Color(b), t);
const css = c => '#' + c.getHexString();
const circle = Math.PI * 2;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

export function timeOfDay(date) {
  const hour = date.getHours() + date.getMinutes()/60 + date.getSeconds()/3600;
  const day = hour >= sunrise && hour < sunset;
  const progress = day ? (hour - sunrise) / (sunset - sunrise)
    : ((hour - sunset + 24) % 24) / (24 - sunset + sunrise);
  const daylight = smooth(hour, sunrise - 1, sunrise + 1) * (1 - smooth(hour, sunset - 1, sunset + 1));
  const gold = 1 - smooth(Math.min(Math.abs(hour - sunrise), Math.abs(hour - sunset)), 0, 2);
  return { day, progress, daylight, gold, hour, time: date.toTimeString().slice(0, 5) };
}

// Reuse the main renderer. The sky has its own camera, independent of room zoom.
export function createSky() {
  const scene = new T.Scene(), camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 450);
  camera.position.z = 200;
  const group = new T.Group(), sun = new T.Group(), moon = new T.Group();
  group.add(sun, moon);
  scene.add(group, new T.HemisphereLight(0xfff8e7, 0xffdbac, 1.85));
  const key = new T.DirectionalLight(0xfff7d4, 1.65);
  key.position.set(-3, 6, 4);
  scene.add(key);
  const mesh = (parent, geo, tint, emission) => {
    const mat = new T.MeshStandardMaterial({color:tint, flatShading:true, emissive:emission, roughness:1});
    const item = new T.Mesh(geo, mat);
    parent.add(item);
    return item;
  };
  const core = mesh(sun, new T.IcosahedronGeometry(0.67, 1), 0xffab38, 0xa45110);
  const rays = new T.Group();
  sun.add(rays);
  for (let i=0;i<10;i++) {
    const a = i*circle/10;
    const ray = mesh(rays, new T.OctahedronGeometry(0.1), 0xffb037, 0xee9922);
    ray.scale.set(0.74, i%2 ? 1.38 : 1.84, 0.8);
    ray.rotation.z = a;
    ray.position.set(-Math.sin(a)*0.98, Math.cos(a)*0.98, 0);
  }
  const crescent = new T.Shape();
  crescent.moveTo(0.28,0.84);
  crescent.bezierCurveTo(-1.24,0.93,-1.04,-1.27,0.39,-0.72);
  crescent.quadraticCurveTo(0.72,-0.57,0.8,-0.23);
  crescent.bezierCurveTo(-0.04,-0.64,-0.39,0.41,0.28,0.84);
  const lunar = mesh(moon, new T.ExtrudeGeometry(crescent, {depth:0.14,bevelThickness:0.06,bevelSize:0.052,bevelSegments:1,curveSegments:7}), 0xffebaa, 0x9a7841);
  lunar.rotation.set(0.13,-0.23,0.17);
  for (const [x,y,r] of [[0.56,0.38,0.115],[1.02,0.77,0.064],[-0.98,-0.47,0.066]]) {
    const star = mesh(moon, new T.OctahedronGeometry(r), 0xffedbb, 0xffcf83);
    star.position.set(x,y,0.2);
    star.scale.y=1.65;
  }
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = glowCanvas.height = 128;
  const ctx = glowCanvas.getContext('2d'), gradient = ctx.createRadialGradient(64,64,0,64,64,64);
  gradient.addColorStop(0,'#ffffffff');
  gradient.addColorStop(0.36,'#ffffff66');
  gradient.addColorStop(1,'#ffffff00');
  ctx.fillStyle = gradient;
  ctx.fillRect(0,0,128,128);
  const glow = new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(glowCanvas), transparent:true, depthWrite:false}));
  glow.scale.setScalar(5.8);
  glow.position.z = -1.2;
  group.add(glow);
  const dots = new T.BufferGeometry(), samples = [];
  for(let i=1;i<180;i++) samples.push(Math.sin(i*42.8)*0.98, Math.sin(i*128.1)*0.94,-3);
  dots.setAttribute('position',new T.Float32BufferAttribute(samples,3));
  const stars = new T.Points(dots,new T.PointsMaterial({color:0xfff9e2,transparent:true,size:1.65,sizeAttenuation:false}));
  scene.add(stars);
  let lastKey = '', current, targetDay, blend, previous = 0;
  function sync(date, theme, room) {
    const state = timeOfDay(date);
    const id = theme.id + state.time;
    if (lastKey === id && current === room) return;
    current = room;
    lastKey = id;
    const { daylight:d, gold:g, day, progress:t } = state;
    const elevation = Math.sin(Math.PI*t);
    targetDay = day ? 1 : 0;
    if (blend === undefined) blend = targetDay;
    document.body.classList.toggle('dark', d < 0.42);
    const outer = color('#1a254b',theme.page[1],d).lerp(new T.Color('#bb8b91'),0.48*g);
    const inner = color('#586789',theme.page[0],d).lerp(new T.Color('#ffd6a5'),0.59*g);
    document.body.style.background = 'radial-gradient(ellipse at 50% 40%, '+css(inner)+', '+css(outer)+' 86%)';
    stars.material.opacity = (1-d)*0.64;
    glow.material.color.copy(color('#ffe1a6','#ffdb67',d));
    glow.material.opacity = 0.26+0.48*d;
    const {hemi, sun:light, fill, warm, windowTex, paint, artMat, furniture} = room;
    hemi.color.copy(color('#b1c8ff','#fffcf2',d));
    hemi.groundColor.copy(color('#9d86ad','#f5dfc7',d));
    hemi.intensity = theme.hemi*(0.67+0.72*d);
    light.color.copy(color('#b1ccff','#fff5e2',d).lerp(new T.Color('#ffbc77'),g*0.78));
    const travel = day ? t : 1-t;
    light.position.set(3 + travel*12, 8 + 10*elevation, 15 - travel*12);
    light.intensity = theme.sun*(0.37 + d*0.63);
    fill.intensity = 0.24+0.13*d;
    warm.intensity = 3.5 + (1-d)*20;
    furniture.setNight(1-d);
    artMat.color.copy(color('#adb6dd','#ffffff',d));
    paint(windowTex.image.getContext('2d'),state);
    windowTex.needsUpdate = true;
    room.state = state;
  }
  function draw(renderer, now, state) {
    const w=innerWidth, h=innerHeight, narrow=w/h < 0.91;
    camera.left=-w/2; camera.right=w/2; camera.top=h/2; camera.bottom=-h/2;
    camera.updateProjectionMatrix();
    stars.scale.set(w/2,h/2,1);
    const size = Math.min(narrow?29:42, Math.min(w,h)*0.065);
    const x = narrow && h/w > 1.68 ? w*0.5 : w*0.135;
    const baseY = narrow ? Math.max(120,h*0.184) : Math.max(125,h*0.192);
    const time = reduced.matches ? 0 : now/1000;
    const y = baseY - Math.sin(state.progress*Math.PI)*size*0.33;
    group.scale.setScalar(size);
    group.position.set(x-w/2,h/2-y+Math.sin(time*0.92)*2,0);
    group.visible = h > 270;
    const dt = Math.min(0.12,(now-previous)/1000);
    previous = now;
    blend = reduced.matches ? targetDay : T.MathUtils.lerp(blend,targetDay,1-Math.exp(-dt*4));
    sun.visible = blend>0.01;
    moon.visible = blend<0.99;
    sun.scale.setScalar(Math.max(0.001,blend));
    moon.scale.setScalar(Math.max(0.001,1-blend));
    rays.rotation.z = time*0.038;
    core.rotation.y = time*0.064;
    renderer.clear();
    renderer.render(scene,camera);
    renderer.clearDepth();
  }
  return { sync, draw };
}
