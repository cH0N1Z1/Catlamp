/* 一次性复现：斜视角下视频 overlay 是否溢出屏幕。 */
"use strict";
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const PORT = 5196;
const CDP_PORT = 9339;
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

async function main() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lamp-ov-data-"));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "lamp-ov-prof-"));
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
  try {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) { try { if ((await fetch(`${BASE}/api/version`)).ok) break; } catch (_) {} await sleep(100); }
    while (Date.now() < deadline) { try { if ((await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`)).ok) break; } catch (_) {} await sleep(100); }
    const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
    const host = new CDP(list.find((t) => t.type === "page").webSocketDebuggerUrl);
    await host.connect();
    await host.send("Page.enable");
    await host.send("Runtime.enable");
    // 手机模拟（与用户报障环境一致）
    await host.send("Emulation.setDeviceMetricsOverride", { mobile: true, width: 844, height: 390, deviceScaleFactor: 2, screenOrientation: { type: "landscapePrimary", angle: 0 } });
    await host.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await navigate(host, BASE);
    await waitFor(host, "!!window.__scene?.getAnimals()", "host scene");
    await evalJs(host, `
      $('people').click();
      $('auth-tab-register').click();
      $('auth-username').value = 'o' + Math.random().toString(36).slice(2, 10);
      $('auth-nickname').value = '房主';
      $('auth-password').value = 'secret123';
      $('auth-form').requestSubmit();
    `);
    await waitFor(host, "document.querySelector('#account-name').textContent === '房主'", "register");
    await evalJs(host, "$('create').requestSubmit()");
    await waitFor(host, "!!JSON.parse(sessionStorage.getItem('lamp.session'))?.roomId", "room");
    const roomId = await evalJs(host, "return JSON.parse(sessionStorage.getItem('lamp.session')).roomId");

    const p2 = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?about:blank`, { method: "PUT" })).json();
    const guest = new CDP(p2.webSocketDebuggerUrl);
    await guest.connect();
    await guest.send("Page.enable");
    await guest.send("Runtime.enable");
    await navigate(guest, BASE);
    await waitFor(guest, "!!window.__scene?.getAnimals()", "guest scene");
    await sleep(600);
    await evalJs(guest, "localStorage.removeItem('catlamp.token')");
    await navigate(guest, BASE);
    await waitFor(guest, "!!window.__scene?.getAnimals()", "guest reload");
    await evalJs(guest, "$('people').click()");
    await waitFor(guest, `!!document.querySelector('[data-room="${roomId}"] button')`, "room listed");
    await evalJs(guest, `document.querySelector('[data-room="${roomId}"] button').click()`);
    await waitFor(guest, "__scene.getAnimals().states.length === 1", "guest joined");

    // 房主添加并播放视频
    await evalJs(host, "$('video-url').value = 'https://www.bilibili.com/video/BV1xx411c7mD?p=2'; $('video-name').value = '测试'; $('video-form').requestSubmit()");
    await waitFor(host, "__scene.getVideo().listLength === 1", "video added");
    const tvPoint = await evalJs(host, "return __scene.furnitureScreenPoint('tv', [0.9, 3.2, 0.03])");
    for (const click of [1, 2]) {
      for (const t of ["mousePressed", "mouseReleased"]) {
        await host.send("Input.dispatchMouseEvent", { type: t, x: tvPoint.x, y: tvPoint.y, button: "left", buttons: t === "mousePressed" ? 1 : 0, clickCount: 1 });
      }
      await sleep(60);
    }
    await waitFor(host, "__scene.getVideo().playing === true", "playing");
    await waitFor(host, "!document.getElementById('tv-screen').hidden && document.getElementById('tv-frame').hidden === false", "overlay visible");

    // 斜视角（类似用户截图：低俯仰 + 大方位角），等渲染稳定
    await evalJs(host, "__scene.setView(28, 70, 1.0)");
    await sleep(1200);
    await host.send("Page.bringToFront");
    const shot = await host.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(__dirname, "..", "shots", "tv-overlap-check.png"), Buffer.from(shot.data, "base64"));
    // 放大截取:overlay 应在的区域 vs 画面里黑块所在区域
    const c1 = await host.send("Page.captureScreenshot", { format: "png", clip: { x: 300, y: 40, width: 220, height: 160, scale: 4 } });
    fs.writeFileSync(path.join(__dirname, "..", "shots", "tv-crop-overlay.png"), Buffer.from(c1.data, "base64"));
    const c2 = await host.send("Page.captureScreenshot", { format: "png", clip: { x: 560, y: 60, width: 260, height: 240, scale: 4 } });
    fs.writeFileSync(path.join(__dirname, "..", "shots", "tv-crop-dark.png"), Buffer.from(c2.data, "base64"));

    // 数值对比：屏幕四角的真实投影 vs overlay transform 实际映射的四角
    const diag = await evalJs(host, `
      const s = document.getElementById('tv-screen');
      const r = s.getBoundingClientRect();
      const p = (lx, ly, lz) => __scene.furnitureScreenPoint('tv', [lx, ly, lz]);
      const corners = {
        tl: p(-2.3, 4.1 + 1.29375, 0.032), tr: p(2.3, 4.1 + 1.29375, 0.032),
        br: p(2.3, 4.1 - 1.29375, 0.032), bl: p(-2.3, 4.1 - 1.29375, 0.032),
      };
      const m = new DOMMatrix(getComputedStyle(s).transform);
      const map = (x, y) => {
        const v = m.transformPoint(new DOMPoint(x * 960 / 960 * x, 0, 0, 0)); // placeholder
        return null;
      };
      return {
        corners,
        overlayRect: { l: r.left, t: r.top, r: r.right, b: r.bottom },
        transform: getComputedStyle(s).transform,
        inner: { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio },
        canvasRect: (() => { const c = document.getElementById('scene').getBoundingClientRect(); return { l: c.left, t: c.top, w: c.width, h: c.height }; })(),
      };
    `);
    console.log("diag:", JSON.stringify(diag, null, 1));

    const probe = await evalJs(host, `
      const tl = __scene.furnitureScreenPoint('tv', [-2.3, 5.39375, 0.032]);
      const center = __scene.furnitureScreenPoint('tv', [0, 4.1, 0.032]);
      const el1 = document.elementFromPoint(center.x, center.y);
      const s = document.getElementById('tv-screen');
      return {
        screenCenter: center, screenTL: tl,
        hit: el1 ? (el1.id || el1.className || el1.tagName) : null,
        overlayStyle: {
          hidden: s.hidden, display: getComputedStyle(s).display,
          opacity: getComputedStyle(s).opacity, zIndex: getComputedStyle(s).zIndex,
        },
        frameHidden: document.getElementById('tv-frame').hidden,
        frameSrc: (document.getElementById('tv-frame').src || '').slice(0, 80),
      };
    `);
    console.log("probe:", JSON.stringify(probe, null, 1));

    // matrixWorld 过期检测:a=直接投影, b=Box3(强制刷新)中心投影, c=刷新后再投影
    const deep = await evalJs(host, `
      const before = __scene.furnitureScreenPoint('tv', [0, 4.1, 0.032]);
      const viaBox = __scene.furnitureScreenPoint('tv');
      const after = __scene.furnitureScreenPoint('tv', [0, 4.1, 0.032]);
      return { before, viaBox, after, stale: JSON.stringify(before) !== JSON.stringify(after) };
    `);
    console.log("deep:", JSON.stringify(deep, null, 1));
    console.log("saved shots/tv-overlap-check.png");
  } finally {
    browser.kill(); server.kill(); await sleep(300);
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(profile, { recursive: true, force: true });
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
