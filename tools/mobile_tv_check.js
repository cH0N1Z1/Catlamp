/* 手机端电视自动播放检查：触摸模拟页面进房，另一页面开播视频，
 * 验证 #tv-tap 提示出现、轻触后带手势重启播放。用法：node tools/mobile_tv_check.js
 */
"use strict";

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const PORT = 5198;
const CDP_PORT = 9336;
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() { try { this.ws.close(); } catch (_) { /* noop */ } }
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

const errors = [];
function attachConsole(cdp) {
  cdp.on = null;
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
  const loaded = new Promise((resolve) => {
    const h = (p) => { cdp.ws.removeEventListener("message", mh); resolve(); };
    const mh = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.method === "Page.loadEventFired") { cdp.ws.removeEventListener("message", mh); resolve(); }
    };
    cdp.ws.addEventListener("message", mh);
    cdp.send("Page.navigate", { url });
    setTimeout(resolve, 15000);
  });
  await loaded;
}

async function waitFor(cdp, expr, label, tries = 80) {
  for (let i = 0; i < tries; i++) {
    if (await evalJs(cdp, "return " + expr)) return;
    await sleep(150);
  }
  throw new Error("timeout: " + label);
}

async function main() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lamp-mtv-data-"));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "lamp-mtv-profile-"));
  const server = spawn(process.execPath, [path.join(__dirname, "..", "server", "server.js")], {
    env: { ...process.env, PORT: String(PORT), HOST: "127.0.0.1", CATLAMP_DATA: dataDir },
    stdio: "ignore",
  });
  const browser = spawn(findBrowser(), [
    "--headless=new", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--disable-background-networking", "--disable-sync",
    "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
    "--ignore-gpu-blocklist", "--enable-webgl", "--enable-unsafe-swiftshader",
    `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
    "--window-size=1440,1000", "about:blank",
  ], { stdio: "ignore" });

  let pass = 0;
  const check = (name, ok, extra = "") => {
    console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`);
    if (!ok) throw new Error("check failed: " + name);
    pass++;
  };

  try {
    await waitHttp(`${BASE}/api/version`, 15000);
    await waitHttp(`http://127.0.0.1:${CDP_PORT}/json/version`, 15000);
    const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
    const page1 = list.find((t) => t.type === "page");
    const mobile = new CDP(page1.webSocketDebuggerUrl);
    await mobile.connect();
    await mobile.send("Page.enable");
    await mobile.send("Runtime.enable");
    mobile.ws.addEventListener("message", (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.method === "Runtime.exceptionThrown") errors.push("mobile exception");
        if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") errors.push("mobile console.error");
      } catch (_) { /* noop */ }
    });

    // 触摸模拟必须在页面 JS 运行前开启，matchMedia 才会判成触屏。
    await mobile.send("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" });
    await mobile.send("Emulation.setDeviceMetricsOverride", { mobile: true, width: 390, height: 844, deviceScaleFactor: 3, screenOrientation: { type: "portraitPrimary", angle: 0 } });
    await mobile.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await mobile.send("Emulation.setEmitTouchEventsForMouse", { enabled: true, configuration: "mobile" });

    await navigate(mobile, BASE);
    await waitFor(mobile, "!!window.__scene?.getAnimals()", "mobile page loads scene");
    check("移动模拟 matchMedia 判为触屏", await evalJs(mobile, "return matchMedia('(pointer: coarse) and (hover: none)').matches"));
    check("触屏页面初始 tv-tap 隐藏", await evalJs(mobile, "return document.getElementById('tv-tap').hidden === true"));

    // 建房（同 study_check 流程）
    await evalJs(mobile, `
      $('people').click();
      $('auth-tab-register').click();
      $('auth-username').value = 'm' + Math.random().toString(36).slice(2, 10);
      $('auth-nickname').value = '小触';
      $('auth-password').value = 'secret123';
      $('auth-form').requestSubmit();
    `);
    await waitFor(mobile, "document.querySelector('#account-name').textContent === '小触'", "register");
    await evalJs(mobile, "$('create').requestSubmit()");
    await waitFor(mobile, "!!JSON.parse(sessionStorage.getItem('lamp.session'))?.roomId", "room created");
    await waitFor(mobile, "__scene.getAnimals().states.length === 1", "join room");
    const roomId = await evalJs(mobile, "return JSON.parse(sessionStorage.getItem('lamp.session')).roomId");

    // 第二个标签页（桌面、无触摸模拟）加入同一房间并开播视频
    const page2json = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?about:blank`, { method: "PUT" })).json();
    const desk = new CDP(page2json.webSocketDebuggerUrl);
    await desk.connect();
    await desk.send("Page.enable");
    await desk.send("Runtime.enable");
    desk.ws.addEventListener("message", (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.method === "Runtime.exceptionThrown") errors.push("desktop exception");
        if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") errors.push("desktop console.error");
      } catch (_) { /* noop */ }
    });
    await navigate(desk, BASE);
    await waitFor(desk, "!!window.__scene?.getAnimals()", "desktop page loads scene");
    await sleep(600);
    await evalJs(desk, `
      localStorage.removeItem('catlamp.token');
      $('people').click();
      $('filter').value = '';
      $('filter').dispatchEvent(new Event('change'));
    `);
    await waitFor(desk, `!!document.querySelector('[data-room="${roomId}"] button')`, "room listed");
    await evalJs(desk, `document.querySelector('[data-room="${roomId}"] button').click()`);
    await waitFor(desk, "__scene.getAnimals().states.length === 1", "desktop joins room");

    const tvPoint = await evalJs(desk, "return __scene.furnitureScreenPoint('tv', [0.9, 3.2, 0.03])");
    await evalJs(desk, "$('video-url').value = 'https://www.bilibili.com/video/BV1xx411c7mD?p=2'; $('video-name').value = '测试视频'; $('video-form').requestSubmit()");
    try { await waitFor(desk, "__scene.getVideo().listLength === 1", "video added", 30); }
    catch (e) {
      console.log("DIAG video:", await evalJs(desk, "return { feedback: $('video-feedback').textContent, note: $('video-note').textContent, state: __scene.getVideo() }"));
      throw e;
    }
    for (const t of ["mousePressed", "mouseReleased"]) {
      await desk.send("Input.dispatchMouseEvent", { type: t, x: tvPoint.x, y: tvPoint.y, button: "left", buttons: t === "mousePressed" ? 1 : 0, clickCount: 1 });
    }
    for (const t of ["mousePressed", "mouseReleased"]) {
      await desk.send("Input.dispatchMouseEvent", { type: t, x: tvPoint.x, y: tvPoint.y, button: "left", buttons: t === "mousePressed" ? 1 : 0, clickCount: 1 });
    }
    await waitFor(desk, "__scene.getVideo().playing === true", "desktop playing");

    // 广播到达移动页面：tv-tap 出现，等待轻触解锁
    await waitFor(mobile, "__scene.getVideo().playing === true", "mobile receives playing state");
    check("移动端收到开播后出现轻触提示", await evalJs(mobile, "return document.getElementById('tv-tap').hidden === false && !!__scene.getVideo().frameSrc"));
    check("桌面端没有轻触提示", await evalJs(desk, "return document.getElementById('tv-tap').hidden === true"));

    // 轻触（pointerdown）：同 tick 内应重启加载（loading=true）
    const tapResult = await evalJs(mobile, `
      document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      return { loading: __scene.getVideo().loading, tapHidden: $('tv-tap').hidden };
    `);
    check("轻触后带手势重启播放", tapResult.loading === true && tapResult.tapHidden === true, JSON.stringify(tapResult));
    check("轻触后提示不再出现", await evalJs(mobile, "return document.getElementById('tv-tap').hidden === true"));

    check("浏览器控制台 0 报错", errors.length === 0, JSON.stringify(errors));
    console.log(`\nALL PASS (${pass} checks)`);
  } finally {
    browser.kill();
    server.kill();
    await sleep(300);
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(profile, { recursive: true, force: true });
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
