/* 验证：窗户成为可放置/可回收家具；前景 WebGL 层对 DOM 视频叠加做逐像素遮挡。 */
"use strict";
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const PORT = 5196;
const CDP_PORT = 9346;
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findBrowser() {
  for (const p of [
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  ]) if (fs.existsSync(p)) return p;
  throw new Error("no browser");
}
class CDP {
  constructor(u) { this.wsUrl = u; this.seq = 0; this.pending = new Map(); }
  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((res, rej) => {
      this.ws.addEventListener("open", res, { once: true });
      this.ws.addEventListener("error", () => rej(new Error("ws")), { once: true });
    });
    this.ws.addEventListener("message", (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (_) { return; }
      if (m.id) { const p = this.pending.get(m.id); if (!p) return; this.pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); }
    });
  }
  send(method, params = {}) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
}
async function evalJs(cdp, code) {
  const r = await cdp.send("Runtime.evaluate", {
    expression: "(() => {const $ = id => document.getElementById(id);" + code + "})()",
    returnByValue: true, awaitPromise: true,
  });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || "page error");
  return r.result.value;
}
async function navigate(cdp, url) {
  await new Promise((resolve) => {
    const mh = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === "Page.loadEventFired") { cdp.ws.removeEventListener("message", mh); resolve(); }
    };
    cdp.ws.addEventListener("message", mh);
    cdp.send("Page.navigate", { url });
    setTimeout(resolve, 15000);
  });
}
async function waitFor(cdp, expr, label, tries = 80) {
  for (let i = 0; i < tries; i++) {
    if (await evalJs(cdp, "return " + expr)) return;
    await sleep(150);
  }
  throw new Error("timeout: " + label);
}
async function waitHttp(url, tries = 100) {
  for (let i = 0; i < tries; i++) {
    try { if ((await fetch(url)).ok) return; } catch (_) {}
    await sleep(150);
  }
  throw new Error("timeout http: " + url);
}
async function clickAt(cdp, pt) {
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: pt.x, y: pt.y, button: "none", buttons: 0 });
  await sleep(100);
  await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: pt.x, y: pt.y, button: "left", buttons: 1, clickCount: 1 });
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: pt.x, y: pt.y, button: "left", buttons: 0, clickCount: 1 });
  await sleep(250);
}
async function shot(cdp, name) {
  const r = await cdp.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(__dirname, "..", "shots", name), Buffer.from(r.data, "base64"));
}

async function main() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lamp-wf-data-"));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "lamp-wf-prof-"));
  const server = spawn(process.execPath, [path.join(__dirname, "..", "server", "server.js")], {
    env: { ...process.env, PORT: String(PORT), HOST: "127.0.0.1", CATLAMP_DATA: dataDir }, stdio: "ignore",
  });
  const browser = spawn(findBrowser(), [
    "--headless=new", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--disable-background-networking", "--disable-sync",
    "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
    "--ignore-gpu-blocklist", "--enable-webgl", "--enable-unsafe-swiftshader",
    `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
    "--window-size=1150,640", "about:blank",
  ], { stdio: "ignore" });
  let pass = 0;
  const check = (name, ok, extra = "") => {
    console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`);
    if (!ok) throw new Error("check failed: " + name);
    pass++;
  };
  let cdp;
  try {
    await waitHttp(`${BASE}/api/version`);
    await waitHttp(`http://127.0.0.1:${CDP_PORT}/json/version`);
    const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
    cdp = new CDP(list.find((t) => t.type === "page").webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await navigate(cdp, BASE);
    await waitFor(cdp, "!!window.__scene?.getAnimals()", "scene ready");
    await sleep(600);

    // 1) 五个主题默认都有窗户家具
    const winByTheme = {};
    for (const theme of ["rain", "lamp", "stars", "morning", "shelf"]) {
      winByTheme[theme] = await evalJs(cdp, `
        __scene.setTheme('${theme}');
        const l = __scene.getFurniture().layout.find(i => i.type === 'window');
        return l ? {x:l.x, z:l.z, ry:+l.ry.toFixed(3), y:l.y, w:l.w, h:l.h, label:l.label} : null;
      `);
      await sleep(80);
    }
    check("五套主题默认窗户都作为家具提供",
      Object.values(winByTheme).every(w => w && w.label === '窗户' && w.w > 1 && w.h > 1),
      JSON.stringify(winByTheme));
    await evalJs(cdp, "__scene.setTheme('rain')");
    await sleep(350);

    // 2) 前景 WebGL 层已启动，平面法线朝向房间
    const fg = await evalJs(cdp, "return __scene.getFgLayer()");
    const mainCanvas = await evalJs(cdp, "return [document.getElementById('scene').width, document.getElementById('scene').height]");
    check("前景遮挡层与视频叠加同步启用",
      fg.active && fg.drawn && fg.shadowLights >= 1 && fg.canvas[0] === mainCanvas[0] && fg.canvas[1] === mainCanvas[1],
      JSON.stringify({ fg, mainCanvas }));

    // 3) 前景层渲染像素：电视前方有 3D 物体时，前景 canvas 必须产生非透明像素
    const opaqueCount = () => evalJs(cdp, `
      const c = document.getElementById('fg');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      const px = new Uint8Array(c.width * c.height * 4);
      gl.readPixels(0, 0, c.width, c.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let n = 0;
      for (let i = 3; i < px.length; i += 4) if (px[i] > 20) n++;
      return n;
    `);
    // 默认视角：电视在 back 墙，左侧墙饰/角线在前景
    await evalJs(cdp, "__scene.setView(30, 66, 1.45)");
    await sleep(500);
    const baseOpaque = await opaqueCount();
    await shot(cdp, "fg-default-view.png");
    check("前景层实际画出遮挡像素（非空白画布）", baseOpaque > 500, `opaque=${baseOpaque}`);

    // 把电视贴到窗户同一面墙并错位，使窗帘/窗框/墙饰从斜视角压在屏幕前
    await evalJs(cdp, "__scene.setFurniturePosition('tv', -5.93, -1.5, Math.PI / 2)");
    await evalJs(cdp, "__scene.setView(58, 62, 1.65)");
    await sleep(500);
    const overlapOpaque = await opaqueCount();
    const fgOverlap = await evalJs(cdp, "return __scene.getFgLayer()");
    await shot(cdp, "fg-tv-window-overlap.png");
    check("电视与窗户重叠视角仍有真实前景遮挡",
      fgOverlap.active && overlapOpaque > 1000, `opaque=${overlapOpaque}`);

    // 3b) 斜视角：墙角木边/窗帘压在电视屏幕前时，前景层必须在屏幕投影内部出现遮挡像素
    await evalJs(cdp, "__scene.setFurniturePosition('tv', -3, -4.93, 0)");
    const insideTvOpaque = () => evalJs(cdp, `
      const c = document.getElementById('fg');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      const corners = __scene.getScreenCorners('tv');
      const cam = __scene.getCamera();
      const rect = document.getElementById('scene').getBoundingClientRect();
      const pts = corners.map(v => {
        const p = v.clone().project(cam);
        return { x: (p.x + 1) / 2 * c.width, y: (1 - p.y) / 2 * c.height };
      });
      const x0 = Math.max(0, Math.floor(Math.min(...pts.map(p => p.x))));
      const x1 = Math.min(c.width - 1, Math.ceil(Math.max(...pts.map(p => p.x))));
      const y0 = Math.max(0, Math.floor(Math.min(...pts.map(p => p.y))));
      const y1 = Math.min(c.height - 1, Math.ceil(Math.max(...pts.map(p => p.y))));
      const px = new Uint8Array((x1 - x0 + 1) * (y1 - y0 + 1) * 4);
      // WebGL readPixels origin is bottom-left; flip the projected y range.
      gl.readPixels(x0, c.height - 1 - y1, x1 - x0 + 1, y1 - y0 + 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let n = 0;
      for (let i = 3; i < px.length; i += 4) if (px[i] > 20) n++;
      return { n, box: [x0, y0, x1, y1] };
    `);
    const angles = [-45, -30, -15, 15, 30, 45];
    let bestAngle = 0, bestInside = 0;
    for (const a of angles) {
      await evalJs(cdp, `__scene.setView(${a}, 60, 1.45)`);
      await sleep(260);
      const r = await insideTvOpaque();
      if (r.n > bestInside) { bestInside = r.n; bestAngle = a; }
    }
    await evalJs(cdp, `__scene.setView(${bestAngle}, 60, 1.45)`);
    await sleep(350);
    await shot(cdp, "fg-beam-occlusion.png");
    check("斜视角屏幕内部有 3D 前景逐像素遮挡", bestInside > 100,
      `angle=${bestAngle}deg insideOpaque=${bestInside}`);

    // 4) 窗户进入布置目录、可选中回收、可从目录重新贴墙放置
    await evalJs(cdp, "__scene.setFurniturePosition('tv', -3, -4.93, 0)");
    await sleep(200);
    await evalJs(cdp, "$('decorate').click()");
    await waitFor(cdp, "!document.getElementById('editor').hidden", "editor open");
    const catalog = await evalJs(cdp, "return [...$('pieces').options].map(o => o.value)");
    check("窗户出现在添加目录", catalog.includes('window'), JSON.stringify(catalog.filter(v => ['window','tv','recordPlayer'].includes(v))));

    const winPoint = await evalJs(cdp, "return __scene.furnitureScreenPoint('window', [0, 0, 0])");
    await clickAt(cdp, winPoint);
    const winSel = await evalJs(cdp, "return { note: $('edit-note').textContent, storeDisabled: $('store').disabled }");
    check("点击窗户可选中", !winSel.storeDisabled && winSel.note.includes('窗户'), JSON.stringify(winSel));
    await shot(cdp, "window-furniture-editor.png");

    await evalJs(cdp, "$('store').click()");
    await sleep(250);
    check("回收窗户后场景消失", await evalJs(cdp, "return __scene.getFurniture().items.filter(s => s.type === 'window').length === 0"));

    await evalJs(cdp, "$('pieces').value='window'; $('pieces').dispatchEvent(new Event('change'))");
    await sleep(100);
    const floorPt = await evalJs(cdp, "return __scene.floorScreenPoint(-5.2, 2.5)");
    await clickAt(cdp, floorPt);
    const winAdd = await evalJs(cdp, `
      return {
        windows: __scene.getFurniture().items.filter(s => s.type === 'window')
          .map(s => ({ x:+s.x.toFixed(2), z:+s.z.toFixed(2), ry:+s.ry.toFixed(2) })),
        note: $('edit-note').textContent,
      };
    `);
    check("窗户可从目录重新放置并自动贴墙", winAdd.windows.length === 1 &&
      (Math.abs(Math.abs(winAdd.windows[0].x) - 5.93) < 0.01 || Math.abs(Math.abs(winAdd.windows[0].z) - 4.93) < 0.01),
      JSON.stringify(winAdd));

    await evalJs(cdp, "$('save').click()");
    await waitFor(cdp, "document.getElementById('editor').hidden", "editor saved");
    check("保存含窗户的布置无报错", true);
    await shot(cdp, "window-furniture-final.png");

    console.log(`ALL PASS (${pass} checks)`);
  } finally {
    try { cdp?.ws?.close(); } catch (_) {}
    try { browser.kill(); } catch (_) {}
    try { server.kill(); } catch (_) {}
    await sleep(300);
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (_) {}
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
  }
}
main().catch((err) => { console.error(err && err.stack || err); process.exitCode = 1; });
