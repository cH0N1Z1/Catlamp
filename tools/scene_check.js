/* 3D 场景页无头检查：渲染、纸片小动物点击/移动、双击纸箱/台灯、拖动旋转、滚轮缩放、配色切换、手机布局。
 * 用法：node tools/scene_check.js [baseUrl]
 * 使用独立临时 profile 和 9335 端口，不碰用户的 9333。
 */
"use strict";

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const BASE = process.argv[2] || "http://127.0.0.1:5181";
const PORT = 9335;
const OUT_DIR = path.resolve(__dirname, "..", "shots");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const THEMES = ["rain", "lamp", "stars", "morning", "shelf"];

function findBrowser() {
  const candidates = [
    process.env.LAMP_BROWSER,
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  ].filter(Boolean);
  for (const p of candidates) if (fs.existsSync(p)) return p;
  throw new Error("找不到 Edge/Chrome；可设 LAMP_BROWSER 指向浏览器 exe");
}

class CDP {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.seq = 0;
    this.pending = new Map();
    this.handlers = new Map();
  }
  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", () => reject(new Error("CDP websocket error")), { once: true });
    });
    this.ws.addEventListener("message", (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (_) { return; }
      if (msg.id) {
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(`${msg.error.message || "CDP error"} ${msg.error.data || ""}`));
        else p.resolve(msg.result);
        return;
      }
      const list = this.handlers.get(msg.method);
      if (list) for (const fn of [...list]) fn(msg.params || {});
    });
  }
  send(method, params = {}) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  on(method, fn) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(fn);
  }
  once(method) {
    return new Promise((resolve) => {
      const fn = (params) => {
        const arr = this.handlers.get(method);
        if (arr) arr.splice(arr.indexOf(fn), 1);
        resolve(params);
      };
      this.on(method, fn);
    });
  }
  close() {
    try { this.ws.close(); } catch (_) { /* noop */ }
  }
}

async function waitHttp(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch (_) { /* retry */ }
    await sleep(100);
  }
  throw new Error("timeout waiting " + url);
}

function attachConsole(cdp, errors) {
  cdp.on("Runtime.exceptionThrown", (p) => {
    const t = p.exceptionDetails || {};
    errors.push(`exception: ${(t.exception && t.exception.description) || t.text || "unknown"}`);
  });
  cdp.on("Runtime.consoleAPICalled", (p) => {
    if (p.type === "error") errors.push(`console.error: ${p.args.map((a) => a.value || a.description || "").join(" ")}`);
  });
  cdp.on("Log.entryAdded", (p) => {
    if (p.entry && p.entry.level === "error") errors.push(`log: ${p.entry.text}`);
  });
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "lamp-scene-"));
  const errors = [];
  const results = [];
  const check = (name, ok, extra = "") => {
    results.push({ name, ok, extra });
    console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`);
    if (!ok) {
      if (errors.length) console.error("BROWSER ERRORS:", errors);
      throw new Error(`check failed: ${name}`);
    }
  };

  const rootHtml = await (await fetch(`${BASE}/`)).text();
  const old2d = await fetch(`${BASE}/app.js`);
  check(
    "根路径直接进入 3D，旧 2D 已下线",
    rootHtml.includes('id="scene"') && rootHtml.includes('scene.js') && old2d.status === 404,
    JSON.stringify({ rootHasScene: rootHtml.includes('id="scene"'), old2dStatus: old2d.status }),
  );

  const proc = spawn(findBrowser(), [
    "--headless=new", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--disable-background-networking", "--disable-sync",
    "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
    "--ignore-gpu-blocklist", "--enable-webgl", "--enable-unsafe-swiftshader",
    "--autoplay-policy=no-user-gesture-required",
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    "--window-size=1440,1000", "about:blank",
  ], { stdio: "ignore" });

  let cdp = null;
  try {
    await waitHttp(`http://127.0.0.1:${PORT}/json/version`, 8000);
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const page = list.find((t) => t.type === "page");
    if (!page) throw new Error("no page target");
    cdp = new CDP(page.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");
    await cdp.send("Page.enable");
    attachConsole(cdp, errors);
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });

    const evalJs = async (expression) => {
      const r = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) {
        throw new Error(`eval failed: ${r.exceptionDetails.text} ${r.exceptionDetails.exception && r.exceptionDetails.exception.description}`);
      }
      return r.result.value;
    };
    const waitUntil = async (expression, label, timeoutMs = 12000) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        try { if (await evalJs(expression)) return; } catch (_) { /* page still loading */ }
        await sleep(100);
      }
      console.log('FAIL',errors, await evalJs("[__scene.getAnimals().states,__scene.getInteraction(),document.getElementById('hint').textContent]"));
      throw new Error("timeout waiting: " + label);
    };
    const shot = async (name) => {
      const r = await cdp.send("Page.captureScreenshot", { format: "png" });
      const file = path.join(OUT_DIR, name);
      fs.writeFileSync(file, Buffer.from(r.data, "base64"));
      return file;
    };
    const clickAt = async (x, y) => {
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
      await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
    };
    const doubleClickAt = async (x, y) => {
      await clickAt(x, y);
      await sleep(80);
      await clickAt(x, y);
    };

    let loadP = cdp.once("Page.loadEventFired");
    await cdp.send("Page.navigate", { url: BASE + "/?theme=rain" });
    await loadP;
    await waitUntil("window.__scene && typeof window.__scene.getView === 'function'", "3D 场景初始化");
    await sleep(700);

    if (process.argv.includes('--room-only')) {
      await require('./room_check.js')({evalJs,waitUntil,clickAt,sleep,shot,check,cdp});
      check("浏览器控制台 0 报错", errors.length === 0, JSON.stringify(errors));
      return;
    }
    if (process.argv.includes('--study-only')) {
      await cdp.send("Emulation.setDeviceMetricsOverride", { width:390, height:844,deviceScaleFactor:1,mobile:true });
      await require('./study_check.js')({ evalJs, waitUntil, shot, check, CDP, cdp, attachConsole, errors, PORT, BASE, sleep });
      check("浏览器控制台 0 报错", errors.length === 0, JSON.stringify(errors));
      return;
    }
    const initial = await evalJs(`(() => {
      const v = window.__scene.getView();
      const r = window.__scene.renderer;
      const canvas = document.getElementById('scene');
      const rect = canvas.getBoundingClientRect();
      return {
        title: document.title,
        view: v,
        calls: r.info.render.calls,
        triangles: r.info.render.triangles,
        canvasCss: [Math.round(rect.width), Math.round(rect.height)],
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        palettes: document.querySelectorAll('.palette').length,
        studyClosed: !document.querySelector('.sheet:not([hidden])') && !!document.querySelector('#start'),
        buttons: document.querySelectorAll('button').length,
        panels: document.querySelectorAll('header, nav, .panel, .card, .room-screen, .lobby').length,
        hasWebGL: !!r.getContext(),
        animals: (window.__scene.getAnimals && window.__scene.getAnimals()) || null,
      };
    })()`);
    check(
      "3D 场景渲染",
      initial.hasWebGL && initial.calls > 20 && initial.triangles > 500 && initial.view.theme === "rain"
        && initial.canvasCss[0] === 1440 && initial.canvasCss[1] === 1000
        && initial.view.canvas[0] === 1440 && initial.view.canvas[1] === 1000,
      JSON.stringify(initial),
    );
    check("默认收起自习面板", initial.panels === 0 && initial.palettes === 5 && initial.studyClosed, JSON.stringify({ panels: initial.panels, buttons: initial.buttons, palettes: initial.palettes }));
    const animalKinds = initial.animals && initial.animals.kinds;
    check(
      "只加载青柠猫",
      Array.isArray(animalKinds) && animalKinds.length === 1 && animalKinds[0] === "cat",
      JSON.stringify(animalKinds),
    );
    const furnitureTest = await evalJs(`(() => {
      const api = window.__scene;
      const initial = api.getFurniture();
      api.setFurniturePosition('plant', 3.6, 2.2, 0.4);
      api.setFurnitureVisible('rug', false);
      api.setBoxOpen(0);
      const changed = api.getFurniture();
      api.setFurniturePosition('plant', 4.85, 2.62, 0);
      api.setFurnitureVisible('rug', true);
      const plant = changed.items.find((it) => it.id === 'plant');
      const rug = changed.items.find((it) => it.id === 'rug');
      return {
        ids: initial.ids,
        plantMoved: !!plant && Math.abs(plant.x - 3.6) < 1e-6 && Math.abs(plant.z - 2.2) < 1e-6 && Math.abs(plant.ry - 0.4) < 1e-6,
        rugHidden: !!rug && rug.visible === false,
        boxClosed: changed.boxOpen === 0,
      };
    })()`);
    check(
      "家具独立模块（移动/隐藏/纸箱开关）",
      ["bed", "desk", "lamp", "stool", "cushion", "plant", "box", "rug", "deskDecor"].every((id) => furnitureTest.ids.includes(id))
        && furnitureTest.plantMoved && furnitureTest.rugHidden && furnitureTest.boxClosed,
      JSON.stringify(furnitureTest),
    );
    await sleep(200);
    await shot("scene-box-closed.png");
    const footprintMatch = await evalJs(`(() => {
      const f = __scene.getFurniture();
      const vb = __scene.getVisualBounds();
      const obstacles = Object.fromEntries(f.obstacles.map(o => [o.id, o]));
      const rows = [];
      for (const id of ['bed', 'desk', 'stool', 'cushion', 'recordPlayer']) {
        const b = vb[id]; const o = obstacles[id];
        if (!b || !o) { rows.push({ id, missing: true }); continue; }
        if (o.type === 'circle') rows.push({ id, type: o.type, diffR: +Math.abs(o.r - b.hx).toFixed(3), diffCx: +Math.abs(o.x - b.cx).toFixed(3), diffCz: +Math.abs(o.z - b.cz).toFixed(3) });
        else rows.push({ id, type: o.type, diffHx: +Math.abs(o.hx - b.hx).toFixed(3), diffHz: +Math.abs(o.hz - b.hz).toFixed(3), diffCx: +Math.abs(o.x - b.cx).toFixed(3), diffCz: +Math.abs(o.z - b.cz).toFixed(3) });
      }
      return rows;
    })()`);
    check("碰撞体积与家具视觉一致", footprintMatch.every(r => r.type === 'circle' ? (r.diffR <= 0.06 && r.diffCx <= 0.08 && r.diffCz <= 0.08) : (r.diffHx <= 0.06 && r.diffHz <= 0.06 && r.diffCx <= 0.08 && r.diffCz <= 0.08)), JSON.stringify(footprintMatch));
    await evalJs("window.__scene.setBoxOpen(1)");
    await shot("scene-rain.png");

    /* 真实点击：选中小猫、点地板走过去 */
    const catStart = await evalJs("window.__scene.getAnimals().states.find(s => s.kind === 'cat')");
    const catPoint = await evalJs("window.__scene.screenPoint('cat')");
    await clickAt(catPoint.x, catPoint.y);
    await sleep(250);
    const selectedAfterClick = await evalJs("window.__scene.getAnimals().selected");
    check("点击小动物选中", selectedAfterClick === "cat", JSON.stringify({ catPoint, selectedAfterClick }));

    check("点击青柠猫弹出名字",await evalJs("!document.getElementById('cat-name').hidden"));
    const floorPoint = await evalJs("window.__scene.floorScreenPoint(-4.85, 2.1)");
    await clickAt(floorPoint.x, floorPoint.y);
    await waitUntil("(() => { const s = window.__scene.getAnimals().states.find(x => x.kind === 'cat'); return s && !s.moving && Math.hypot(s.x + 4.85, s.z - 2.1) < 0.35; })()", "小猫走到地板点", 8000);
    const catMoved = await evalJs("window.__scene.getAnimals().states.find(s => s.kind === 'cat')");
    check(
      "点地板走路（纸片小动物移动）",
      Math.hypot(catMoved.x - catStart.x, catMoved.z - catStart.z) > 1 && Math.hypot(catMoved.x + 4.85, catMoved.z - 2.1) < 0.35,
      JSON.stringify({ catPoint, floorPoint, from: [catStart.x, catStart.z], to: [catMoved.x, catMoved.z] }),
    );
    await shot("scene-cat-moved.png");

    /* 双击纸箱：小猫钻进去，箱子盖上，角色隐藏 */
    const boxPoint = await evalJs("window.__scene.furnitureScreenPoint('box', [0, 0.46, 0.57])");
    await doubleClickAt(boxPoint.x, boxPoint.y);
    await waitUntil("(() => { const i = window.__scene.getInteraction(); const s = window.__scene.getAnimals().states.find(x => x.kind === 'cat'); return i.boxOccupant === 'cat' && i.boxOpen === 0 && !i.boxBusy && s && s.visible === false; })()", "小猫进入纸箱", 12000);
    const boxIn = await evalJs("(() => { const i = window.__scene.getInteraction(); const s = window.__scene.getAnimals().states.find(x => x.kind === 'cat'); return { interaction: i, cat: s }; })()");
    check(
      "双击纸箱进入（盖子合上、角色藏起来）",
      boxIn.interaction.boxOccupant === "cat" && boxIn.interaction.boxOpen === 0 && boxIn.cat.visible === false,
      JSON.stringify({ boxPoint, interaction: boxIn.interaction, catVisible: boxIn.cat.visible }),
    );
    await shot("scene-box-cat-closed.png");

    /* 再双击纸箱：开盖、小猫出来、盖子保持打开 */
    await doubleClickAt(boxPoint.x, boxPoint.y);
    await waitUntil("(() => { const i = window.__scene.getInteraction(); const s = window.__scene.getAnimals().states.find(x => x.kind === 'cat'); return i.boxOccupant === null && !i.boxBusy && i.boxOpen === 1 && s && s.visible === true && !s.moving && s.scale === 1; })()", "小猫从纸箱出来", 12000);
    const boxOut = await evalJs("(() => { const i = window.__scene.getInteraction(); const s = window.__scene.getAnimals().states.find(x => x.kind === 'cat'); return { interaction: i, cat: s }; })()");
    check(
      "双击纸箱出来（开盖、角色出现）",
      boxOut.interaction.boxOpen === 1 && boxOut.cat.visible === true && boxOut.cat.scale === 1 && boxOut.interaction.boxOccupant === null,
      JSON.stringify({ interaction: boxOut.interaction, cat: [boxOut.cat.x, boxOut.cat.z, boxOut.cat.scale] }),
    );
    await shot("scene-box-cat-open.png");

    /* 双击台灯开关 */
    const lampPoint = await evalJs("window.__scene.furnitureScreenPoint('lamp', [0, 3.05, 0])");
    await doubleClickAt(lampPoint.x, lampPoint.y);
    await sleep(300);
    const lampOff = await evalJs("window.__scene.getInteraction().lampOn");
    check("双击台灯关灯", lampOff === false, JSON.stringify({ lampPoint, lampOn: lampOff }));
    await doubleClickAt(lampPoint.x, lampPoint.y);
    await sleep(300);
    const lampBack = await evalJs("window.__scene.getInteraction().lampOn");
    check("再双击台灯开灯", lampBack === true, JSON.stringify({ lampOn: lampBack }));

    /* 用户手绘的小猫：走路时切换 4 帧 */
    const catInitial = await evalJs("window.__scene.getAnimals().states.find(s => s.kind === 'cat')");
    const catFrames = [];
    await evalJs("(() => { window.__scene.moveAnimal('cat', -4.45, 1.25); return true; })()");
    const catWalkDeadline = Date.now() + 9000;
    while (Date.now() < catWalkDeadline) {
      await sleep(90);
      const st = await evalJs("window.__scene.getAnimals().states.find(s => s.kind === 'cat')");
      if (st && !catFrames.includes(st.frame)) catFrames.push(st.frame);
      if (st && !st.moving) break;
    }
    const catWalked = await evalJs("window.__scene.getAnimals().states.find(s => s.kind === 'cat')");
    check(
      "手绘小猫走路切换动画帧",
      catInitial.frames === 4 && catFrames.length >= 2
        && Math.hypot(catWalked.x + 4.45, catWalked.z - 1.25) < 0.35,
      JSON.stringify({ catInitial, frames: [...catFrames].sort(), catWalked }),
    );

    /* 朝向：小猫原图朝左；走到左边用原图，走到右边要镜像 */
    await evalJs("(() => { window.__scene.moveAnimal('cat', -1.9, 1.8); return true; })()");
    await waitUntil("(() => { const s = window.__scene.getAnimals().states.find(x => x.kind === 'cat'); return s && !s.moving && Math.hypot(s.x + 1.9, s.z - 1.8) < 0.25; })()", "小猫向右走到位", 8000);
    const catWalkedRight = await evalJs("window.__scene.getAnimals().states.find(x => x.kind === 'cat')");
    check(
      "走路朝向正确（朝左原图与镜像）",
      catWalked.facingLeft === true && catWalked.mirror === false
        && catWalkedRight.facingLeft === false && catWalkedRight.mirror === true,
      JSON.stringify({
        left: { facingLeft: catWalked.facingLeft, mirror: catWalked.mirror },
        right: { facingLeft: catWalkedRight.facingLeft, mirror: catWalkedRight.mirror },
      }),
    );

    /* 点床：先走到床边，再跳上床面；点地板则跳下来再走 */
    const bedPoint = await evalJs("window.__scene.furnitureScreenPoint('bed', [0, 1.02, 0.42])");
    await clickAt(bedPoint.x, bedPoint.y);
    await waitUntil("(() => { const i = window.__scene.getInteraction(); const s = window.__scene.getAnimals().states.find(x => x.kind === 'cat'); return i.perched.cat === 'bed' && !i.climbBusy && s && s.surface === 'bed' && !s.moving && s.y > 1.0; })()", "小猫爬上床", 12000);
    const catOnBed = await evalJs("(() => { const i = window.__scene.getInteraction(); const s = window.__scene.getAnimals().states.find(x => x.kind === 'cat'); const surf = window.__scene.getFurniture().surfaces.find(x => x.id === 'bed'); const top = window.__scene.getFurniture().tops.find(t => t.id === 'bed').area; return { i, s, surf, top }; })()");
    check(
      "点床可以爬上去",
      catOnBed.i.perched.cat === 'bed'
        && Math.abs(catOnBed.s.y - catOnBed.surf.y) < 0.06
        && Math.abs(catOnBed.s.scale - catOnBed.surf.scale) < 0.04
        && Math.abs(catOnBed.s.x - catOnBed.top.x) <= catOnBed.top.hx + 0.05
        && Math.abs(catOnBed.s.z - catOnBed.top.z) <= catOnBed.top.hz + 0.05,
      JSON.stringify({ bedPoint, cat: catOnBed.s, bedSurface: catOnBed.surf, top: catOnBed.top }),
    );
    await shot("scene-cat-bed.png");

    /* 家具顶面自由走动：WASD 在床面上移动，不被锁死在固定点 */
    await evalJs("__scene.setView(0, 58, 1)");
    await sleep(150);
    const onBed0 = await evalJs("__scene.getAnimals().states[0]");
    await evalJs("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w' }))");
    await sleep(320);
    await evalJs("window.dispatchEvent(new KeyboardEvent('keyup', { key: 'w' }))");
    await sleep(180);
    const onBed1 = await evalJs("(() => { const s = __scene.getAnimals().states[0]; const top = __scene.getFurniture().tops.find(t => t.id === 'bed').area; return { s, top, perched: __scene.getInteraction().perched.cat }; })()");
    check(
      "在家具顶面自由走动（WASD）",
      onBed1.perched === 'bed' && onBed1.s.pose !== 'walk'
        && Math.abs(onBed1.s.y - onBed0.y) < 0.05
        && onBed1.s.z < onBed0.z - 0.25
        && Math.abs(onBed1.s.x - onBed1.top.x) <= onBed1.top.hx + 0.05
        && Math.abs(onBed1.s.z - onBed1.top.z) <= onBed1.top.hz + 0.05,
      JSON.stringify({ from: [onBed0.x, onBed0.z], to: [onBed1.s.x, onBed1.s.z], top: onBed1.top }),
    );
    await evalJs("__scene.setView(38, 58, 1)");

    const offPoint = await evalJs("window.__scene.floorScreenPoint(0.2, 3.2)");
    await clickAt(offPoint.x, offPoint.y);
    await waitUntil("(() => { const i = window.__scene.getInteraction(); const s = window.__scene.getAnimals().states.find(x => x.kind === 'cat'); return !i.perched.cat && !i.climbBusy && !i.moveBusy && s && s.surface === null && !s.moving && Math.hypot(s.x - 0.2, s.z - 3.2) < 0.4; })()", "小猫从床上下来", 12000);
    const catOffBed = await evalJs("window.__scene.getAnimals().states.find(x => x.kind === 'cat')");
    check(
      "点地面从床下来",
      catOffBed.surface === null
        && Math.abs(catOffBed.y - catOffBed.floorY) < 0.05
        && Math.hypot(catOffBed.x - 0.2, catOffBed.z - 3.2) < 0.4,
      JSON.stringify({ offPoint, cat: [catOffBed.x, catOffBed.y, catOffBed.z] }),
    );
    await shot("scene-cat-bed-off.png");

    // Reproduce the bedside click from the original clipping report.
    const bedside = await evalJs(`(async () => {
      const api = window.__scene;
      const arrived = await api.moveAnimal('cat', -2.63, -2.5);
      const cat = api.getAnimals().states[0];
      const bed = api.getFurniture().items.find(f => f.id === 'bed');
      return { arrived, clearance: cat.x - bed.x - 1.58, z: cat.z };
    })()`);
    check("床侧贴着猫身停下（不穿进床里）", bedside.arrived && bedside.clearance >= 0.42 && Math.abs(bedside.z+2.5)<0.2, JSON.stringify(bedside));
    await sleep(200);
    await shot("scene-cat-bedside.png");

    /* 像素动作按钮：手动切换姿势、再点恢复自动；长时间不动才自动趴睡并冒 Zzz */
    check("小猫动作按钮栏", (await evalJs("document.querySelectorAll('#pet-bar .pet-btn').length")) === 5);
    await evalJs("document.querySelector('#pet-bar .pet-btn[data-pose=\"sleep\"]').click()");
    await waitUntil("__scene.getAnimals().states[0].pose === 'sleep'", "点击睡觉按钮切到睡姿");
    await waitUntil("__scene.getEffects().zzz > 0 && __scene.getEffects().spawnedZzz >= 2", "睡觉时冒出大小不一的 Zzz");
    const zzzInfo = await evalJs("__scene.getEffects()");
    check("睡觉冒大小不一的 Zzz", zzzInfo.zzz > 0 && zzzInfo.spawnedZzz >= 2, JSON.stringify(zzzInfo));
    await evalJs("document.querySelector('#pet-bar .pet-btn[data-pose=\"sleep\"]').click()");
    await sleep(220);
    const autoBack = await evalJs("__scene.getAnimals().states[0]");
    check("再点一次恢复自动姿势（先站着）", autoBack.manualPose === null && autoBack.pose === 'idle', JSON.stringify({ pose: autoBack.pose, manualPose: autoBack.manualPose }));
    await evalJs("__scene.advanceCatIdle(30)");
    await sleep(280);
    check("闲置 30 秒仍站着", await evalJs("__scene.getAnimals().states[0].pose === 'idle'"));
    await evalJs("__scene.advanceCatIdle(35)");
    await waitUntil("__scene.getAnimals().states[0].pose === 'loaf'", "闲置久了先趴下");
    await evalJs("__scene.advanceCatIdle(35)");
    await waitUntil("__scene.getAnimals().states[0].pose === 'sleep'", "闲置很久才睡着");

    /* WASD 直接操控 + 家具碰撞体积 + 空格跳跃 */
    await evalJs("__scene.setView(0, 58, 1); __scene.setCatPose(null)");
    await sleep(200);
    const beforeKeys = await evalJs("__scene.getAnimals().states[0]");
    await evalJs("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))");
    await sleep(420);
    await evalJs("window.dispatchEvent(new KeyboardEvent('keyup', { key: 'a' }))");
    await sleep(180);
    const intoBed = await evalJs("(() => { const s=__scene.getAnimals().states[0]; const bed=__scene.getFurniture().items.find(f=>f.id==='bed'); return { x:s.x, z:s.z, moving:s.moving, gap: s.x - bed.x - 1.58, blocked: __scene.isBlocked(s.x, s.z) }; })()");
    check("家具碰撞挡住 WASD（贴床边走不进去）", !intoBed.blocked && intoBed.gap >= 0.40 && Math.abs(intoBed.x - beforeKeys.x) < 0.25, JSON.stringify({ before: [beforeKeys.x, beforeKeys.z], intoBed }));
    await evalJs("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd' }))");
    await sleep(320);
    const walking = await evalJs("__scene.getAnimals().states[0]");
    await evalJs("window.dispatchEvent(new KeyboardEvent('keyup', { key: 'd' }))");
    await sleep(220);
    const stopped = await evalJs("__scene.getAnimals().states[0]");
    check("WASD 操控行走", walking.moving === true && walking.pose === 'walk' && walking.x > beforeKeys.x + 0.3 && stopped.moving === false, JSON.stringify({ walking: [walking.x, walking.pose, walking.moving], stopped: [stopped.x, stopped.moving] }));
    await evalJs("__scene.moveAnimal('cat', -2.63, -2.5)");
    await waitUntil("(() => { const s=__scene.getAnimals().states[0]; return !s.moving && Math.abs(s.z + 2.5) < 0.2 && s.x > -2.6; })()", "回到床边");
    await sleep(200);
    // 物理跳跃：空格起跳，空中先 W 前进再松键悬停，A 横移进床顶范围落下
    await evalJs("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w' }))");
    await evalJs("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))");
    await evalJs("window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space' }))");
    await sleep(420);
    await evalJs("window.dispatchEvent(new KeyboardEvent('keyup', { key: 'w' }))");
    await waitUntil("__scene.getInteraction().perched.cat === 'bed' && !__scene.getAnimals().states[0].airborne && __scene.getAnimals().states[0].y > 1.0", "空格跳上床", 8000);
    await evalJs("window.dispatchEvent(new KeyboardEvent('keyup', { key: 'a' }))");
    check("空格跳起后空中操控落到床上", true);
    await sleep(250);
    // 在家具上继续走，走出边缘时会自动跳回地面
    await evalJs("__scene.setView(0, 58, 1)");
    await sleep(120);
    await evalJs("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd' }))");
    await waitUntil("!__scene.getInteraction().perched.cat && !__scene.getInteraction().climbBusy && Math.abs(__scene.getAnimals().states[0].y - __scene.getAnimals().states[0].floorY) < 0.05 && __scene.getAnimals().states[0].x > -2.7", "从家具边缘走下来", 8000);
    await sleep(120);
    await evalJs("window.dispatchEvent(new KeyboardEvent('keyup', { key: 'd' }))");
    await sleep(220);
    const offEdge = await evalJs("__scene.getAnimals().states[0]");
    check("从家具边缘继续走会自动跳下地面", offEdge.moving === false && offEdge.x > -2.7 && Math.abs(offEdge.y - offEdge.floorY) < 0.05, JSON.stringify({ x: offEdge.x, y: offEdge.y, floorY: offEdge.floorY }));
    // 再跳上去（同样的节奏），然后空中按 S 离开床顶落到地面
    await evalJs("__scene.moveAnimal('cat', -2.63, -2.5)");
    await waitUntil("(() => { const s=__scene.getAnimals().states[0]; return !s.moving && Math.abs(s.z + 2.5) < 0.2 && s.x > -2.6; })()", "回到床边");
    await sleep(150);
    await evalJs("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w' }))");
    await evalJs("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))");
    await evalJs("window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space' }))");
    await sleep(420);
    await evalJs("window.dispatchEvent(new KeyboardEvent('keyup', { key: 'w' }))");
    await waitUntil("__scene.getInteraction().perched.cat === 'bed' && __scene.getAnimals().states[0].y > 1.0", "再次空格跳上床", 8000);
    await evalJs("window.dispatchEvent(new KeyboardEvent('keyup', { key: 'a' }))");
    await sleep(200);
    await evalJs("window.dispatchEvent(new KeyboardEvent('keydown', { key: 's' }))");
    await waitUntil("!__scene.getInteraction().perched.cat && !__scene.getAnimals().states[0].airborne && Math.abs(__scene.getAnimals().states[0].y - __scene.getAnimals().states[0].floorY) < 0.05", "空中离开床顶落回地面", 8000);
    await evalJs("window.dispatchEvent(new KeyboardEvent('keyup', { key: 's' }))");
    await sleep(220);
    const grounded = await evalJs("__scene.getAnimals().states[0]");
    check("跳跃物理：空中离开家具落到地面", !grounded.moving && Math.abs(grounded.y - grounded.floorY) < 0.05, JSON.stringify({ y: grounded.y, moving: grounded.moving }));
    await evalJs("__scene.setView(38, 58, 1)");

    /* 真实鼠标拖动旋转 */
    const beforeDrag = await evalJs("window.__scene.getView()");
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: 720, y: 500, button: "left", buttons: 1, clickCount: 1 });
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 900, y: 470, button: "left", buttons: 1 });
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 900, y: 470, button: "left", buttons: 0, clickCount: 1 });
    await sleep(600);
    const afterDrag = await evalJs("window.__scene.getView()");
    check(
      "鼠标拖动旋转",
      Math.abs(afterDrag.theta - beforeDrag.theta) > 0.5 && Math.abs(afterDrag.phi - beforeDrag.phi) > 0.05,
      JSON.stringify({ before: beforeDrag, after: afterDrag }),
    );
    await shot("scene-rain-rotated.png");

    /* 滚轮缩放 */
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: 720, y: 500, deltaX: 0, deltaY: -300 });
    await sleep(500);
    const afterWheel = await evalJs("window.__scene.getView()");
    check("滚轮缩放", afterWheel.zoom > afterDrag.zoom + 0.1, JSON.stringify({ before: afterDrag.zoom, after: afterWheel.zoom }));

    /* 五套主题房间：标题/背景、家具布局、台灯 API 都应随主题不同 */
    const themeFurniture = {};
    for (let i = 0; i < THEMES.length; i++) {
      await evalJs(`document.querySelectorAll('.palette')[${i}].click()`);
      await sleep(450);
      const v = await evalJs(`(() => {
        const f = window.__scene.getFurniture();
        const before = window.__scene.getInteraction().lampOn;
        const off = window.__scene.toggleLamp();
        const on = window.__scene.toggleLamp();
        return {
          view: window.__scene.getView(),
          title: document.title,
          bg: getComputedStyle(document.body).backgroundImage,
          active: document.querySelectorAll('.palette.active').length,
          ids: f.ids,
          layout: f.layout,
          lampToggle: before === true && off === false && on === true,
        };
      })()`);
      const routes = await evalJs(`(async () => {
        const {createNavigation} = await import('./navigation.mjs');
        const f = __scene.getFurniture();
        const nav = createNavigation(f.obstacles);
        const start = __scene.getAnimals().states[0];
        const goals = f.approaches.map(a => a.point);
        const points = [start, ...goals.map(g => nav.route(start, g).at(-1))];
        if (points.some((p, i) => !p || !nav.clear(p) || (i && Math.hypot(p.x - goals[i-1].x, p.z - goals[i-1].z) > 1))) return false;
        let pairs = 0;
        for (const a of points) for (const b of points) {
          const route = nav.route(a,b);
          let last = a;
          for (const p of route) {
            if (!nav.clear(last,p)) return false;
            last = p;
          }
          if (Math.hypot(last.x - b.x, last.z - b.z) > 0.01) return false;
          pairs++;
        }
        return pairs;
      })()`);
      check('出生与家具间路径避障 ' + THEMES[i], !!routes, String(routes));
      themeFurniture[THEMES[i]] = v.ids;
      const distinctLayout = v.view.theme === THEMES[i] && v.title.includes("3D") && v.active === 1 && v.bg.includes("gradient");
      check(`房间 ${THEMES[i]}（布局/灯光/标题）`, distinctLayout && v.lampToggle && v.ids.includes("box") && v.ids.includes("lamp"), JSON.stringify(v));
      if (i === 2 || i === 3) await shot(`scene-${THEMES[i]}.png`);
    }
    const roomKinds = {
      rain: (ids) => ids.includes("bed") && ids.includes("desk") && ids.includes("stool"),
      lamp: (ids) => ids.includes("desk") && ids.includes("bookshelf") && ids.includes("armchair") && !ids.includes("bed"),
      stars: (ids) => ids.includes("telescope") && ids.includes("bookshelf") && ids.includes("armchair") && !ids.includes("bed") && !ids.includes("desk"),
      morning: (ids) => ids.includes("bed") && ids.includes("desk") && ids.includes("table") && ids.includes("stool"),
      shelf: (ids) => ids.includes("bookshelf") && ids.includes("bookshelf2") && ids.includes("armchair") && !ids.includes("bed"),
    };
    const roomRulesOk = Object.entries(roomKinds).every(([name, fn]) => Array.isArray(themeFurniture[name]) && fn(themeFurniture[name]));
    const distinctSets = new Set(Object.values(themeFurniture).map((ids) => ids.join(","))).size;
    check(
      "五套主题房间各不相同",
      roomRulesOk && distinctSets >= 4,
      JSON.stringify({ distinctSets, themeFurniture }),
    );

    /* 侧后视角确认模型可以从任意方向看 */
    await evalJs("document.querySelectorAll('.palette')[0].click()");
    await sleep(450);
    await evalJs("window.__scene.setView(155, 54, 1.0)");
    await sleep(400);
    await shot("scene-rain-back.png");

    await evalJs("__scene.setView(38,58,1)");
    await require('./room_check.js')({evalJs,waitUntil,clickAt,sleep,shot,check,cdp});
    /* 手机尺寸 */
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    loadP = cdp.once("Page.loadEventFired");
    await cdp.send("Page.navigate", { url: BASE + "/?theme=morning" });
    await loadP;
    await waitUntil("window.__scene && window.__scene.getView().theme === 'morning'", "手机场景");
    await sleep(700);
    const mobile = await evalJs(`(() => {
      const c = document.getElementById('scene');
      const r = c.getBoundingClientRect();
      return {
        view: window.__scene.getView(),
        css: [Math.round(r.width), Math.round(r.height)],
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        palettes: document.querySelectorAll('.palette').length,
        hint: document.getElementById('hint').textContent,
      };
    })()`);
    check("手机尺寸不溢出", mobile.overflow <= 0 && mobile.css[0] === 390 && mobile.css[1] === 844 && mobile.view.theme === "morning", JSON.stringify(mobile));
    await shot("scene-mobile.png");
    await evalJs("document.getElementById('decorate').click()");
    await sleep(420);
    check('手机装修面板无横向溢出',await evalJs("document.getElementById('editor').scrollWidth<=document.getElementById('editor').clientWidth"));
    await shot("editor-mobile.png");
    await evalJs("document.getElementById('cancel').click()");

    await require('./study_check.js')({ evalJs, waitUntil, shot, check, CDP, cdp, attachConsole, errors, PORT, BASE, sleep });
    check("浏览器控制台 0 报错", errors.length === 0, JSON.stringify(errors));
    console.log(JSON.stringify({ ok: true, results }, null, 2));
  } finally {
    if (cdp) cdp.close();
    try { proc.kill(); } catch (_) { /* noop */ }
    await sleep(300);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) { /* noop */ }
  }
}

main().catch((err) => {
  console.error("SCENE CHECK FAILED:", err && err.stack || err);
  process.exit(1);
});